'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { getMembershipIntervalPrice } from '@/lib/membership-pricing'
import type { MembershipPlanView, PaidBillingInterval } from '@/lib/membership-types'

type RazorpayPaymentResponse = {
  razorpay_payment_id: string
  razorpay_subscription_id: string
  razorpay_signature: string
}

type RazorpayCheckoutOptions = {
  key: string
  subscription_id: string
  name: string
  description: string
  prefill: { name: string; email: string }
  handler: (response: RazorpayPaymentResponse) => void | Promise<void>
  modal: { ondismiss: () => void }
  theme: { color: string }
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => { open: () => void }
  }
}

let checkoutScriptPromise: Promise<void> | null = null

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve()
  if (!checkoutScriptPromise) {
    checkoutScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.async = true
      script.onload = () => window.Razorpay ? resolve() : reject(new Error('Razorpay checkout could not be loaded.'))
      script.onerror = () => reject(new Error('Razorpay checkout could not be loaded.'))
      document.body.appendChild(script)
    }).catch((error: unknown) => {
      checkoutScriptPromise = null
      throw error
    })
  }
  return checkoutScriptPromise
}

function formatPrice(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency.toUpperCase() }).format(amount)
  } catch {
    return `${currency.toUpperCase()} ${amount.toFixed(2)}`
  }
}

export function MembershipPlanCard({
  plan,
  isCurrent,
  isSelected = false,
  hasActiveRazorpaySubscription,
  children,
}: {
  plan: MembershipPlanView
  isCurrent: boolean
  isSelected?: boolean
  hasActiveRazorpaySubscription: boolean
  children: ReactNode
}) {
  const intervals = (['monthly', 'quarterly', 'yearly'] as const).flatMap((value) => {
    const amount = getMembershipIntervalPrice(plan, value)
    return amount !== null && amount > 0 ? [{ value, amount }] : []
  })
  const [billingInterval, setBillingInterval] = useState<PaidBillingInterval>(intervals[0]?.value ?? 'monthly')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const selectedPrice = intervals.find((interval) => interval.value === billingInterval)
  const canPurchaseCurrentFree = plan.code === 'FREE' && isCurrent && !hasActiveRazorpaySubscription && plan.isActive && intervals.length > 0
  const isCurrentPlan = isCurrent && !canPurchaseCurrentFree
  const canPurchase = plan.isActive && intervals.length > 0 && (!isCurrent || canPurchaseCurrentFree)

  async function startCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canPurchase || !selectedPrice || pending) return

    setPending(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/membership/checkout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planCode: plan.code, billingInterval }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || typeof payload?.subscriptionId !== 'string' || typeof payload?.keyId !== 'string') {
        throw new Error(payload?.error || 'Checkout could not be started.')
      }

      await loadRazorpayCheckout()
      const RazorpayCheckout = window.Razorpay
      if (!RazorpayCheckout) throw new Error('Razorpay checkout could not be loaded.')

      const checkout = new RazorpayCheckout({
        key: payload.keyId,
        subscription_id: payload.subscriptionId,
        name: payload.name,
        description: payload.description,
        prefill: payload.prefill,
        handler: async (payment) => {
          try {
            const verification = await fetch('/api/membership/verify', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payment),
            })
            const result = await verification.json().catch(() => null)
            if (!verification.ok) throw new Error(result?.error || 'Your payment could not be verified.')
            window.location.assign('/?membership_checkout=success')
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Your payment could not be verified.')
            setPending(false)
          }
        },
        modal: {
          ondismiss: () => {
            setPending(false)
            setNotice('Checkout was closed. If you authorized the plan, your membership will update when Razorpay confirms it.')
          },
        },
        theme: { color: '#3769e8' },
      })
      checkout.open()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Checkout could not be started.')
      setPending(false)
    }
  }

  return (
    <article className={`membership-plan-card plan-${plan.code.toLowerCase()}${isCurrentPlan ? ' is-current' : ''}`}>
      <div className="membership-plan-heading">
        <div><span className="membership-plan-label">{plan.code}</span><h3>{plan.displayName}</h3></div>
        {isCurrentPlan ? <span className="membership-current-tag">CURRENT</span> : isSelected ? <span className="membership-current-tag">SELECTED</span> : !plan.isActive && <span className="membership-current-tag">COMING SOON</span>}
      </div>
      <p className="membership-plan-description">{!plan.isActive ? 'This plan is not available yet. Check back soon.' : plan.description || 'A plan for your next career move.'}</p>
      <div className="membership-plan-price" aria-label="Membership pricing">
        {intervals.length ? intervals.map((interval) => (
          <div key={interval.value}>
            <strong>{formatPrice(interval.amount, plan.currency)}</strong>
            <span> / {interval.value === 'monthly' ? 'month' : interval.value === 'quarterly' ? '3 months' : 'year'}</span>
          </div>
        )) : <strong>{plan.code === 'FREE' ? 'Free' : 'Price not configured'}</strong>}
        {intervals.length > 0 && <small>Secure recurring billing through Razorpay.</small>}
      </div>
      {children}
      {isCurrentPlan ? (
        <button className="membership-plan-action is-current" type="button" disabled aria-current="true">Current plan</button>
      ) : hasActiveRazorpaySubscription ? (
        <button className="membership-plan-action is-current" type="button" disabled>Manage current subscription first</button>
      ) : canPurchase ? (
        <form className="membership-checkout-form" onSubmit={startCheckout}>
          <label className="membership-billing-interval-label" htmlFor={`membership-interval-${plan.code}`}>
            Billing interval
          </label>
          <select
            id={`membership-interval-${plan.code}`}
            className="membership-billing-interval"
            value={billingInterval}
            onChange={(event) => setBillingInterval(event.target.value as PaidBillingInterval)}
            disabled={pending}
          >
            {intervals.map((interval) => (
              <option key={interval.value} value={interval.value}>
                {interval.value === 'monthly' ? 'Monthly' : interval.value === 'quarterly' ? 'Every 3 months' : 'Yearly'} · {formatPrice(interval.amount, plan.currency)}
              </option>
            ))}
          </select>
          <button className="membership-plan-action" type="submit" disabled={pending} aria-busy={pending}>
            {pending && <LoaderCircle size={14} className="membership-spinner" aria-hidden="true" />}
            {pending ? 'Opening secure checkout…' : 'Continue to checkout'}
          </button>
          {notice && <p className="membership-billing-message" role="status">{notice}</p>}
          {error && <p className="membership-state is-error membership-checkout-error" role="alert">{error}</p>}
        </form>
      ) : (
        <button className="membership-plan-action is-current" type="button" disabled>
          {!plan.isActive ? 'Coming soon' : plan.code === 'FREE' ? 'Free plan' : 'Price not configured'}
        </button>
      )}
    </article>
  )
}
