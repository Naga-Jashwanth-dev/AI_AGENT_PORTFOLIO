'use client'

import { useState } from 'react'
import { CalendarX2, LoaderCircle } from 'lucide-react'
import type { MembershipSummary } from '@/lib/membership-types'

export function MemberBillingControls({
  membership,
  onRefresh,
}: {
  membership: MembershipSummary
  onRefresh?: () => Promise<unknown> | void
}) {
  const [pending, setPending] = useState(false)
  const [confirmingCancellation, setConfirmingCancellation] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function cancelAtPeriodEnd() {
    setPending(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch('/api/membership/cancel', { method: 'POST', credentials: 'same-origin' })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.error || 'Your subscription could not be canceled.')
      setMessage(payload?.endsAt
        ? `Cancellation scheduled. Your membership stays active through ${new Date(payload.endsAt).toLocaleDateString()}.`
        : 'Cancellation scheduled at the end of this billing period.')
      setConfirmingCancellation(false)
      void Promise.resolve(onRefresh?.()).catch(() => undefined)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Your subscription could not be canceled.')
    } finally {
      setPending(false)
    }
  }

  const canCancel = membership.billingProvider === 'razorpay' && membership.status === 'active' && !membership.cancelAtPeriodEnd
  if (!membership.hasRazorpaySubscription) return null

  return (
    <div className="membership-billing-controls">
      <div className="membership-billing-actions">
        {canCancel && !confirmingCancellation && (
          <button className="membership-cancel-link" type="button" onClick={() => { setError(''); setConfirmingCancellation(true) }} disabled={pending}>
            <CalendarX2 size={14} aria-hidden="true" />
            Cancel subscription
          </button>
        )}
      </div>
      {confirmingCancellation && (
        <div className="membership-cancel-confirm" role="group" aria-label="Confirm membership cancellation">
          <p>Your membership will stay active until the end of the paid billing period.</p>
          <button type="button" onClick={() => void cancelAtPeriodEnd()} disabled={pending}>
            {pending ? <LoaderCircle size={13} className="membership-spinner" aria-hidden="true" /> : null}
            Confirm cancellation
          </button>
          <button type="button" onClick={() => setConfirmingCancellation(false)} disabled={pending}>Keep membership</button>
        </div>
      )}
      {message && <p className="membership-billing-message" role="status">{message}</p>}
      {error && <p className="membership-state is-error membership-billing-error" role="alert">{error}</p>}
    </div>
  )
}
