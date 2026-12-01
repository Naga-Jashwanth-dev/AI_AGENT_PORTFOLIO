'use client'

import { CalendarDays, Library, Puzzle } from 'lucide-react'
import { ResumeBuilder } from '@/components/resume-builder'

type PortfolioHistoryItem = {
  id: string
  slug: string
  name: string
  title: string
  location: string | null
  published: boolean
  createdAt: string
}

type DashboardPanelOption = 'scheduled' | 'library' | 'plugins' | 'resume-builder'

export function DashboardOptionPanel({
  option,
  portfolios,
  isLoadingHistory,
  historyError,
  visibilityError,
  visibilityUpdatingId,
  onToggleVisibility,
  userId,
  isAdmin,
}: {
  option: DashboardPanelOption
  userId?: string | null
  isAdmin?: boolean
  portfolios: PortfolioHistoryItem[]
  isLoadingHistory: boolean
  historyError: boolean
  visibilityError: string
  visibilityUpdatingId: string | null
  onToggleVisibility: (id: string, published: boolean) => void
}) {
  if (option === 'resume-builder') return <ResumeBuilder userId={userId} isAdmin={Boolean(isAdmin)} />

  if (option === 'library') {
    return (
      <section className="dashboard-option-panel" aria-labelledby="dashboard-option-title">
        <div className="dashboard-option-icon"><Library aria-hidden="true" size={22} /></div>
        <p className="agent-eyebrow">YOUR WORKSPACE</p>
        <h1 id="dashboard-option-title">Library</h1>
        <p className="dashboard-option-description">Your saved portfolios and shareable pages live here.</p>
        {isLoadingHistory ? <p className="dashboard-option-status" role="status">Loading your library…</p>
          : historyError ? <p className="dashboard-option-status is-error" role="alert">Your library could not be loaded.</p>
            : portfolios.length ? (
              <ul className="dashboard-library-list">
                {portfolios.map((portfolio) => (
                  <li key={portfolio.id}>
                    <div className="dashboard-library-copy">
                      {portfolio.published
                        ? <a href={`/${portfolio.slug}`} target="_blank" rel="noreferrer">{portfolio.name}</a>
                        : <strong>{portfolio.name}</strong>}
                      <span>{portfolio.title}{portfolio.location ? ` · ${portfolio.location}` : ''}</span>
                      <small>{new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(portfolio.createdAt))} · {portfolio.published ? 'Public' : 'Private'}</small>
                    </div>
                    <button
                      className="dashboard-library-visibility"
                      type="button"
                      onClick={() => onToggleVisibility(portfolio.id, !portfolio.published)}
                      disabled={visibilityUpdatingId === portfolio.id}
                      aria-label={`${portfolio.published ? 'Make private' : 'Publish'} ${portfolio.name}`}
                    >{visibilityUpdatingId === portfolio.id ? 'Saving…' : portfolio.published ? 'Make private' : 'Publish'}</button>
                  </li>
                ))}
              </ul>
            ) : <p className="dashboard-option-status">Portfolios you save while signed in will appear here.</p>}
        {visibilityError && <p className="dashboard-option-status is-error" role="alert">{visibilityError}</p>}
      </section>
    )
  }

  const isScheduled = option === 'scheduled'
  const Icon = isScheduled ? CalendarDays : Puzzle

  return (
    <section className="dashboard-option-panel dashboard-option-empty" aria-labelledby="dashboard-option-title">
      <div className="dashboard-option-icon"><Icon aria-hidden="true" size={22} /></div>
      <p className="agent-eyebrow">INFINITY CODERS AI</p>
      <h1 id="dashboard-option-title">{isScheduled ? 'Scheduled' : 'Plugins'}</h1>
      <p className="dashboard-option-description">
        {isScheduled
          ? 'Scheduled tasks are not available in this workspace yet. Start a chat to work with the assistant now.'
          : 'Plugins are not available in this workspace yet. Your built-in tools are ready to use in a new chat.'}
      </p>
      <span className="dashboard-option-badge">Coming soon</span>
    </section>
  )
}
