import { asc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import { getMembershipPeriodStart, isPlanCode, resolveMembershipStatus } from '@/lib/membership'
import { authUsers, membershipPlans, memberships, membershipUsage } from '@/lib/db/schema'
import type { MembershipMetric, MembershipPlanView, PlanCode } from '@/lib/membership-types'

export const dynamic = 'force-dynamic'

const planCodeSchema = z.enum(['FREE', 'GO', 'PRO', 'PREMIUM'])
const membershipUpdateSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update-plan'),
    code: planCodeSchema,
    description: z.string().trim().max(500),
    monthlyPrice: z.number().nonnegative().max(1_000_000).multipleOf(0.01).nullable(),
    yearlyPrice: z.number().nonnegative().max(1_000_000).multipleOf(0.01).nullable(),
    currency: z.string().trim().length(3).transform((value) => value.toUpperCase()),
    monthlyChatLimit: z.number().int().min(0).max(10_000_000),
    monthlyPortfolioLimit: z.number().int().min(0).max(10_000_000),
    monthlyDocumentLimit: z.number().int().min(0).max(10_000_000),
    monthlyImageLimit: z.number().int().min(0).max(10_000_000),
    monthlyResumeLimit: z.number().int().min(0).max(10_000_000),
    allowChatAccess: z.boolean(),
    allowPortfolioBuilder: z.boolean(),
    allowDocumentAnalysis: z.boolean(),
    allowImageGeneration: z.boolean(),
    allowFileUploads: z.boolean(),
    allowAdvancedModels: z.boolean(),
    allowAgentTools: z.boolean(),
    isActive: z.boolean(),
  }).strict(),
  z.object({
    action: z.literal('assign-membership'),
    userId: z.string().uuid(),
    planCode: planCodeSchema,
    status: z.enum(['active', 'expired', 'canceled']),
    endsAt: z.string().datetime().nullable(),
    billingInterval: z.enum(['manual', 'monthly', 'quarterly', 'yearly']),
  }).strict(),
])

type UsageTotals = { chatMessages: number; portfolioGenerations: number; documentGenerations: number; imageGenerations: number; resumeGenerations: number }

function mapPlan(plan: typeof membershipPlans.$inferSelect): MembershipPlanView {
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

function addUsage(totals: UsageTotals, metric: string, count: number) {
  const properties: Record<MembershipMetric, keyof UsageTotals> = {
    chat_messages: 'chatMessages',
    portfolio_generations: 'portfolioGenerations',
    document_generations: 'documentGenerations',
    image_generations: 'imageGenerations',
    resume_generations: 'resumeGenerations',
  }
  if (Object.hasOwn(properties, metric)) totals[properties[metric as MembershipMetric]] = count
}

export async function GET() {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  }
  if (!canAccessAdmin(current.account)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  try {
    const [plans, accounts, usageRows] = await Promise.all([
      db.select().from(membershipPlans).orderBy(asc(membershipPlans.monthlyChatLimit), asc(membershipPlans.code)),
      db.select({
        userId: authUsers.id,
        name: authUsers.name,
        email: authUsers.email,
        role: authUsers.role,
        assignmentId: memberships.id,
        planCode: memberships.planCode,
        status: memberships.status,
        startsAt: memberships.startsAt,
        endsAt: memberships.endsAt,
        billingInterval: memberships.billingInterval,
        razorpaySubscriptionId: memberships.razorpaySubscriptionId,
        cancelAtPeriodEnd: memberships.status,
      })
        .from(authUsers)
        .leftJoin(memberships, eq(authUsers.id, memberships.userId))
        .orderBy(asc(authUsers.email)),
      db.select({ userId: membershipUsage.userId, metric: membershipUsage.metric, usageCount: membershipUsage.usageCount })
        .from(membershipUsage)
        .where(eq(membershipUsage.periodStart, getMembershipPeriodStart())),
    ])

    const usageByUser = new Map<string, UsageTotals>()
    for (const row of usageRows) {
      const totals = usageByUser.get(row.userId) ?? { chatMessages: 0, portfolioGenerations: 0, documentGenerations: 0, imageGenerations: 0, resumeGenerations: 0}
      addUsage(totals, row.metric, row.usageCount)
      usageByUser.set(row.userId, totals)
    }

    const memberRows = accounts
      .filter((account) => !canAccessAdmin({ email: account.email, role: account.role }))
      .map((account) => ({
        userId: account.userId,
        name: account.name,
        email: account.email,
        planCode: isPlanCode(account.planCode) ? account.planCode : 'FREE' as PlanCode,
        status: resolveMembershipStatus(account.assignmentId ? { status: account.status ?? 'active', endsAt: account.endsAt } : null),
        hasAssignment: Boolean(account.assignmentId),
        startsAt: account.startsAt?.toISOString() ?? null,
        endsAt: account.endsAt?.toISOString() ?? null,
        billingInterval: account.billingInterval === 'monthly' || account.billingInterval === 'quarterly' || account.billingInterval === 'yearly' ? account.billingInterval : 'manual',
        razorpayManaged: Boolean(account.razorpaySubscriptionId && account.status !== 'pending'),
        cancelAtPeriodEnd: account.cancelAtPeriodEnd === 'canceling',
        usage: usageByUser.get(account.userId) ?? { chatMessages: 0, portfolioGenerations: 0, documentGenerations: 0, imageGenerations: 0, resumeGenerations: 0},
      }))

    return NextResponse.json({ plans: plans.map(mapPlan), memberships: memberRows }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Admin membership records could not be loaded:', error)
    return NextResponse.json({ error: 'Membership records could not be loaded. Please try again.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  }
  if (!canAccessAdmin(current.account)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  const body: unknown = await request.json().catch(() => null)
  const parsed = membershipUpdateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Enter valid membership settings.' }, { status: 400 })

  try {
    if (parsed.data.action === 'update-plan') {
      if (parsed.data.code === 'FREE' && [parsed.data.monthlyPrice, parsed.data.yearlyPrice].some((price) => price !== null && price !== 0)) {
        return NextResponse.json({ error: 'The FREE membership cannot have a charge.' }, { status: 400 })
      }
      const { code, action: _action, ...values } = parsed.data
      const [plan] = await db.update(membershipPlans)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(membershipPlans.code, code))
        .returning({ code: membershipPlans.code })
      if (!plan) return NextResponse.json({ error: 'That membership plan was not found.' }, { status: 404 })
      return NextResponse.json({ updated: true, code })
    }

    const [target] = await db.select({ id: authUsers.id, email: authUsers.email, role: authUsers.role })
      .from(authUsers)
      .where(eq(authUsers.id, parsed.data.userId))
      .limit(1)
    if (!target) return NextResponse.json({ error: 'That account was not found.' }, { status: 404 })
    if (canAccessAdmin(target)) return NextResponse.json({ error: 'Administrator accounts do not receive membership limits.' }, { status: 400 })

    const endsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : null
    const [existingMembership] = await db.select({
      razorpaySubscriptionId: memberships.razorpaySubscriptionId,
      status: memberships.status,
    })
      .from(memberships)
      .where(eq(memberships.userId, target.id))
      .limit(1)
    if (existingMembership?.razorpaySubscriptionId && existingMembership.status !== 'pending' && (existingMembership.status === 'active' || existingMembership.status === 'canceling')) {
      return NextResponse.json({ error: 'This account has an active Razorpay subscription. The member must manage it through Razorpay before an administrator can change the assignment.' }, { status: 409 })
    }

    await db.insert(memberships).values({
      userId: target.id,
      planCode: parsed.data.planCode,
      status: parsed.data.status,
      startsAt: new Date(),
      endsAt,
      billingInterval: parsed.data.billingInterval,
      updatedByUserId: current.account.id,
    }).onConflictDoUpdate({
      target: memberships.userId,
      set: {
        planCode: parsed.data.planCode,
        status: parsed.data.status,
        startsAt: new Date(),
        endsAt,
        billingInterval: parsed.data.billingInterval,
        razorpaySubscriptionId: null,
        updatedByUserId: current.account.id,
        updatedAt: new Date(),
      },
    })

    return NextResponse.json({ updated: true, userId: target.id, planCode: parsed.data.planCode, status: parsed.data.status })
  } catch (error) {
    console.error('Membership settings could not be updated:', error)
    return NextResponse.json({ error: 'Membership settings could not be saved. Please try again.' }, { status: 500 })
  }
}
