'use client'

import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { BadgeCheck, CircleAlert, LoaderCircle, Save, ShieldCheck, Users } from 'lucide-react'
import { AdminPortfolioTemplates } from '@/components/admin-portfolio-templates'
import type { BillingInterval, MembershipPlanView, MembershipStatus, MembershipUsageView, PlanCode } from '@/lib/membership-types'

type AdminMembershipRecord = {
  userId: string
  name: string | null
  email: string
  planCode: PlanCode
  status: MembershipStatus
  hasAssignment: boolean
  startsAt: string | null
  endsAt: string | null
  billingInterval: BillingInterval
  razorpayManaged: boolean
  cancelAtPeriodEnd: boolean
  usage: MembershipUsageView
}

type AdminMembershipResponse = {
  plans: MembershipPlanView[]
  memberships: AdminMembershipRecord[]
}

type AdminActionPayload = Record<string, unknown>
type SaveAction = (key: string, payload: AdminActionPayload, message: string) => Promise<void>

async function fetchAdminMemberships(url: string): Promise<AdminMembershipResponse> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || 'Membership management data could not be loaded.')
  return payload as AdminMembershipResponse
}

function readNumber(form: FormData, key: string) {
  const value = String(form.get(key) ?? '').trim()
  return value ? Number(value) : null
}

function PlanEditor({ plan, pending, onSave }: { plan: MembershipPlanView; pending: boolean; onSave: SaveAction }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    await onSave(`plan:${plan.code}`, {
      action: 'update-plan',
      code: plan.code,
      description: String(values.get('description') ?? '').trim(),
      monthlyPrice: readNumber(values, 'monthlyPrice'),
      yearlyPrice: readNumber(values, 'yearlyPrice'),
      currency: String(values.get('currency') ?? 'INR').trim().toUpperCase(),
      monthlyChatLimit: Number(values.get('monthlyChatLimit')),
      monthlyPortfolioLimit: Number(values.get('monthlyPortfolioLimit')),
      monthlyDocumentLimit: Number(values.get('monthlyDocumentLimit')),
      monthlyImageLimit: Number(values.get('monthlyImageLimit')),
      monthlyResumeLimit: Number(values.get('monthlyResumeLimit')),
      allowChatAccess: values.get('allowChatAccess') === 'on',
      allowPortfolioBuilder: values.get('allowPortfolioBuilder') === 'on',
      allowDocumentAnalysis: values.get('allowDocumentAnalysis') === 'on',
      allowImageGeneration: values.get('allowImageGeneration') === 'on',
      allowFileUploads: values.get('allowFileUploads') === 'on',
      allowAdvancedModels: values.get('allowAdvancedModels') === 'on',
      allowAgentTools: values.get('allowAgentTools') === 'on',
      isActive: values.get('isActive') === 'available',
    }, `${plan.displayName} settings saved.`)
  }

  const prefix = `plan-${plan.code.toLowerCase()}`
  return (
    <article className="admin-membership-plan-card">
      <div className="admin-membership-plan-heading">
        <span className="admin-membership-plan-mark"><BadgeCheck aria-hidden="true" /></span>
        <div><p className="admin-kicker">PLAN SETTINGS</p><h3>{plan.displayName}</h3></div>
        <span className={`admin-membership-plan-state ${plan.isActive ? 'is-active' : 'is-inactive'}`}>{plan.isActive ? 'Available' : 'Not available'}</span>
      </div>
      <form className="admin-membership-plan-form" onSubmit={(event) => void submit(event)}>
        <label className="admin-membership-wide-field" htmlFor={`${prefix}-description`}>Description
          <input id={`${prefix}-description`} name="description" defaultValue={plan.description} maxLength={500} />
        </label>
        <div className="admin-membership-field-grid">
          <label htmlFor={`${prefix}-monthly-price`}>Monthly price
            <input id={`${prefix}-monthly-price`} name="monthlyPrice" type="number" min="0" max="1000000" step="0.01" defaultValue={plan.monthlyPrice ?? ''} placeholder="Unset" readOnly={plan.code === 'FREE'} />
          </label>
          <label htmlFor={`${prefix}-yearly-price`}>Yearly price
            <input id={`${prefix}-yearly-price`} name="yearlyPrice" type="number" min="0" max="1000000" step="0.01" defaultValue={plan.yearlyPrice ?? ''} placeholder="Unset" readOnly={plan.code === 'FREE'} />
          </label>
          <label htmlFor={`${prefix}-currency`}>Currency
            <input id={`${prefix}-currency`} name="currency" defaultValue={plan.currency} minLength={3} maxLength={3} pattern="[A-Za-z]{3}" required />
          </label>
        </div>
        <p className="admin-membership-pricing-note">{plan.code === 'FREE' ? 'The FREE plan has no charge. Configure its own monthly limits and included capabilities below.' : 'These are the actual Razorpay checkout amounts for new subscribers. The 3-month option is calculated as three times the monthly price. Existing subscriptions keep their current price. A blank or zero price disables a paid interval.'}</p>
        <div className="admin-membership-field-grid">
          <label htmlFor={`${prefix}-chat-limit`}>AI chats / month
            <input id={`${prefix}-chat-limit`} name="monthlyChatLimit" type="number" min="0" max="10000000" step="1" defaultValue={plan.monthlyChatLimit} required />
          </label>
          <label htmlFor={`${prefix}-portfolio-limit`}>Portfolios / month
            <input id={`${prefix}-portfolio-limit`} name="monthlyPortfolioLimit" type="number" min="0" max="10000000" step="1" defaultValue={plan.monthlyPortfolioLimit} required />
          </label>
          <label htmlFor={`${prefix}-document-limit`}>Documents / month
            <input id={`${prefix}-document-limit`} name="monthlyDocumentLimit" type="number" min="0" max="10000000" step="1" defaultValue={plan.monthlyDocumentLimit} required />
          </label>
          <label htmlFor={`${prefix}-image-limit`}>Images / month
            <input id={`${prefix}-image-limit`} name="monthlyImageLimit" type="number" min="0" max="10000000" step="1" defaultValue={plan.monthlyImageLimit} required />
          </label>
          <label htmlFor={`${prefix}-resume-limit`}>Resume builds / month
            <input id={`${prefix}-resume-limit`} name="monthlyResumeLimit" type="number" min="0" max="10000000" step="1" defaultValue={plan.monthlyResumeLimit} required />
          </label>
        </div>
        <fieldset className="admin-membership-plan-flags">
          <legend>Included capabilities</legend>
          <label><input name="allowChatAccess" type="checkbox" defaultChecked={plan.allowChatAccess} /> AI chat access</label>
          <label><input name="allowPortfolioBuilder" type="checkbox" defaultChecked={plan.allowPortfolioBuilder} /> Portfolio builder</label>
          <label><input name="allowDocumentAnalysis" type="checkbox" defaultChecked={plan.allowDocumentAnalysis} /> Document analysis</label>
          <label><input name="allowImageGeneration" type="checkbox" defaultChecked={plan.allowImageGeneration} /> AI image generation</label>
          <label><input name="allowFileUploads" type="checkbox" defaultChecked={plan.allowFileUploads} /> Chat file uploads</label>
          <label><input name="allowAdvancedModels" type="checkbox" defaultChecked={plan.allowAdvancedModels} /> Advanced AI models</label>
          <label><input name="allowAgentTools" type="checkbox" defaultChecked={plan.allowAgentTools} /> Agent tools</label>
          <label htmlFor={`${prefix}-availability`}>Plan availability
            <select id={`${prefix}-availability`} name="isActive" defaultValue={plan.isActive ? 'available' : 'unavailable'}>
              <option value="available">Available</option>
              <option value="unavailable">Not available</option>
            </select>
          </label>
        </fieldset>
        <button className="admin-backup-button" type="submit" disabled={pending}>
          {pending ? <LoaderCircle aria-hidden="true" /> : <Save aria-hidden="true" />}{pending ? 'Saving…' : 'Save plan settings'}
        </button>
      </form>
    </article>
  )
}

function MembershipAccountRow({ record, plans, pending, onSave }: { record: AdminMembershipRecord; plans: MembershipPlanView[]; pending: boolean; onSave: SaveAction }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const endDate = String(values.get('endsAt') ?? '')
    await onSave(`member:${record.userId}`, {
      action: 'assign-membership',
      userId: record.userId,
      planCode: String(values.get('planCode')),
      status: String(values.get('status')),
      endsAt: endDate ? new Date(`${endDate}T23:59:59.999Z`).toISOString() : null,
      billingInterval: String(values.get('billingInterval')),
    }, `Membership saved for ${record.email}.`)
  }

  const formId = `membership-${record.userId}`
  const lockedByRazorpay = record.razorpayManaged && record.status === 'active'
  return (
    <tr>
      <td><strong>{record.name || record.email.split('@')[0]}</strong><span>{record.email}</span></td>
      <td>
        <span className={`admin-status-pill ${record.status === 'active' ? 'is-active' : 'is-suspended'}`}><i aria-hidden="true" />{record.status}</span>
        <small className="admin-membership-assignment-note">{record.razorpayManaged
          ? record.cancelAtPeriodEnd ? 'Razorpay subscription · cancellation scheduled' : 'Razorpay-managed subscription'
          : record.hasAssignment ? `Assigned ${record.planCode}` : 'Default FREE access'}</small>
      </td>
      <td>
        <div className="admin-membership-usage-summary">
          <span>Chats {record.usage.chatMessages}</span>
          <span>Portfolios {record.usage.portfolioGenerations}</span>
          <span>Docs {record.usage.documentGenerations}</span>
          <span>Images {record.usage.imageGenerations}</span>
          <span>Resumes {record.usage.resumeGenerations}</span>
        </div>
      </td>
      <td>
        <form id={formId} className="admin-membership-assignment-form" onSubmit={(event) => void submit(event)}>
          <label htmlFor={`${formId}-plan`}>Plan
            <select id={`${formId}-plan`} name="planCode" defaultValue={record.planCode} disabled={lockedByRazorpay}>
              {plans.map((plan) => <option key={plan.code} value={plan.code}>{plan.displayName}{plan.isActive ? '' : ' (not available)'}</option>)}
            </select>
          </label>
          <label htmlFor={`${formId}-status`}>Status
            <select id={`${formId}-status`} name="status" defaultValue={record.status} disabled={lockedByRazorpay}>
              <option value="active">Active</option><option value="expired">Expired</option><option value="canceled">Canceled</option>
            </select>
          </label>
          <label htmlFor={`${formId}-ends`}>End date (UTC)
            <input id={`${formId}-ends`} name="endsAt" type="date" defaultValue={record.endsAt ? record.endsAt.slice(0, 10) : ''} disabled={lockedByRazorpay} />
          </label>
          <label htmlFor={`${formId}-billing`}>Assignment interval
            <select id={`${formId}-billing`} name="billingInterval" defaultValue={record.billingInterval} disabled={lockedByRazorpay}>
              <option value="manual">Manual</option><option value="monthly">Monthly</option><option value="quarterly">Every 3 months</option><option value="yearly">Yearly</option>
            </select>
          </label>
        </form>
      </td>
      <td><button className="admin-quiet-button admin-membership-save" type="submit" form={formId} disabled={pending || lockedByRazorpay}>{pending ? 'Saving…' : lockedByRazorpay ? 'Razorpay manages billing' : 'Save'}</button></td>
    </tr>
  )
}

export function AdminMembershipManagement() {
  const { data, error, isLoading, mutate } = useSWR<AdminMembershipResponse>('/api/admin/memberships', fetchAdminMemberships)
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const plans = data?.plans ?? []
  const accounts = data?.memberships ?? []
  const activeCount = accounts.filter((account) => account.status === 'active' && account.planCode !== 'FREE').length
  const expiredCount = accounts.filter((account) => account.status === 'expired').length

  async function saveChange(key: string, payload: AdminActionPayload, successMessage: string) {
    setPendingKey(key)
    setMessage('')
    setActionError('')
    try {
      const response = await fetch('/api/admin/memberships', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Membership settings could not be saved.')
      await mutate()
      setMessage(successMessage)
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Membership settings could not be saved.')
    } finally {
      setPendingKey(null)
    }
  }

  return (
    <section className="admin-membership-section" aria-labelledby="admin-membership-title">
      <div className="admin-membership-section-heading">
        <div><p className="admin-kicker">MEMBERSHIP OPERATIONS</p><h2 id="admin-membership-title">Plans and assignments</h2><p>Configure access limits and Razorpay checkout prices. Manually assigned memberships remain available for account support.</p></div>
        <span className="admin-membership-private"><ShieldCheck aria-hidden="true" /> Admin only</span>
      </div>

      <div className="admin-membership-stats" aria-label="Membership statistics">
        <article><span><Users aria-hidden="true" /> Regular accounts</span><strong>{isLoading ? '—' : accounts.length}</strong></article>
        <article><span><BadgeCheck aria-hidden="true" /> Active paid plans</span><strong>{isLoading ? '—' : activeCount}</strong></article>
        <article><span><CircleAlert aria-hidden="true" /> Expired plans</span><strong>{isLoading ? '—' : expiredCount}</strong></article>
        {plans.map((plan) => <article key={plan.code}><span>{plan.displayName} members</span><strong>{isLoading ? '—' : accounts.filter((account) => account.planCode === plan.code && account.status === 'active').length}</strong></article>)}
      </div>

      {(error || actionError || message) && <p className={`admin-membership-message ${error || actionError ? 'is-error' : ''}`} role={error || actionError ? 'alert' : 'status'}>{error?.message ?? actionError ?? message}</p>}
      <div className="admin-membership-plans">
        {plans.map((plan) => <PlanEditor key={`${plan.code}:${JSON.stringify(plan)}`} plan={plan} pending={pendingKey === `plan:${plan.code}`} onSave={saveChange} />)}
        {!isLoading && !error && plans.length === 0 && <p className="admin-empty-state">Plan settings are unavailable. Check that the membership plan catalog is configured.</p>}
      </div>

      <AdminPortfolioTemplates />

      <div className="admin-membership-accounts">
        <div className="admin-membership-accounts-heading"><div><h3>Account assignments</h3><p>Expirations are applied automatically when a user&apos;s next request is checked.</p></div><span>{accounts.length} accounts</span></div>
        {isLoading ? <p className="admin-empty-state" role="status">Loading membership assignments…</p>
          : error ? <p className="admin-empty-state">Membership assignments could not be loaded.</p>
            : <div className="admin-table-scroll">
              <table className="admin-table admin-membership-table">
                <thead><tr><th scope="col">Account</th><th scope="col">Current status</th><th scope="col">Usage this month</th><th scope="col">Assignment controls</th><th scope="col"><span className="sr-only">Save</span></th></tr></thead>
                <tbody>{accounts.map((record) => <MembershipAccountRow key={`${record.userId}:${record.planCode}:${record.status}:${record.endsAt ?? ''}:${record.billingInterval}`} record={record} plans={plans} pending={pendingKey === `member:${record.userId}`} onSave={saveChange} />)}</tbody>
              </table>
              {!accounts.length && <p className="admin-empty-state">No regular user accounts are registered yet.</p>}
            </div>}
      </div>
    </section>
  )
}
