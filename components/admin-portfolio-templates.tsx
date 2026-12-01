'use client'

import { useState, type FormEvent } from 'react'
import useSWR from 'swr'
import { Layers, LoaderCircle, Palette, Save } from 'lucide-react'
import type { PortfolioLayout, PortfolioTemplateOption } from '@/lib/portfolio-template-types'
import { portfolioLayoutLabels } from '@/lib/portfolio-template-types'

type PortfolioTemplateRecord = PortfolioTemplateOption & { planCodes: string[] }
type PortfolioTemplateAdminData = {
  templates: PortfolioTemplateRecord[]
  totalCount: number
  plans: Array<{ code: string; displayName: string; allowPortfolioBuilder: boolean }>
}
type TemplateAction = (payload: Record<string, unknown>, key: string, message: string) => Promise<void>

async function fetchTemplates(url: string): Promise<PortfolioTemplateAdminData> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || 'Portfolio templates could not be loaded.')
  return payload as PortfolioTemplateAdminData
}

function TemplateEditor({
  template,
  plans,
  pending,
  onSave,
}: {
  template?: PortfolioTemplateRecord
  plans: PortfolioTemplateAdminData['plans']
  pending: boolean
  onSave: TemplateAction
}) {
  const id = template?.code ?? 'new-template'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const name = String(values.get('name') ?? '').trim()
    await onSave({
      action: 'save-template',
      ...(template ? { code: template.code } : {}),
      name,
      description: String(values.get('description') ?? '').trim(),
      layout: String(values.get('layout') ?? 'editorial') as PortfolioLayout,
      planCodes: values.getAll('planCodes').map(String),
      isActive: template ? values.get('isActive') === 'on' : true,
    }, id, template ? `${name} updated.` : `${name} added to the template catalog.`)
  }

  return (
    <article className={`admin-portfolio-template-card ${template?.isActive === false ? 'is-inactive' : ''}`}>
      <div className="admin-portfolio-template-card-heading">
        <span className="admin-membership-plan-mark"><Palette aria-hidden="true" /></span>
        <div><p className="admin-kicker">{template ? 'TEMPLATE SETTINGS' : 'NEW TEMPLATE'}</p><h4>{template?.name ?? 'Add a portfolio style'}</h4></div>
        {template && <span className={`admin-membership-plan-state ${template.isActive ? 'is-active' : 'is-inactive'}`}>{template.isActive ? 'Available' : 'Archived'}</span>}
      </div>
      <form className="admin-portfolio-template-form" onSubmit={(event) => void submit(event)}>
        <label htmlFor={`${id}-name`}>Template name
          <input id={`${id}-name`} name="name" defaultValue={template?.name ?? ''} minLength={2} maxLength={80} placeholder="e.g. Product Designer" required />
        </label>
        <label htmlFor={`${id}-description`}>Description
          <textarea id={`${id}-description`} name="description" defaultValue={template?.description ?? ''} maxLength={300} rows={2} placeholder="A short description shown to members." />
        </label>
        <label htmlFor={`${id}-layout`}>Layout style
          <select id={`${id}-layout`} name="layout" defaultValue={template?.layout ?? 'editorial'}>
            {(Object.keys(portfolioLayoutLabels) as PortfolioLayout[]).map((layout) => <option value={layout} key={layout}>{portfolioLayoutLabels[layout]}</option>)}
          </select>
        </label>
        <fieldset className="admin-portfolio-template-plans">
          <legend>Available to plans</legend>
          {plans.map((plan) => <label key={plan.code} htmlFor={`${id}-plan-${plan.code}`}>
            <input id={`${id}-plan-${plan.code}`} type="checkbox" name="planCodes" value={plan.code} defaultChecked={template ? template.planCodes.includes(plan.code) : true} />
            <span>{plan.displayName}</span>
            {!plan.allowPortfolioBuilder && <small>Builder disabled</small>}
          </label>)}
        </fieldset>
        {template && <label className="admin-portfolio-template-active" htmlFor={`${id}-active`}>
          <input id={`${id}-active`} name="isActive" type="checkbox" defaultChecked={template.isActive} />
          <span>Available for new portfolios</span>
        </label>}
        <button className="admin-backup-button" type="submit" disabled={pending}>
          {pending ? <LoaderCircle aria-hidden="true" /> : <Save aria-hidden="true" />}{pending ? 'Saving…' : template ? 'Save template and plan access' : 'Add template'}
        </button>
      </form>
    </article>
  )
}

export function AdminPortfolioTemplates() {
  const { data, error, isLoading, mutate } = useSWR<PortfolioTemplateAdminData>('/api/admin/portfolio-templates', fetchTemplates)
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [actionError, setActionError] = useState('')

  async function saveTemplate(payload: Record<string, unknown>, key: string, successMessage: string) {
    setPendingKey(key)
    setMessage('')
    setActionError('')
    try {
      const response = await fetch('/api/admin/portfolio-templates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Portfolio template could not be saved.')
      await mutate()
      setMessage(successMessage)
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Portfolio template could not be saved.')
    } finally {
      setPendingKey(null)
    }
  }

  const templates = data?.templates ?? []
  const plans = data?.plans ?? []

  return (
    <section className="admin-portfolio-templates" aria-labelledby="admin-portfolio-templates-title">
      <div className="admin-portfolio-templates-heading">
        <div><p className="admin-kicker">PORTFOLIO STUDIO</p><h3 id="admin-portfolio-templates-title">Portfolio templates</h3><p>Create a catalog entry, choose its layout style, and decide which membership plans can use it.</p></div>
        <div className="admin-portfolio-template-count" aria-label={`${isLoading ? 'Loading' : data?.totalCount ?? 0} portfolio templates`}>
          <Layers aria-hidden="true" /><span><strong>{isLoading ? '—' : data?.totalCount ?? 0}</strong> total templates</span>
        </div>
      </div>

      {(error || actionError || message) && <p className={`admin-membership-message ${error || actionError ? 'is-error' : ''}`} role={error || actionError ? 'alert' : 'status'}>{error?.message ?? actionError ?? message}</p>}
      {isLoading ? <p className="admin-empty-state" role="status">Loading portfolio templates…</p>
        : error ? <p className="admin-empty-state">Template settings could not be loaded.</p>
          : <div className="admin-portfolio-template-grid">
            <TemplateEditor key={`new-${data?.totalCount ?? 0}`} plans={plans} pending={pendingKey === 'new-template'} onSave={saveTemplate} />
            {templates.map((template) => <TemplateEditor key={`${template.code}:${JSON.stringify(template)}`} template={template} plans={plans} pending={pendingKey === template.code} onSave={saveTemplate} />)}
          </div>}
    </section>
  )
}
