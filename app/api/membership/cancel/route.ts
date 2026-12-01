import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import { memberships } from '@/lib/db/schema'
import { cancelRazorpaySubscription, getRazorpaySubscription } from '@/lib/razorpay'
import { isSameOriginRequest } from '@/lib/membership-billing'

export const dynamic = 'force-dynamic'

function getEndDate(timestamp?: number | null) {
  return typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0
    ? new Date(timestamp * 1000)
    : null
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'This billing request was rejected.' }, { status: 403 })
  }

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to manage your membership.' }, { status: 401 })
  }
  if (canAccessAdmin(current.account)) {
    return NextResponse.json({ error: 'Administrator accounts do not use member subscriptions.' }, { status: 403 })
  }

  try {
    const [membership] = await db.select({ razorpaySubscriptionId: memberships.razorpaySubscriptionId })
      .from(memberships)
      .where(eq(memberships.userId, current.account.id))
      .limit(1)

    if (!membership?.razorpaySubscriptionId) {
      return NextResponse.json({ error: 'There is no active subscription to cancel.' }, { status: 404 })
    }

    const existing = await getRazorpaySubscription(membership.razorpaySubscriptionId)
    if (existing.notes?.userId !== current.account.id) {
      return NextResponse.json({ error: 'Your subscription could not be verified.' }, { status: 409 })
    }
    if (existing.status !== 'active') {
      return NextResponse.json({ error: 'This subscription is no longer active.' }, { status: 409 })
    }

    const subscription = existing.cancel_at_cycle_end === true || existing.cancel_at_cycle_end === 1
      ? existing
      : await cancelRazorpaySubscription(existing.id)
    const endsAt = getEndDate(subscription.current_end)
    if (!endsAt) {
      return NextResponse.json({ error: 'Razorpay did not return a membership end date. Please try again.' }, { status: 502 })
    }

    await db.update(memberships)
      .set({ status: 'canceling', endsAt, updatedAt: new Date() })
      .where(and(
        eq(memberships.userId, current.account.id),
        eq(memberships.razorpaySubscriptionId, subscription.id),
      ))

    return NextResponse.json({ endsAt: endsAt.toISOString() }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Membership subscription could not be canceled:', error)
    return NextResponse.json({ error: 'Your subscription could not be canceled. Please try again.' }, { status: 502 })
  }
}
