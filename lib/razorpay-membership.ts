import 'server-only'

import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { authUsers, membershipPlans, memberships, razorpayPlanMappings } from '@/lib/db/schema'
import type { BillingInterval, PlanCode } from '@/lib/membership-types'
import { createRazorpayPlan, type RazorpaySubscription } from '@/lib/razorpay'

const userIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isPaidPlanCode(value: string | undefined): value is Exclude<PlanCode, 'FREE'> {
  return value === 'GO' || value === 'PRO' || value === 'PREMIUM'
}

export async function getOrCreateRazorpayPlan(input: {
  planCode: PlanCode
  displayName: string
  description: string
  interval: Exclude<BillingInterval, 'manual'>
  amountMinor: number
  currency: string
}) {
  const currency = input.currency.toUpperCase()
  const [existingMapping] = await db.select({ razorpayPlanId: razorpayPlanMappings.razorpayPlanId })
    .from(razorpayPlanMappings)
    .where(and(
      eq(razorpayPlanMappings.planCode, input.planCode),
      eq(razorpayPlanMappings.billingInterval, input.interval),
      eq(razorpayPlanMappings.amountMinor, input.amountMinor),
      eq(razorpayPlanMappings.currency, currency),
    ))
    .limit(1)
  if (existingMapping) return existingMapping.razorpayPlanId

  const createdPlan = await createRazorpayPlan({
    period: input.interval === 'quarterly' ? 'monthly' : input.interval,
    interval: input.interval === 'quarterly' ? 3 : 1,
    name: `${input.displayName} ${input.interval}`.slice(0, 100),
    amount: input.amountMinor,
    currency,
    description: input.description.slice(0, 255),
  })

  await db.insert(razorpayPlanMappings).values({
    planCode: input.planCode,
    billingInterval: input.interval,
    amountMinor: input.amountMinor,
    currency,
    razorpayPlanId: createdPlan.id,
  }).onConflictDoNothing()

  const [savedMapping] = await db.select({ razorpayPlanId: razorpayPlanMappings.razorpayPlanId })
    .from(razorpayPlanMappings)
    .where(and(
      eq(razorpayPlanMappings.planCode, input.planCode),
      eq(razorpayPlanMappings.billingInterval, input.interval),
      eq(razorpayPlanMappings.amountMinor, input.amountMinor),
      eq(razorpayPlanMappings.currency, currency),
    ))
    .limit(1)
  if (!savedMapping) throw new Error('The Razorpay plan could not be saved.')
  return savedMapping.razorpayPlanId
}

function fromUnixTimestamp(timestamp?: number | null) {
  return typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0
    ? new Date(timestamp * 1000)
    : null
}

export async function syncRazorpaySubscription(subscription: RazorpaySubscription) {
  const userId = subscription.notes?.userId
  const planCode = subscription.notes?.planCode
  const billingInterval = subscription.notes?.billingInterval
  if (!userId || !userIdPattern.test(userId) || !isPaidPlanCode(planCode)) return false
  if (billingInterval !== 'monthly' && billingInterval !== 'quarterly' && billingInterval !== 'yearly') return false

  let status: 'active' | 'canceling' | 'canceled' | 'expired' | null = null
  if (subscription.status === 'active') {
    status = subscription.cancel_at_cycle_end === true || subscription.cancel_at_cycle_end === 1 ? 'canceling' : 'active'
  } else if (subscription.status === 'cancelled' || subscription.status === 'canceled') {
    status = 'canceled'
  } else if (subscription.status === 'completed' || subscription.status === 'halted' || subscription.status === 'paused') {
    status = 'expired'
  }
  if (!status) return false

  const [account] = await db.select({ id: authUsers.id })
    .from(authUsers)
    .where(eq(authUsers.id, userId))
    .limit(1)
  if (!account) return false

  const [plan] = await db.select({ code: membershipPlans.code })
    .from(membershipPlans)
    .where(eq(membershipPlans.code, planCode))
    .limit(1)
  if (!plan) return false

  const [currentMembership] = await db.select({
    razorpaySubscriptionId: memberships.razorpaySubscriptionId,
  })
    .from(memberships)
    .where(eq(memberships.userId, userId))
    .limit(1)

  if (!currentMembership || currentMembership.razorpaySubscriptionId !== subscription.id) return false

  const startsAt = fromUnixTimestamp(subscription.created_at)
    ?? fromUnixTimestamp(subscription.current_start)
    ?? new Date()
  const endsAt = fromUnixTimestamp(subscription.current_end)
    ?? fromUnixTimestamp(subscription.ended_at)

  await db.update(memberships)
    .set({
      planCode,
      status,
      startsAt,
      endsAt,
      billingInterval,
      updatedByUserId: null,
      updatedAt: new Date(),
    })
    .where(and(
      eq(memberships.userId, userId),
      eq(memberships.razorpaySubscriptionId, subscription.id),
    ))

  return true
}
