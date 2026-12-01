import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import { memberships, razorpayPayments } from '@/lib/db/schema'
import { getRazorpayPayment, getRazorpaySubscription, verifyRazorpayCheckoutSignature } from '@/lib/razorpay'
import { syncRazorpaySubscription } from '@/lib/razorpay-membership'
import { isSameOriginRequest } from '@/lib/membership-billing'

export const dynamic = 'force-dynamic'

const verificationSchema = z.object({
  razorpay_payment_id: z.string().min(1).max(200),
  razorpay_subscription_id: z.string().min(1).max(200),
  razorpay_signature: z.string().regex(/^[a-f\d]{64}$/i),
}).strict()

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'This billing request was rejected.' }, { status: 403 })
  }

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to verify this membership payment.' }, { status: 401 })
  }
  if (canAccessAdmin(current.account)) {
    return NextResponse.json({ error: 'Administrator accounts do not use member subscriptions.' }, { status: 403 })
  }

  const parsed = verificationSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'The payment confirmation could not be verified.' }, { status: 400 })

  const { razorpay_payment_id: paymentId, razorpay_subscription_id: subscriptionId, razorpay_signature: signature } = parsed.data
  const [membership] = await db.select({ razorpaySubscriptionId: memberships.razorpaySubscriptionId })
    .from(memberships)
    .where(and(
      eq(memberships.userId, current.account.id),
      eq(memberships.razorpaySubscriptionId, subscriptionId),
    ))
    .limit(1)

  if (!membership?.razorpaySubscriptionId) {
    return NextResponse.json({ error: 'This subscription could not be linked to your account.' }, { status: 409 })
  }

  try {
    if (!verifyRazorpayCheckoutSignature(paymentId, membership.razorpaySubscriptionId, signature)) {
      return NextResponse.json({ error: 'The payment confirmation could not be verified.' }, { status: 400 })
    }

    const [subscription, payment] = await Promise.all([
      getRazorpaySubscription(membership.razorpaySubscriptionId),
      getRazorpayPayment(paymentId),
    ])
    if (subscription.notes?.userId !== current.account.id
      || (payment.subscription_id && payment.subscription_id !== membership.razorpaySubscriptionId)) {
      return NextResponse.json({ error: 'This subscription could not be linked to your account.' }, { status: 409 })
    }
    if (payment.id !== paymentId || !Number.isSafeInteger(payment.amount) || payment.amount <= 0 || !/^[A-Z]{3}$/.test(payment.currency)) {
      return NextResponse.json({ error: 'Razorpay returned invalid payment details.' }, { status: 502 })
    }

    if (payment.status === 'captured') {
      await db.insert(razorpayPayments).values({
        razorpayPaymentId: payment.id,
        razorpayEventId: null,
        userId: current.account.id,
        subscriptionId: membership.razorpaySubscriptionId,
        amountMinor: payment.amount,
        currency: payment.currency,
        status: payment.status,
        eventType: 'checkout.verified',
        providerCreatedAt: payment.created_at ? new Date(payment.created_at * 1_000) : null,
      }).onConflictDoNothing()
    }

    const activated = await syncRazorpaySubscription(subscription)
    return NextResponse.json({ verified: true, activated }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Razorpay payment confirmation could not be verified:', error)
    return NextResponse.json({ error: 'Razorpay could not confirm your payment. Please try again shortly.' }, { status: 502 })
  }
}
