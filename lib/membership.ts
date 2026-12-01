import { and, asc, eq, gt, lt, sql } from 'drizzle-orm'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import { membershipPlans, memberships, membershipUsage } from '@/lib/db/schema'
import type { BillingInterval, MembershipMetric, MembershipPlanView, MembershipStatus, MembershipSummary, MembershipUsageView, PlanCode } from '@/lib/membership-types'

export type MembershipAccountIdentity = {
  id: string
  email?: string | null
  role?: string | string[] | null
  createdAt?: Date | null
}

export type MembershipContext =
  | { isAdmin: true; membership: null }
  | { isAdmin: false; membership: MembershipSummary }

const usagePropertyByMetric: Record<MembershipMetric, keyof MembershipUsageView> = {
  chat_messages: 'chatMessages',
  portfolio_generations: 'portfolioGenerations',
  document_generations: 'documentGenerations',
  image_generations: 'imageGenerations',
  resume_generations: 'resumeGenerations',
}

export function isPlanCode(value: string | null | undefined): value is PlanCode {
  return value === 'FREE' || value === 'GO' || value === 'PRO' || value === 'PREMIUM'
}

export function getMembershipPeriodStart(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`
}

export function resolveMembershipStatus(
  assignment: { status: string; endsAt: Date | null } | null,
  now = new Date(),
): MembershipStatus {
  if (!assignment) return 'active'
  if (assignment.status === 'canceled') return 'canceled'
  if (assignment.status === 'expired' || (assignment.endsAt && assignment.endsAt.getTime() <= now.getTime())) return 'expired'
  return 'active'
}

function toPlanView(plan: typeof membershipPlans.$inferSelect): MembershipPlanView {
  return {
    code: isPlanCode(plan.code) ? plan.code : 'FREE',
    displayName: plan.displayName,
    description: plan.description,
    monthlyPrice: plan.monthlyPrice === null ? null : Number(plan.monthlyPrice),
    yearlyPrice: plan.yearlyPrice === null ? null : Number(plan.yearlyPrice),
    currency: plan.currency,
    monthlyChatLimit: plan.monthlyChatLimit,
    monthlyPortfolioLimit: plan.monthlyPortfolioLimit,
    monthlyDocumentLimit: plan.monthlyDocumentLimit,
    monthlyImageLimit: plan.monthlyImageLimit,
    monthlyResumeLimit: plan.monthlyResumeLimit,
    allowChatAccess: plan.allowChatAccess,
    allowPortfolioBuilder: plan.allowPortfolioBuilder,
    allowDocumentAnalysis: plan.allowDocumentAnalysis,
    allowImageGeneration: plan.allowImageGeneration,
    allowFileUploads: plan.allowFileUploads,
    allowAdvancedModels: plan.allowAdvancedModels,
    allowAgentTools: plan.allowAgentTools,
    isActive: plan.isActive,
  }
}

function zeroUsage(): MembershipUsageView {
  return { chatMessages: 0, portfolioGenerations: 0, documentGenerations: 0, imageGenerations: 0, resumeGenerations: 0 }
}

async function getUsageForUser(userId: string): Promise<MembershipUsageView> {
  const rows = await db
    .select({ metric: membershipUsage.metric, usageCount: membershipUsage.usageCount })
    .from(membershipUsage)
    .where(and(eq(membershipUsage.userId, userId), eq(membershipUsage.periodStart, getMembershipPeriodStart())))

  const usage = zeroUsage()
  for (const row of rows) {
    if (Object.hasOwn(usagePropertyByMetric, row.metric)) {
      usage[usagePropertyByMetric[row.metric as MembershipMetric]] = row.usageCount
    }
  }
  return usage
}

export async function getMembershipContext(account: MembershipAccountIdentity): Promise<MembershipContext> {
  if (canAccessAdmin(account)) return { isAdmin: true, membership: null }

  await db.insert(memberships).values({
    userId: account.id,
    planCode: 'FREE',
    status: 'active',
    startsAt: account.createdAt ?? new Date(),
    billingInterval: 'manual',
  }).onConflictDoNothing()

  const [assignment] = await db
    .select({
      planCode: memberships.planCode,
      status: memberships.status,
      startsAt: memberships.startsAt,
      endsAt: memberships.endsAt,
      billingInterval: memberships.billingInterval,
      razorpaySubscriptionId: memberships.razorpaySubscriptionId,
    })
    .from(memberships)
    .where(eq(memberships.userId, account.id))
    .limit(1)

  const assignedPlanCode: PlanCode = isPlanCode(assignment?.planCode) ? assignment.planCode : 'FREE'
  const [assignedPlan] = await db
    .select()
    .from(membershipPlans)
    .where(eq(membershipPlans.code, assignedPlanCode))
    .limit(1)
  const [freePlan] = assignedPlanCode === 'FREE' ? [assignedPlan] : await db
    .select()
    .from(membershipPlans)
    .where(eq(membershipPlans.code, 'FREE'))
    .limit(1)

  if (!freePlan && !assignedPlan) throw new Error('Membership plans are not configured.')

  const status = resolveMembershipStatus(assignment ? { status: assignment.status, endsAt: assignment.endsAt } : null)
  const effectivePlan = status === 'active' ? assignedPlan ?? freePlan : freePlan
  if (!effectivePlan) throw new Error('The assigned membership plan is not available.')

  const plan = toPlanView(effectivePlan)
  const usage = await getUsageForUser(account.id)
  const membership: MembershipSummary = {
    plan,
    planCode: plan.code,
    assignedPlanCode,
    status,
    startsAt: assignment?.startsAt.toISOString() ?? account.createdAt?.toISOString() ?? null,
    endsAt: assignment?.endsAt?.toISOString() ?? null,
    billingInterval: assignment?.billingInterval === 'monthly' || assignment?.billingInterval === 'quarterly' || assignment?.billingInterval === 'yearly'
      ? assignment.billingInterval as BillingInterval
      : 'manual',
    billingProvider: assignment?.razorpaySubscriptionId && assignment.status !== 'pending' ? 'razorpay' : 'manual',
    hasRazorpaySubscription: Boolean(assignment?.razorpaySubscriptionId && assignment.status !== 'pending'),
    cancelAtPeriodEnd: assignment?.status === 'canceling' && status === 'active',
    usage,
  }

  return { isAdmin: false, membership }
}

export async function getMembershipDashboard(account: MembershipAccountIdentity) {
  const context = await getMembershipContext(account)
  if (context.isAdmin) return { isAdmin: true, membership: null, plans: [] } as const

  const plans = await db
    .select()
    .from(membershipPlans)
    .orderBy(asc(membershipPlans.monthlyChatLimit), asc(membershipPlans.code))

  return {
    isAdmin: false,
    membership: context.membership,
    plans: plans.map(toPlanView),
  } as const
}

export async function reserveMonthlyUsage(userId: string, metric: MembershipMetric, limit: number) {
  const periodStart = getMembershipPeriodStart()
  await db
    .insert(membershipUsage)
    .values({ userId, periodStart, metric })
    .onConflictDoNothing()

  const [reservation] = await db
    .update(membershipUsage)
    .set({
      usageCount: sql`${membershipUsage.usageCount} + 1`,
      updatedAt: new Date(),
    })
    .where(and(
      eq(membershipUsage.userId, userId),
      eq(membershipUsage.periodStart, periodStart),
      eq(membershipUsage.metric, metric),
      lt(membershipUsage.usageCount, limit),
    ))
    .returning({ usageCount: membershipUsage.usageCount })

  if (!reservation) return { allowed: false as const, used: limit, remaining: 0, periodStart }
  return { allowed: true as const, used: reservation.usageCount, remaining: Math.max(0, limit - reservation.usageCount), periodStart }
}

export async function releaseMonthlyUsage(userId: string, metric: MembershipMetric, periodStart = getMembershipPeriodStart()) {
  await db
    .update(membershipUsage)
    .set({
      usageCount: sql`GREATEST(${membershipUsage.usageCount} - 1, 0)`,
      updatedAt: new Date(),
    })
    .where(and(
      eq(membershipUsage.userId, userId),
      eq(membershipUsage.periodStart, periodStart),
      eq(membershipUsage.metric, metric),
      gt(membershipUsage.usageCount, 0),
    ))
}

export function getFeatureUpgradeMessage(planCode: PlanCode, feature: string) {
  return `${feature} is not included with your ${planCode} membership. Choose PRO or PREMIUM from the Membership dashboard to upgrade.`
}

export function getUsageLimitMessage(planCode: PlanCode, feature: string, limit: number) {
  const nextStep = planCode === 'FREE' ? 'Choose GO, PRO, or PREMIUM' : 'Choose a higher plan'
  return `You have reached the ${planCode} monthly limit of ${limit} ${feature}. ${nextStep} from the Membership dashboard to continue.`
}
