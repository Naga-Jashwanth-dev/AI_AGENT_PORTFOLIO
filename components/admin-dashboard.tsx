'use client'

import { useState } from 'react'
import type { ResumeContent } from '@/lib/resume-builder'
import useSWR from 'swr'
import { ArrowDownRight, ArrowUpRight, BadgeCheck, Ban, BriefcaseBusiness, CircleCheck, ExternalLink, FileText, Search, ShieldCheck, Users, X } from 'lucide-react'
import { ADMINISTRATOR_CONTACTS } from '@/lib/auth/admin-policy'
import { AdminDataBackup } from '@/components/admin-data-backup'
import { AdminMembershipManagement } from '@/components/admin-membership-management'

type Account = {
  id: string
  name: string | null
  email: string
  phoneNumber: string | null
  role: string | null
  banned: boolean | null
  banExpires: string | null
  createdAt: string
}

type Portfolio = {
  id: string
  slug: string
  name: string
  title: string
  portfolioTemplate: string
  location: string | null
  published: boolean
  createdAt: string
  ownerUserId: string | null
  ownerName: string | null
  ownerEmail: string | null
}

type PortfolioDetail = {
  id: string
  slug: string
  name: string
  title: string
  location: string | null
  themeColor: string
  summary: string
  experience: Array<{ role: string; company: string; dates: string; description: string }>
  skills: string[]
  education: Array<{ degree: string; school: string; dates: string }>
  highlights: Array<{ title: string; evidence: string; kind?: string }>
  published: boolean
  createdAt: string
}

type ChatConversation = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  userId: string
  ownerName: string | null
  ownerEmail: string | null
  messageCount: number
}
type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; attachmentName: string | null; createdAt: string }
type ChatDetail = { id: string; title: string; createdAt: string; updatedAt: string; ownerName: string | null; ownerEmail: string | null }
type Overview = { accounts: Account[]; portfolios: Portfolio[] }
type DetailResponse = { portfolio: PortfolioDetail }
type ChatsResponse = { conversations: ChatConversation[] }
type ChatDetailResponse = { conversation: ChatDetail; messages: ChatMessage[] }
type ResumeRecord = {
  id: string
  ownerUserId: string
  title: string
  content: ResumeContent
  atsScore: number | null
  createdAt: string
  updatedAt: string
  ownerName: string | null
  ownerEmail: string | null
}
type ResumeResponse = { resumes: ResumeRecord[]; accounts: Account[] }

async function readResponse<T>(response: Response, fallbackMessage: string): Promise<T> {
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
      ? payload.error
      : fallbackMessage
    throw new Error(message)
  }
  if (payload === null) throw new Error(fallbackMessage)
  return payload as T
}

const fetcher = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  return readResponse<T>(response, 'Unable to load administrator data.')
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(value))
}

export function AdminDashboard({ adminName, adminEmail }: { adminName: string; adminEmail: string }) {
  const [tab, setTab] = useState<'portfolios' | 'accounts' | 'chats' | 'resumes'>('portfolios')
  const [search, setSearch] = useState('')
  const [ownerFilter, setOwnerFilter] = useState('')
  const [selectedPortfolio, setSelectedPortfolio] = useState<string | null>(null)
  const [selectedChat, setSelectedChat] = useState<string | null>(null)
  const [selectedResume, setSelectedResume] = useState<string | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState('')
  const { data, error, isLoading, mutate } = useSWR<Overview>('/api/admin', fetcher)
  const { data: detailData, isLoading: isLoadingDetail } = useSWR<DetailResponse>(
    selectedPortfolio ? `/api/admin/portfolios/${selectedPortfolio}` : null,
    fetcher,
  )
  const { data: chatsData, error: chatsError, isLoading: isLoadingChats, mutate: mutateChats } = useSWR<ChatsResponse>('/api/admin/chats', fetcher)
  const { data: resumeData, error: resumesError, isLoading: isLoadingResumes, mutate: mutateResumes } = useSWR<ResumeResponse>('/api/resumes', fetcher)
  const { data: chatDetailData, isLoading: isLoadingChatDetail } = useSWR<ChatDetailResponse>(
    selectedChat ? `/api/admin/chats/${selectedChat}` : null,
    fetcher,
  )

  const accounts = data?.accounts ?? []
  const portfolios = data?.portfolios ?? []
  const normalizedSearch = search.trim().toLowerCase()
  const filteredAccounts = accounts.filter((account) =>
    `${account.name ?? ''} ${account.email} ${account.phoneNumber ?? ''} ${account.role ?? ''} ${account.banned ? 'suspended' : 'active'}`.toLowerCase().includes(normalizedSearch),
  )
  const filteredPortfolios = portfolios.filter((portfolio) => {
    const matchesOwner = !ownerFilter || portfolio.ownerUserId === ownerFilter
    const matchesSearch = `${portfolio.name} ${portfolio.title} ${portfolio.ownerName ?? ''} ${portfolio.ownerEmail ?? ''}`
      .toLowerCase()
      .includes(normalizedSearch)
    return matchesOwner && matchesSearch
  })
  const conversations = chatsData?.conversations ?? []
  const filteredChats = conversations.filter((conversation) =>
    `${conversation.title} ${conversation.ownerName ?? ''} ${conversation.ownerEmail ?? ''}`.toLowerCase().includes(normalizedSearch),
  )
  const resumeRecords = resumeData?.resumes ?? []
  const filteredResumes = resumeRecords.filter((resume) =>
    `${resume.title} ${resume.ownerName ?? ''} ${resume.ownerEmail ?? ''} ${resume.content.fullName} ${resume.content.headline}`.toLowerCase().includes(normalizedSearch),
  )
  const publishedCount = portfolios.filter((portfolio) => portfolio.published).length
  const detail = detailData?.portfolio
  const resumeSource = detail?.highlights.find((highlight) => highlight.kind === 'resume-source')?.evidence

  async function updatePublishState(portfolio: Portfolio, published: boolean) {
    setPendingId(portfolio.id)
    setActionMessage('')
    try {
      const response = await fetch(`/api/admin/portfolios/${portfolio.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ published }),
      })
      await readResponse<unknown>(response, 'Unable to update portfolio visibility.')
      await mutate()
      setActionMessage(`${portfolio.name} is now ${published ? 'published' : 'unpublished'}.`)
    } catch (caught) {
      setActionMessage(caught instanceof Error ? caught.message : 'Unable to update portfolio visibility.')
    } finally {
      setPendingId(null)
    }
  }

  async function updateAccountStatus(account: Account, banned: boolean) {
    const accountPendingId = `account:${account.id}`
    if (banned && !window.confirm(`Suspend ${account.email}? They will not be able to use this account while it is suspended.`)) return

    setPendingId(accountPendingId)
    setActionMessage('')
    try {
      const response = await fetch('/api/admin', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: account.id, banned }),
      })
      await readResponse<unknown>(response, 'Unable to update this account.')
      await mutate()
      setActionMessage(`${account.email} is now ${banned ? 'suspended' : 'active'}.`)
    } catch (caught) {
      setActionMessage(caught instanceof Error ? caught.message : 'Unable to update this account.')
    } finally {
      setPendingId(null)
    }
  }

  async function deletePortfolio(portfolio: Portfolio) {
    const confirmed = window.confirm(`Delete ${portfolio.name}'s portfolio? This also removes its stored portrait and cannot be undone.`)
    if (!confirmed) return

    setPendingId(portfolio.id)
    setActionMessage('')
    try {
      const response = await fetch(`/api/admin/portfolios/${portfolio.id}`, { method: 'DELETE' })
      await readResponse<unknown>(response, 'Unable to delete this portfolio.')
      if (selectedPortfolio === portfolio.id) setSelectedPortfolio(null)
      await mutate()
      setActionMessage(`${portfolio.name}'s portfolio was deleted.`)
    } catch (caught) {
      setActionMessage(caught instanceof Error ? caught.message : 'Unable to delete this portfolio.')
    } finally {
      setPendingId(null)
    }
  }

  async function deleteResume(resume: ResumeRecord) {
    if (!window.confirm(`Delete “${resume.title}” for ${resume.ownerEmail ?? 'this account'}? This cannot be undone.`)) return
    setPendingId(`resume:${resume.id}`)
    setActionMessage('')
    try {
      const response = await fetch('/api/resumes', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: resume.id }),
      })
      await readResponse<unknown>(response, 'Unable to delete this resume.')
      if (selectedResume === resume.id) setSelectedResume(null)
      await mutateResumes()
      setActionMessage(`“${resume.title}” was deleted.`)
    } catch (caught) {
      setActionMessage(caught instanceof Error ? caught.message : 'Unable to delete this resume.')
    } finally {
      setPendingId(null)
    }
  }

  function showAccountPortfolios(account: Account) {
    setOwnerFilter(account.id)
    setSearch('')
    setTab('portfolios')
  }

  return (
    <main className="admin-shell">
      <header className="admin-topbar">
        <a className="admin-brand" href="/" aria-label="INFINITY CODERS AI workspace">INFINITY CODERS <span>AI</span></a>
        <div className="admin-topbar-account">
          <span className="admin-topbar-icon"><ShieldCheck aria-hidden="true" /></span>
          <span><strong>{adminName}</strong><small>{adminEmail}</small></span>
          <a href="/" aria-label="Return to workspace"><X aria-hidden="true" /></a>
        </div>
      </header>

      <div className="admin-content">
        <div className="admin-heading-row">
          <div>
            <p className="admin-kicker">CENTRAL ADMINISTRATION</p>
            <h1>Portfolio operations</h1>
            <p className="admin-subtitle">Manage accounts, portfolios, and AI conversations across this workspace.</p>
          </div>
          <div className="admin-private-note"><ShieldCheck aria-hidden="true" /><span>Visible to administrators only</span></div>
        </div>

        <section className="admin-admins-panel" aria-labelledby="admin-admins-title">
          <div className="admin-admins-heading">
            <p className="admin-kicker">ADMINISTRATOR CONTACTS</p>
            <h2 id="admin-admins-title">Administrators</h2>
          </div>
          <ul className="admin-admins-list">
            {ADMINISTRATOR_CONTACTS.map(({ name, email }) => (
              <li key={email}>
                <ShieldCheck aria-hidden="true" />
                <span><strong><a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`} target="_blank" rel="noopener noreferrer" aria-label={`Email ${name} at ${email}`}>{name}</a></strong></span>
              </li>
            ))}
          </ul>
        </section>

        <section className="admin-stat-grid" aria-label="Workspace totals">
          <article className="admin-stat-card"><span className="admin-stat-icon"><Users aria-hidden="true" /></span><span className="admin-stat-label">Registered accounts</span><strong>{isLoading ? '—' : accounts.length}</strong><small>All app accounts</small></article>
          <article className="admin-stat-card"><span className="admin-stat-icon"><BriefcaseBusiness aria-hidden="true" /></span><span className="admin-stat-label">Portfolios</span><strong>{isLoading ? '—' : portfolios.length}</strong><small>Including unassigned legacy records</small></article>
          <article className="admin-stat-card"><span className="admin-stat-icon"><BadgeCheck aria-hidden="true" /></span><span className="admin-stat-label">Published</span><strong>{isLoading ? '—' : publishedCount}</strong><small>Publicly accessible with consent</small></article>
          <article className="admin-stat-card"><span className="admin-stat-icon"><Ban aria-hidden="true" /></span><span className="admin-stat-label">Suspended accounts</span><strong>{isLoading ? '—' : accounts.filter((account) => account.banned).length}</strong><small>Account access paused</small></article>
		</section>

			<AdminDataBackup onRestore={() => Promise.all([mutate(), mutateChats()])} />
          <AdminMembershipManagement />

		<section className="admin-workspace-card" aria-labelledby="admin-records-title">
          <div className="admin-toolbar">
            <div>
              <h2 id="admin-records-title">Workspace records</h2>
              <p>Accounts and portfolios are stored centrally and linked to their creator.</p>
            </div>
            <label className="admin-search"><Search aria-hidden="true" /><span className="sr-only">Search records</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tab === 'accounts' ? 'Search people or email' : tab === 'chats' ? 'Search chats or accounts' : tab === 'resumes' ? 'Search resumes or accounts' : 'Search portfolios or owners'} /></label>
          </div>

          <div className="admin-tabs" role="tablist" aria-label="Choose record type">
            <button type="button" role="tab" id="admin-portfolios-tab" aria-selected={tab === 'portfolios'} aria-controls="admin-records-panel" onClick={() => { setTab('portfolios'); setOwnerFilter('') }}>Portfolios <span>{portfolios.length}</span></button>
            <button type="button" role="tab" id="admin-accounts-tab" aria-selected={tab === 'accounts'} aria-controls="admin-records-panel" onClick={() => setTab('accounts')}>Registered accounts <span>{accounts.length}</span></button>
            <button type="button" role="tab" id="admin-chats-tab" aria-selected={tab === 'chats'} aria-controls="admin-records-panel" onClick={() => { setTab('chats'); setOwnerFilter('') }}>AI chats <span>{conversations.length}</span></button>
            <button type="button" role="tab" id="admin-resumes-tab" aria-selected={tab === 'resumes'} aria-controls="admin-records-panel" onClick={() => { setTab('resumes'); setOwnerFilter('') }}>Resume generators <span>{resumeRecords.length}</span></button>
          </div>

          {ownerFilter && tab === 'portfolios' && (
            <div className="admin-filter-note">Showing portfolios for {accounts.find((account) => account.id === ownerFilter)?.email ?? 'this account'} <button type="button" onClick={() => setOwnerFilter('')}>Show all</button></div>
          )}
          {(error || chatsError || resumesError || actionMessage) && <p className={`admin-status-message ${error || chatsError || resumesError ? 'is-error' : ''}`} role={error || chatsError || resumesError ? 'alert' : 'status'}>{error?.message ?? chatsError?.message ?? resumesError?.message ?? actionMessage}</p>}
          {isLoading ? <div className="admin-empty-state" role="status">Loading workspace records…</div> : error ? <div className="admin-empty-state">The account list could not be loaded.</div> : (
            <div className="admin-table-scroll" id="admin-records-panel" role="tabpanel" aria-labelledby={tab === 'accounts' ? 'admin-accounts-tab' : tab === 'chats' ? 'admin-chats-tab' : tab === 'resumes' ? 'admin-resumes-tab' : 'admin-portfolios-tab'}>
              {tab === 'chats' ? (
                isLoadingChats ? <div className="admin-empty-state" role="status">Loading AI chat history…</div> : chatsError ? <div className="admin-empty-state">The AI chat history could not be loaded.</div> : filteredChats.length ? (
                  <table className="admin-table admin-chats-table">
                    <thead><tr><th scope="col">Conversation</th><th scope="col">Account</th><th scope="col">Messages</th><th scope="col">Last activity</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>{filteredChats.map((conversation) => (
                      <tr key={conversation.id}>
                        <td><strong>{conversation.title}</strong><span>Started {formatDate(conversation.createdAt)}</span></td>
                        <td><strong>{conversation.ownerName || 'Registered account'}</strong><span>{conversation.ownerEmail || conversation.userId}</span></td>
                        <td>{conversation.messageCount}</td>
                        <td>{formatDate(conversation.updatedAt)}</td>
                        <td><button type="button" className="admin-quiet-button" onClick={() => setSelectedChat(conversation.id)} aria-label={`Review chat from ${conversation.ownerEmail || 'this account'}`}><FileText aria-hidden="true" /> Review</button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                ) : <div className="admin-empty-state">No AI conversations match this search.</div>
              ) : tab === 'resumes' ? (
                isLoadingResumes ? <div className="admin-empty-state" role="status">Loading resume generator records…</div> : resumesError ? <div className="admin-empty-state">Resume records could not be loaded.</div> : filteredResumes.length ? (
                  <table className="admin-table admin-resumes-table">
                    <thead><tr><th scope="col">Generated resume</th><th scope="col">Account</th><th scope="col">ATS match</th><th scope="col">Last updated</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>{filteredResumes.map((resume) => (
                      <tr key={resume.id}>
                        <td><strong>{resume.title}</strong><span>{resume.content.headline || resume.content.fullName || 'Resume draft'}</span></td>
                        <td><strong>{resume.ownerName || 'Registered account'}</strong><span>{resume.ownerEmail || resume.ownerUserId}</span></td>
                        <td>{resume.atsScore === null ? 'Not scored' : `${resume.atsScore}%`}</td>
                        <td>{formatDate(resume.updatedAt)}</td>
                        <td><div className="admin-row-actions">
                          <button type="button" className="admin-quiet-button" onClick={() => setSelectedResume(resume.id)} aria-label={`Review ${resume.title} for ${resume.ownerEmail || 'account'}`}><FileText aria-hidden="true" /> Review</button>
                          <button type="button" className="admin-delete-button" onClick={() => void deleteResume(resume)} disabled={pendingId === `resume:${resume.id}`}>Delete</button>
                        </div></td>
                      </tr>
                    ))}</tbody>
                  </table>
                ) : <div className="admin-empty-state">No resume generator records match this search.</div>
              ) : tab === 'portfolios' ? (
                filteredPortfolios.length ? (
                  <table className="admin-table">
                    <thead><tr><th scope="col">Portfolio</th><th scope="col">Template</th><th scope="col">Created by</th><th scope="col">Created</th><th scope="col">Visibility</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>{filteredPortfolios.map((portfolio) => (
                      <tr key={portfolio.id}>
                        <td><strong>{portfolio.name}</strong><span>{portfolio.title}</span></td>
                        <td>{portfolio.portfolioTemplate === 'gemini-editorial' ? 'Gemini Editorial' : portfolio.portfolioTemplate}</td>
                        <td>{portfolio.ownerEmail ? <><strong>{portfolio.ownerName || 'Registered account'}</strong><span>{portfolio.ownerEmail}</span></> : <span className="admin-unassigned">Legacy / unassigned</span>}</td>
                        <td>{formatDate(portfolio.createdAt)}</td>
                        <td><span className={`admin-status-pill ${portfolio.published ? 'is-published' : 'is-private'}`}><i />{portfolio.published ? 'Published' : 'Unpublished'}</span></td>
                        <td><div className="admin-row-actions">
                          <button type="button" className="admin-quiet-button" onClick={() => setSelectedPortfolio(portfolio.id)} aria-label={`Review ${portfolio.name}'s portfolio`}><FileText aria-hidden="true" /> Review</button>
                          <button type="button" className="admin-quiet-button" onClick={() => updatePublishState(portfolio, !portfolio.published)} disabled={pendingId === portfolio.id} aria-label={`${portfolio.published ? 'Unpublish' : 'Publish'} ${portfolio.name}'s portfolio`}>{portfolio.published ? <ArrowDownRight aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}{portfolio.published ? 'Unpublish' : 'Publish'}</button>
                          <button type="button" className="admin-delete-button" onClick={() => deletePortfolio(portfolio)} disabled={pendingId === portfolio.id}>Delete</button>
                        </div></td>
                      </tr>
                    ))}</tbody>
                  </table>
                ) : <div className="admin-empty-state">No portfolios match this search.</div>
              ) : (
                filteredAccounts.length ? (
                  <table className="admin-table admin-account-table">
                    <thead><tr><th scope="col">Account</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Portfolios</th><th scope="col">Registered</th><th scope="col"><span className="sr-only">Account actions</span></th></tr></thead>
                    <tbody>{filteredAccounts.map((account) => {
                      const count = portfolios.filter((portfolio) => portfolio.ownerUserId === account.id).length
                      const accountPendingId = `account:${account.id}`
                      const isCurrentAdmin = account.email.trim().toLowerCase() === adminEmail.trim().toLowerCase()
                      const isBanned = Boolean(account.banned)
                      return <tr key={account.id}>
                        <td><strong>{account.name || account.email.split('@')[0]}</strong><span>{account.email}</span>{account.phoneNumber && <span>{account.phoneNumber}</span>}</td>
                        <td><span className={`admin-role-pill ${account.role === 'admin' ? 'is-admin' : ''}`}>{account.role || 'user'}</span></td>
                        <td><span className={`admin-status-pill ${isBanned ? 'is-suspended' : 'is-active'}`}><i />{isBanned ? 'Suspended' : 'Active'}</span></td>
                        <td><button className="admin-count-link" type="button" onClick={() => showAccountPortfolios(account)}>View history · {count} {count === 1 ? 'portfolio' : 'portfolios'} <ExternalLink aria-hidden="true" /></button></td>
                        <td>{formatDate(account.createdAt)}</td>
                        <td><div className="admin-row-actions">
                          <button className="admin-quiet-button" type="button" onClick={() => updateAccountStatus(account, !isBanned)} disabled={pendingId === accountPendingId || (isCurrentAdmin && !isBanned)} aria-label={isCurrentAdmin && !isBanned ? 'Your administrator account is protected' : `${isBanned ? 'Restore' : 'Suspend'} ${account.email}`}>
                            {isBanned ? <CircleCheck aria-hidden="true" /> : <Ban aria-hidden="true" />}{isBanned ? 'Restore' : isCurrentAdmin ? 'Protected' : 'Suspend'}
                          </button>
                        </div></td>
                      </tr>
                    })}</tbody>
                  </table>
                ) : <div className="admin-empty-state">No accounts match this search.</div>
              )}
            </div>
          )}
        </section>

        {selectedChat && (
          <section className="admin-detail-panel admin-chat-detail" aria-labelledby="chat-detail-title">
            <div className="admin-detail-header"><div><p className="admin-kicker">ACCOUNT CHAT HISTORY</p><h2 id="chat-detail-title">{chatDetailData?.conversation.title ?? (isLoadingChatDetail ? 'Loading conversation…' : 'Conversation details')}</h2><p className="admin-chat-owner">{chatDetailData?.conversation.ownerEmail || 'Account unavailable'}</p></div><button type="button" className="admin-detail-close" onClick={() => setSelectedChat(null)} aria-label="Close conversation details"><X aria-hidden="true" /></button></div>
            {isLoadingChatDetail ? <p className="admin-detail-loading" role="status">Loading conversation messages…</p> : chatDetailData ? (
              <ol className="admin-chat-messages">{chatDetailData.messages.map((message) => (
                <li key={message.id} className={`admin-chat-message is-${message.role}`}>
                  <span className="admin-chat-role">{message.role === 'user' ? 'Account' : 'AI CHATBOT'} · {formatDate(message.createdAt)}</span>
                  {message.attachmentName && <span className="admin-chat-attachment">Attachment: {message.attachmentName}</span>}
                  <p>{message.content || '(empty message)'}</p>
                </li>
              ))}</ol>
            ) : <p className="admin-detail-loading">Conversation details are unavailable.</p>}
          </section>
        )}

        {selectedResume && (() => {
          const resume = resumeRecords.find((record) => record.id === selectedResume)
          if (!resume) return null
          return (
            <section className="admin-detail-panel admin-resume-detail" aria-labelledby="resume-detail-title">
              <div className="admin-detail-header"><div><p className="admin-kicker">RESUME GENERATOR REVIEW</p><h2 id="resume-detail-title">{resume.title}</h2><p className="admin-chat-owner">Created for {resume.ownerName || 'Registered account'} · {resume.ownerEmail || resume.ownerUserId}</p></div><div className="admin-resume-header-actions"><a className="admin-quiet-button" href={`/api/resumes/${resume.id}/export?format=pdf&template=modern`}>Download PDF</a><a className="admin-quiet-button" href={`/api/resumes/${resume.id}/export?format=docx&template=modern`}>Download DOCX</a><button type="button" className="admin-detail-close" onClick={() => setSelectedResume(null)} aria-label="Close resume details"><X aria-hidden="true" /></button></div></div>
              <div className="admin-detail-meta"><span>Updated {formatDate(resume.updatedAt)}</span><span>{resume.atsScore === null ? 'No ATS score' : `ATS match ${resume.atsScore}%`}</span></div>
              <article className="admin-resume-paper" aria-label={`Resume document: ${resume.title}`}>
                <header><h3>{resume.content.fullName || 'Name not provided'}</h3>{resume.content.headline && <p className="admin-resume-headline">{resume.content.headline}</p>}<p className="admin-resume-contact">{[resume.content.email, resume.content.phone, resume.content.location, resume.content.linkedin, resume.content.github, resume.content.portfolio].filter(Boolean).join(' · ')}</p></header>
                {resume.content.summary && <section><h4>Professional Summary</h4><p>{resume.content.summary}</p></section>}
                {resume.content.objective && <section><h4>Objective</h4><p>{resume.content.objective}</p></section>}
                {resume.content.experience.length > 0 && <section><h4>Experience</h4>{resume.content.experience.map((experience, index) => <div className="admin-resume-paper-entry" key={`${resume.id}-experience-${index}`}><strong>{experience.role || 'Role not specified'}{experience.company ? ` · ${experience.company}` : ''}</strong>{experience.dates && <small>{experience.dates}</small>}{experience.description && <p>{experience.description}</p>}{experience.achievements && <p>{experience.achievements}</p>}</div>)}</section>}
                {resume.content.education.length > 0 && <section><h4>Education</h4>{resume.content.education.map((education, index) => <div className="admin-resume-paper-entry" key={`${resume.id}-education-${index}`}><strong>{education.degree || 'Education'}{education.school ? ` · ${education.school}` : ''}</strong><p>{[education.specialization, education.graduationYear || education.dates, education.score].filter(Boolean).join(' · ')}</p></div>)}</section>}
                {resume.content.projects.length > 0 && <section><h4>Projects</h4>{resume.content.projects.map((project, index) => <div className="admin-resume-paper-entry" key={`${resume.id}-project-${index}`}><strong>{project.name}</strong><p>{[project.description, project.technologies, project.url].filter(Boolean).join(' · ')}</p></div>)}</section>}
                {[['Skills', resume.content.skills], ['Programming Languages', resume.content.programmingLanguages], ['Frameworks', resume.content.frameworks], ['Tools', resume.content.tools], ['Soft Skills', resume.content.softSkills], ['Languages', resume.content.languages], ['Awards', resume.content.awards], ['Achievements', resume.content.achievements], ['Internships', resume.content.internships], ['Volunteer Experience', resume.content.volunteerExperience]].map(([label, entries]) => Array.isArray(entries) && entries.length > 0 && <section key={String(label)}><h4>{label}</h4><p>{entries.join(' · ')}</p></section>)}
                {resume.content.certifications.length > 0 && <section><h4>Certifications</h4>{resume.content.certifications.map((certification, index) => <p key={`${resume.id}-certification-${index}`}>{[certification.name, certification.issuer].filter(Boolean).join(' · ')}</p>)}</section>}
              </article>
            </section>
          )
        })()}

        {selectedPortfolio && (
          <section className="admin-detail-panel" aria-labelledby="portfolio-detail-title">
            <div className="admin-detail-header"><div><p className="admin-kicker">ADMIN REVIEW</p><h2 id="portfolio-detail-title">{detail?.name ?? (isLoadingDetail ? 'Loading portfolio…' : 'Portfolio details')}</h2></div><button type="button" className="admin-detail-close" onClick={() => setSelectedPortfolio(null)} aria-label="Close portfolio details"><X aria-hidden="true" /></button></div>
            {isLoadingDetail ? <p className="admin-detail-loading" role="status">Loading portfolio details…</p> : detail ? <>
              <p className="admin-detail-title">{detail.title}{detail.location ? ` · ${detail.location}` : ''}</p>
              <p className="admin-detail-summary">{detail.summary}</p>
              <div className="admin-detail-meta"><span>{detail.experience.length} experience entries</span><span>{detail.skills.length} skills</span><span>{detail.education.length} education entries</span><span className="admin-theme-color"><i style={{ backgroundColor: detail.themeColor }} aria-hidden="true" /> Theme {detail.themeColor}</span><a href={`/${detail.slug}`} target="_blank" rel="noreferrer">Open public page <ExternalLink aria-hidden="true" /></a></div>
              <details className="admin-resume-source"><summary>View complete extracted resume text</summary><pre>{resumeSource || 'No extracted resume text is stored with this portfolio.'}</pre></details>
            </> : <p className="admin-detail-loading">Portfolio details are unavailable.</p>}
          </section>
        )}

        <footer className="admin-footer"><span>INFINITY CODERS AI</span><span>Live app data persists in connected storage. Use encrypted backups for portable copies.</span></footer>
      </div>
    </main>
  )
}
