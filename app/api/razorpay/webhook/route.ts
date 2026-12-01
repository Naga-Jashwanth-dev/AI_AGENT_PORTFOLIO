import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { memberships, razorpayPayments } from '@/lib/db/schema'
import { getRazorpayPayment, getRazorpaySubscription, verifyRazorpayWebhookSignature } from '@/lib/razorpay'
import { syncRazorpaySubscription } from '@/lib/razorpay-membership'

export const dynamic = 'force-dynamic'

const subscriptionEvents = new Set([
  'subscription.activated',
  'subscription.charged',
  'subscription.cancelled',
  'subscription.completed',
  'subscription.halted',
  'subscription.paused',
  'subscription.resumed',
  'subscription.updated',
])

type RazorpayWebhookPayload = {
  event?: string
  payload?: {
    subscription?: { entity?: { id?: string } }
    payment?: { entity?: { id?: string; subscription_id?: string | null } }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export async function POST(request: Request) {
  const signature = request.headers.get('x-razorpay-signature')
  if (!signature) return NextResponse.json({ error: 'Razorpay signature is required.' }, { status: 400 })

  const rawBody = await request.text()
  if (Buffer.byteLength(rawBody, 'utf8') > 1_000_000) return NextResponse.json({ error: 'Webhook payload is too large.' }, { status: 413 })

  try {
    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      return NextResponse.json({ error: 'Razorpay signature verification failed.' }, { status: 400 })
    }
  } catch {
    return NextResponse.json({ error: 'Razorpay webhook signing is not configured.' }, { status: 503 })
  }

  let event: RazorpayWebhookPayload
  try {
    const parsed: unknown = JSON.parse(rawBody)
    if (!isRecord(parsed) || typeof parsed.event !== 'string' || !isRecord(parsed.payload)) throw new Error('Invalid event')
    event = parsed as RazorpayWebhookPayload
  } catch {
    return NextResponse.json({ error: 'Webhook payload is invalid.' }, { status: 400 })
  }

  const eventId = request.headers.get('x-razorpay-event-id')?.trim().slice(0, 200) || null
  const subscriptionId = event.payload?.subscription?.entity?.id
    ?? event.payload?.payment?.entity?.subscription_id
  const paymentId = event.payload?.payment?.entity?.id

  try {
    let subscription: Awaited<ReturnType<typeof getRazorpaySubscription>> | null = null
    if (subscriptionId && subscriptionEvents.has(event.event!)) {
      subscription = await getRazorpaySubscription(subscriptionId)
      await syncRazorpaySubscription(subscription)
    }

    if (paymentId && subscriptionId && (event.event === 'subscription.charged' || event.event === 'payment.captured')) {
      const [membership, payment] = await Promise.all([
        db.select({ userId: memberships.userId })
          .from(memberships)
          .where(eq(memberships.razorpaySubscriptionId, subscriptionId))
          .limit(1),
        getRazorpayPayment(paymentId),
      ])
      const account = membership[0]
      if (account && payment.id === paymentId && payment.status === 'captured'
        && (!payment.subscription_id || payment.subscription_id === subscriptionId)
        && Number.isSafeInteger(payment.amount) && payment.amount > 0
        && /^[A-Z]{3}$/.test(payment.currency)) {
        await db.insert(razorpayPayments).values({
          razorpayPaymentId: payment.id,
          razorpayEventId: eventId,
          userId: account.userId,
          subscriptionId,
          amountMinor: payment.amount,
          currency: payment.currency,
          status: payment.status,
          eventType: event.event!,
          providerCreatedAt: payment.created_at ? new Date(payment.created_at * 1_000) : null,
        }).onConflictDoNothing()
      }
    }

    if (!subscription && !paymentId && !subscriptionEvents.has(event.event!)) {
      return NextResponse.json({ received: true })
    }
    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('Razorpay webhook processing failed:', error instanceof Error ? error.message : 'Unknown error')
    return NextResponse.json({ error: 'Razorpay webhook processing failed.' }, { status: 500 })
  }
}
