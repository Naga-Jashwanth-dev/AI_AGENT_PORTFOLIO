import 'server-only'

import { createHmac, timingSafeEqual } from 'node:crypto'
import { resolveRazorpayCredentials } from '@/lib/razorpay-credentials'

const razorpayApiUrl = 'https://api.razorpay.com/v1'

export type RazorpayPlan = {
  id: string
}

export type RazorpayPayment = {
  id: string
  amount: number
  currency: string
  status: string
  subscription_id?: string | null
  created_at?: number
}

export type RazorpaySubscription = {
  id: string
  plan_id: string
  status: string
  total_count?: number
  notes?: Record<string, string>
  current_start?: number | null
  current_end?: number | null
  ended_at?: number | null
  created_at?: number
  cancel_at_cycle_end?: boolean | number
}

export function getRazorpayKeyId() {
  return resolveRazorpayCredentials().keyId
}

async function razorpayRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { keyId, keySecret } = resolveRazorpayCredentials()
  const authorization = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
  const response = await fetch(`${razorpayApiUrl}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${authorization}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })

  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Razorpay request failed (${response.status}).`)
  return payload as T
}

export function createRazorpayPlan(input: {
  period: 'monthly' | 'yearly'
  interval: 1 | 3
  name: string
  amount: number
  currency: string
  description: string
}) {
  return razorpayRequest<RazorpayPlan>('/plans', 'POST', {
    period: input.period,
    interval: input.interval,
    item: {
      name: input.name,
      amount: input.amount,
      currency: input.currency,
      description: input.description,
    },
  })
}

export function createRazorpaySubscription(input: {
  planId: string
  totalCount: number
  notes: Record<string, string>
}) {
  return razorpayRequest<RazorpaySubscription>('/subscriptions', 'POST', {
    plan_id: input.planId,
    total_count: input.totalCount,
    customer_notify: 1,
    notes: input.notes,
  })
}

export function getRazorpaySubscription(subscriptionId: string) {
  return razorpayRequest<RazorpaySubscription>(`/subscriptions/${encodeURIComponent(subscriptionId)}`)
}

export function getRazorpayPayment(paymentId: string) {
  return razorpayRequest<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`)
}

export function cancelRazorpaySubscription(subscriptionId: string) {
  return razorpayRequest<RazorpaySubscription>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    'POST',
    { cancel_at_cycle_end: 1 },
  )
}

export function cancelRazorpaySubscriptionImmediately(subscriptionId: string) {
  return razorpayRequest<RazorpaySubscription>(
    `/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    'POST',
    { cancel_at_cycle_end: 0 },
  )
}

function signatureMatches(secret: string, payload: string, signature: string) {
  if (!/^[a-f\d]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', secret).update(payload).digest()
  const actual = Buffer.from(signature, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export function verifyRazorpayCheckoutSignature(paymentId: string, subscriptionId: string, signature: string) {
  const { keySecret } = resolveRazorpayCredentials()
  return signatureMatches(keySecret, `${paymentId}|${subscriptionId}`, signature)
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!secret) throw new Error('Razorpay webhook signing is not configured.')
  return signatureMatches(secret, rawBody, signature)
}
