'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Image from 'next/image'
import { getResumeFileExtension, supportedResumeExtensions } from '@/lib/resume-file-types'
import { createAppAuthClient } from '@/lib/auth/client'
import { ChatbotAgent, type ChatbotDashboardRequest } from '@/components/chatbot-agent'
import { DashboardSidebar, type DashboardOption } from '@/components/dashboard-sidebar'
import { DashboardOptionPanel } from '@/components/dashboard-option-panel'
import { MembershipDashboard } from '@/components/membership-dashboard'
import { AdministratorRoster } from '@/components/administrator-roster'
import { LegalPolicyLinks } from '@/components/legal-policy-page'
import type { MembershipResponse, PlanCode } from '@/lib/membership-types'
import type { PortfolioTemplateOption } from '@/lib/portfolio-template-types'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import useSWR from 'swr'

import {
  ArrowUp,
  BadgeCheck,
  Check,
  Download,
  CircleUserRound,
  FileText,
  Globe2,
  ImagePlus,
  Link2,
  LoaderCircle,
  LogOut,
  PanelLeft,
  Plus,
  X,
} from 'lucide-react'

function isPlanCode(value: string | null): value is PlanCode {
  return value === 'FREE' || value === 'GO' || value === 'PRO' || value === 'PREMIUM'
}

type PortfolioHistoryItem = {
  id: string
  slug: string
  name: string
  title: string
  location: string | null
  published: boolean
  createdAt: string
}

type PortfolioHistoryResponse = { portfolios: PortfolioHistoryItem[] }
type AccountProfileResponse = { profile: { name: string | null; email: string; role: string; createdAt: string; phoneNumber: string | null; gender: 'male' | 'female' | null; profileImageUrl: string | null; isAdmin: boolean } }

async function fetchAccountProfile(url: string): Promise<AccountProfileResponse> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || 'Account details could not be loaded.')
  return payload as AccountProfileResponse
}

async function fetchMembership(url: string): Promise<MembershipResponse> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || 'Membership details could not be loaded.')
  return payload as MembershipResponse
}

type Portfolio = {
  id: string
  slug: string
  publicUrl: string | null
  published: boolean
  name: string
  title: string
  themeColor: string
  location: string
  summary: string
  experience: Array<{ role: string; company: string; dates: string; description: string }>
  skills: string[]
  education: Array<{ degree: string; school: string; dates: string }>
  highlights: Array<{ title: string; evidence: string }>
}

const maxResumeBytes = 3 * 1024 * 1024
const maxPortraitBytes = 1 * 1024 * 1024
const supportedPortraitTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const resumeFileAccept = supportedResumeExtensions.map((extension) => `.${extension}`).join(',')

const prompts = [
  'Turn my experience into a portfolio',
  'Help me tell my career story',
  'Showcase my strongest projects',
]

const defaultPortfolioColor = '#b85e42'
const portfolioColorPattern = /^#[\da-fA-F]{6}$/
const portfolioColorPresets = [
  { name: 'Terracotta', color: '#b85e42' },
  { name: 'Ocean', color: '#2f6f78' },
  { name: 'Forest', color: '#4d7554' },
  { name: 'Indigo', color: '#5b62a8' },
  { name: 'Plum', color: '#8a5378' },
]

function PortfolioGenerationScreen({ elapsedSeconds }: { elapsedSeconds: number }) {
  const elapsedTime = `${String(Math.floor(elapsedSeconds / 60)).padStart(2, '0')}:${String(elapsedSeconds % 60).padStart(2, '0')}`

  return (
    <main className="agent-generation-screen" aria-busy="true">
      <header className="agent-generation-header">
        <Image src="/infinity-coders-logo.png" alt="" aria-hidden="true" width={36} height={36} />
        <span>INFINITY CODERS</span>
      </header>
      <div className="agent-generation-content">
        <section className="agent-generation-card" aria-labelledby="agent-generation-title">
          <div className="agent-generation-orbit" aria-hidden="true"><LoaderCircle size={34} /></div>
          <p className="agent-generation-eyebrow">YOUR NEXT OPPORTUNITY IS TAKING SHAPE</p>
          <h1 id="agent-generation-title">Creating your portfolio</h1>
          <p className="agent-generation-description">We&apos;re turning your experience into a polished, shareable page. This can take a little while.</p>
          <div className="agent-generation-progress" aria-hidden="true"><span /></div>
          <p className="agent-generation-status" role="status">Creating your portfolio and shareable URL…</p>
          <p className="agent-generation-elapsed">Time elapsed <span>{elapsedTime}</span></p>
        </section>
        <p className="agent-generation-note">Keep this tab open. We&apos;ll take you to your portfolio as soon as it&apos;s ready.</p>
      </div>
    </main>
  )
}

export function AgentWorkspace({ authBaseUrl }: { authBaseUrl?: string }) {
  const { data: candidate, isLoading: isCheckingSession, mutate: updateSession } = useSWR(
    authBaseUrl ? ['candidate-session', authBaseUrl] : null,
    async ([, baseUrl]) => {
      const auth = createAppAuthClient(baseUrl)
      const result = await auth.getSession()
      if (result.error) throw new Error(result.error.message)
      return result.data?.user ?? null
    },
    { revalidateOnFocus: true },
  )
  const { data: accountProfileData, error: accountProfileError, mutate: refreshAccountProfile } = useSWR<AccountProfileResponse>(
    candidate?.id ? '/api/account/profile' : null,
    fetchAccountProfile,
  )
  const { data: membershipData, error: membershipError, isLoading: isLoadingMembership, mutate: refreshMembership } = useSWR<MembershipResponse>(
    candidate?.id ? '/api/membership' : null,
    fetchMembership,
    { revalidateOnFocus: true, refreshInterval: 30_000 },
  )
  const { data: portfolioTemplateData, error: portfolioTemplateError, isLoading: isLoadingPortfolioTemplates } = useSWR<{ templates: PortfolioTemplateOption[] }>(
    candidate?.id ? '/api/portfolio-templates' : null,
    async (url: string) => {
      const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Portfolio templates could not be loaded.')
      return result as { templates: PortfolioTemplateOption[] }
    },
  )
  const {
    data: portfolioHistoryData,
    error: portfolioHistoryError,
    isLoading: isLoadingHistory,
    mutate: refreshPortfolioHistory,
  } = useSWR<PortfolioHistoryResponse>(candidate?.id ? '/api/portfolios' : null, async (url: string) => {
    const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
    const payload = await response.json()
    if (!response.ok) throw new Error(payload.error || 'Unable to load your portfolio history.')
    return payload as PortfolioHistoryResponse
  })
  const [resume, setResume] = useState<File | null>(null)
  const [portrait, setPortrait] = useState<File | null>(null)
  const [note, setNote] = useState('')
  const [themeColor, setThemeColor] = useState(defaultPortfolioColor)
  const [selectedTemplateCode, setSelectedTemplateCode] = useState<string | null>(null)
  const [isChoosingTheme, setIsChoosingTheme] = useState(false)
  const [loading, setLoading] = useState(false)
  const [generationSeconds, setGenerationSeconds] = useState(0)
  const [error, setError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null)
  const [visibilityUpdatingId, setVisibilityUpdatingId] = useState<string | null>(null)
  const [visibilityError, setVisibilityError] = useState('')
  const [downloadError, setDownloadError] = useState('')
  const [downloadingPortfolio, setDownloadingPortfolio] = useState(false)
  const [copied, setCopied] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [selectedDashboardOption, setSelectedDashboardOption] = useState<DashboardOption>('explore')
  const [activeAgent, setActiveAgent] = useState<'portfolio' | 'chatbot'>('portfolio')
  const [portraitPreview, setPortraitPreview] = useState('')
  const [dashboardPanel, setDashboardPanel] = useState<'scheduled' | 'library' | 'plugins' | 'resume-builder' | 'membership' | null>(null)
  const [membershipCheckoutNotice, setMembershipCheckoutNotice] = useState<'success' | null>(null)
  const [membershipLimitNotice, setMembershipLimitNotice] = useState<string | null>(null)
  const [selectedSignupPlan, setSelectedSignupPlan] = useState<PlanCode | null>(null)
  const [chatbotDashboardRequest, setChatbotDashboardRequest] = useState<ChatbotDashboardRequest>({ action: 'new-chat', token: 0 })
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [profileDialogOpen, setProfileDialogOpen] = useState(false)
  const [profileSaveError, setProfileSaveError] = useState('')
  const [profileSaveMessage, setProfileSaveMessage] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileImage, setProfileImage] = useState<File | null>(null)
  const [profileImagePreview, setProfileImagePreview] = useState('')
  const availablePortfolioTemplates = portfolioTemplateData?.templates ?? []
  const modernDefaultTemplate = !accountProfileData?.profile.isAdmin
    && (membershipData?.membership?.planCode === 'FREE' || membershipData?.membership?.planCode === 'GO')
    ? availablePortfolioTemplates.find((template) => template.code === 'gemini-modern')
    : undefined
  const selectedPortfolioTemplate = availablePortfolioTemplates.find((template) => template.code === selectedTemplateCode)
    ?? modernDefaultTemplate
    ?? availablePortfolioTemplates[0]
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const resumeRef = useRef<HTMLInputElement>(null)
  const portraitRef = useRef<HTMLInputElement>(null)
  const profileImageRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const url = new URL(window.location.href)
    const checkoutResult = url.searchParams.get('membership_checkout')
    const requestedPlan = url.searchParams.get('new_user_plan')
    const planCode = isPlanCode(requestedPlan) ? requestedPlan : null

    if (checkoutResult === 'success') setMembershipCheckoutNotice('success')
    if (planCode) setSelectedSignupPlan(planCode)
    if (checkoutResult === 'success' || planCode) {
      setDashboardPanel('membership')
      setSelectedDashboardOption('membership')
      url.searchParams.delete('membership_checkout')
      url.searchParams.delete('new_user_plan')
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    }
  }, [])

  useEffect(() => {
    if (candidate) setActiveAgent('portfolio')
  }, [candidate])

  useEffect(() => {
    if (!portrait) {
      setPortraitPreview('')
      return
    }
    const url = URL.createObjectURL(portrait)
    setPortraitPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [portrait])

  useEffect(() => {
    if (!profileImage) {
      setProfileImagePreview('')
      return
    }
    const url = URL.createObjectURL(profileImage)
    setProfileImagePreview(url)
    return () => URL.revokeObjectURL(url)
  }, [profileImage])

  useEffect(() => {
    if (!loading) {
      setGenerationSeconds(0)
      return
    }
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      setGenerationSeconds(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [loading])

  async function createPortfolio(event?: FormEvent) {
    event?.preventDefault()
    setError('')
    if (!candidate) return setError('Sign in or create an account before saving a portfolio.')
    if (isLoadingPortfolioTemplates) return setError('Your portfolio templates are still loading. Please try again in a moment.')
    if (portfolioTemplateError) return setError('Your available portfolio templates could not be loaded. Please refresh and try again.')
    if (!selectedPortfolioTemplate) return setError('There are no portfolio templates available for your membership plan.')
    if (!resume) return setError('Add a resume document so I can build from your real experience.')
    if (!portrait) return setError('Add a profile photo for your portfolio.')
    if (!supportedPortraitTypes.has(portrait.type) || portrait.size === 0 || portrait.size > maxPortraitBytes) {
      return setError('Choose a JPG, PNG, or WebP portrait that is 1 MB or smaller.')
    }
    const requestedPalette = /\b(color|colour|theme|palette|template style|red|blue|green|yellow|orange|purple|pink|black|white|teal|gold)\b/i.test(note)
    const requestedPreset = portfolioColorPresets.find((preset) => new RegExp(`\\b${preset.name}\\b`, 'i').test(note))
    const requestedHex = note.match(/#[\da-fA-F]{6}/)?.[0]
    if (!isChoosingTheme && requestedPalette && !requestedPreset && !requestedHex) {
      setIsChoosingTheme(true)
      setError('Choose a portfolio accent, then send again to generate your portfolio.')
      return
    }
    const finalThemeColor = requestedPreset?.color || requestedHex || themeColor
    if (!portfolioColorPattern.test(finalThemeColor)) return setError('Enter a valid 6-digit hex color, such as #b85e42.')
    setThemeColor(finalThemeColor)
    setIsChoosingTheme(false)
    setLoading(true)
    const form = new FormData()
    form.set('resume', resume)
    form.set('portrait', portrait)
    form.set('note', note)
    form.set('themeColor', finalThemeColor)
    form.set('portfolioTemplate', selectedPortfolioTemplate.code)
    try {
      const response = await fetch('/api/portfolios', { method: 'POST', credentials: 'same-origin', body: form })
      const result = await response.json().catch(() => null)
      if (response.status === 429) {
        setMembershipLimitNotice(result?.error || 'You have reached your plan’s monthly portfolio limit. Upgrade your account from Membership to continue.')
        setSelectedDashboardOption('membership')
        setDashboardPanel('membership')
        setActiveAgent('portfolio')
        return
      }
      if (!response.ok) throw new Error(result?.error || 'Portfolio generation failed. Please try again.')
      setMembershipLimitNotice(null)
      if (!result?.portfolio) throw new Error('The portfolio service returned an incomplete response. Please try again.')
      setPortfolio({ ...result.portfolio, publicUrl: result.portfolio.publicUrl ?? null })
      void refreshPortfolioHistory().catch(() => undefined)
    } catch (caught) {
      if (caught instanceof TypeError && /fetch|network|load failed/i.test(caught.message)) {
        setError('Could not reach the portfolio service. Check your connection and try again; your files are still attached.')
      } else {
        setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.')
      }
    } finally {
      setLoading(false)
      void refreshMembership().catch(() => undefined)
    }
  }

  async function copyLink() {
    if (!portfolio?.published || !portfolio.publicUrl) return
    await navigator.clipboard.writeText(portfolio.publicUrl)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  async function downloadPortfolioDocument() {
    if (!portfolio) return
    setDownloadError('')
    setDownloadingPortfolio(true)
    try {
      const response = await fetch(`/api/portfolios/${portfolio.id}/download`, { credentials: 'same-origin' })
      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error || 'The editable PowerPoint could not be downloaded.')
      }
      const file = await response.blob()
      const downloadUrl = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = `${portfolio.slug}-portfolio.pptx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
    } catch (caught) {
      setDownloadError(caught instanceof Error ? caught.message : 'The editable PowerPoint could not be downloaded.')
    } finally {
      setDownloadingPortfolio(false)
    }
  }

  async function updatePortfolioVisibility(id: string, published: boolean) {
    setVisibilityError('')
    setVisibilityUpdatingId(id)
    try {
      const response = await fetch(`/api/portfolios/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ published }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.error || 'Portfolio privacy could not be updated.')

      setPortfolio((current) => current?.id === id ? { ...current, published } : current)
      await refreshPortfolioHistory()
    } catch (caught) {
      setVisibilityError(caught instanceof Error ? caught.message : 'Portfolio privacy could not be updated.')
    } finally {
      setVisibilityUpdatingId(null)
    }
  }

  async function signOut() {
    if (!authBaseUrl) return
    setSigningOut(true)
    setSignOutError('')
    try {
      const auth = createAppAuthClient(authBaseUrl)
      const result = await auth.signOut()
      if (result.error) throw new Error(result.error.message)
      await updateSession(null, { revalidate: false })
    } catch (caught) {
      setSignOutError(caught instanceof Error ? caught.message : 'Unable to sign out. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  async function saveAccountSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProfileSaveError('')
    setProfileSaveMessage('')
    setProfileSaving(true)
    const formData = new FormData(event.currentTarget)
    try {
      const response = await fetch('/api/account/profile', {
        method: 'PUT',
        credentials: 'same-origin',
        body: formData,
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.error || 'Account settings could not be saved.')
      if (payload?.profile) {
        await refreshAccountProfile((current) => current ? {
          ...current,
          profile: { ...current.profile, ...payload.profile },
        } : current, { revalidate: false })
      }
      setProfileImage(null)
      if (profileImageRef.current) profileImageRef.current.value = ''
      setProfileSaveMessage('Your account settings have been saved.')
    } catch (caught) {
      setProfileSaveError(caught instanceof Error ? caught.message : 'Account settings could not be saved.')
    } finally {
      setProfileSaving(false)
    }
  }

  function reset() {
    setPortfolio(null)
    setResume(null)
    setPortrait(null)
    setNote('')
    setThemeColor(defaultPortfolioColor)
    setIsChoosingTheme(false)
    setError('')
    setVisibilityError('')
    setDownloadError('')
  }

  function selectDashboardOption(option: DashboardOption) {
    setSelectedDashboardOption(option)
    setMobileMenu(false)

    if (option === 'new-chat' || option === 'images') {
      setDashboardPanel(null)
      setActiveAgent('chatbot')
      setChatbotDashboardRequest((current) => ({ action: option, token: current.token + 1 }))
      return
    }

    if (option === 'membership') {
      setDashboardPanel('membership')
      return
    }

    if (option === 'scheduled' || option === 'library' || option === 'plugins' || option === 'resume-builder') {
      setDashboardPanel(option)
      setActiveAgent('portfolio')
      return
    }

    setDashboardPanel(null)
    setActiveAgent('portfolio')
    reset()
  }

  function openPinnedConversation(conversationId: string) {
    setSelectedDashboardOption('new-chat')
    setDashboardPanel(null)
    setMobileMenu(false)
    setActiveAgent('chatbot')
    setChatbotDashboardRequest((current) => ({ action: 'conversation', conversationId, token: current.token + 1 }))
  }

  const candidateRole = (candidate as { role?: string } | null | undefined)?.role
  const candidateName = candidateRole === 'admin'
    ? 'INFINITY CODERS'
    : candidate?.name?.trim() || candidate?.email?.split('@')[0] || 'Candidate'
  const candidateInitials = candidateName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  if (loading) return <PortfolioGenerationScreen elapsedSeconds={generationSeconds} />

  return (
    <main className="agent-shell">
      <DashboardSidebar
        isOpen={mobileMenu}
        isSignedIn={Boolean(candidate)}
        isAdmin={accountProfileData?.profile.isAdmin}
        selectedOption={selectedDashboardOption}
        userName={candidate ? candidateName : isCheckingSession ? 'Checking account…' : 'Candidate workspace'}
        userEmail={candidate?.email || 'Private until you publish'}
        profileImageUrl={accountProfileData?.profile.profileImageUrl}
        membership={membershipData?.membership}
        onClose={() => setMobileMenu(false)}
        onSelectOption={selectDashboardOption}
        onOpenPinnedConversation={openPinnedConversation}
      />

      <section className={`agent-main${activeAgent === 'chatbot' && !dashboardPanel ? ' agent-main-chatbot' : ''}`}>
        <header className="agent-topbar">
          <button
            className={`agent-icon-button agent-menu-button ${mobileMenu ? 'agent-menu-button-open' : ''}`}
            type="button"
            aria-label={mobileMenu ? 'Close sidebar' : 'Open sidebar'}
            aria-controls="candidate-sidebar"
            aria-expanded={mobileMenu}
            onClick={() => setMobileMenu((isOpen) => !isOpen)}
          ><PanelLeft size={19} /></button>
          <div className="agent-model-select">INFINITY CODERS</div>
          <div className="agent-topbar-right"><span className="agent-status-dot" /> <span>AI workspace</span></div>
          {candidate && accountProfileData?.profile.isAdmin === false && (
            <button className="agent-membership-shortcut" type="button" onClick={() => selectDashboardOption('membership')} aria-label={`Manage ${membershipData?.membership?.planCode ?? 'FREE'} membership`}>
              <BadgeCheck aria-hidden="true" /><span>{membershipData?.membership?.planCode ?? 'Membership'}</span>
            </button>
          )}
          {candidate ? (
            <>
              <div className="agent-account-identity" aria-label={`Signed in as ${candidateName}`}>
                <strong>{candidateName}</strong>
                {candidate.email && <span>{candidate.email}</span>}
              </div>
              <div className="agent-profile-menu-wrap">
                <button
                  className="agent-profile-menu-button"
                  type="button"
                  aria-label="Open profile options"
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setProfileMenuOpen((isOpen) => !isOpen)}
                >{accountProfileData?.profile.profileImageUrl
                  ? <img src={accountProfileData.profile.profileImageUrl} alt="" />
                  : <CircleUserRound size={17} aria-hidden="true" />}</button>
                {profileMenuOpen && (
                  <div className="agent-profile-menu" role="menu" aria-label="Profile options">
                    <strong>{candidateName}</strong>
                    <span>{candidate.email}</span>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setProfileMenuOpen(false); setProfileImage(null); setProfileSaveError(''); setProfileSaveMessage(''); setProfileDialogOpen(true) }}
                    >Profile settings</button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setProfileMenuOpen(false); setMobileMenu(true) }}
                    >Dashboard</button>
                  </div>
                )}
              </div>
            </>
          ) : !isCheckingSession ? (
            <a className="agent-sign-in-link" href="/login">Sign in</a>
          ) : null}
          {candidateRole === 'admin' && <a className="agent-admin-link" href="/admin">Admin console</a>}
          {candidate && (
            <button className="agent-sign-out-button" type="button" onClick={signOut} disabled={signingOut}>
              <LogOut size={14} aria-hidden="true" />
              <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
            </button>
          )}
          {signOutError && <span className="agent-sign-out-error" role="alert">{signOutError}</span>}
        </header>

        {dashboardPanel === 'membership' ? (
          accountProfileData?.profile.isAdmin === false ? (
            <MembershipDashboard
              data={membershipData}
              isLoading={isLoadingMembership}
              error={membershipError?.message}
              checkoutNotice={membershipCheckoutNotice}
              upgradeNotice={membershipLimitNotice}
              selectedSignupPlanCode={selectedSignupPlan}
              onMembershipRefresh={refreshMembership}
            />
          ) : null
        ) : dashboardPanel ? (
          <DashboardOptionPanel
            option={dashboardPanel}
            userId={candidate?.id}
            isAdmin={accountProfileData?.profile.isAdmin ?? false}
            portfolios={portfolioHistoryData?.portfolios ?? []}
            isLoadingHistory={isLoadingHistory}
            historyError={Boolean(portfolioHistoryError)}
            visibilityError={visibilityError}
            visibilityUpdatingId={visibilityUpdatingId}
            onToggleVisibility={(id, published) => void updatePortfolioVisibility(id, published)}
          />
        ) : activeAgent === 'chatbot' ? (
          <ChatbotAgent
            isSignedIn={Boolean(candidate)}
            userGender={accountProfileData?.profile.gender}
            isAdmin={accountProfileData?.profile.isAdmin}
            membership={membershipData?.membership}
            onManageMembership={() => selectDashboardOption('membership')}
            onMembershipRefresh={() => void refreshMembership().catch(() => undefined)}
            dashboardRequest={chatbotDashboardRequest}
          />
        ) : portfolio ? (
          <div className="agent-success-wrap">
            <div className="agent-success-icon"><Check size={21} /></div>
            <p className="agent-eyebrow">{portfolio.published && portfolio.publicUrl ? 'PORTFOLIO PUBLISHED' : portfolio.published ? 'PORTFOLIO SAVED' : 'SAVED PRIVATELY'}</p>
            <h1>{portfolio.published && portfolio.publicUrl ? 'Your story, ready to share.' : portfolio.published ? 'Your portfolio is saved.' : 'Your portfolio is private.'}</h1>
            <p className="agent-success-copy">Your portfolio and extracted resume text are saved to your account. {portfolio.published && portfolio.publicUrl ? 'Anyone with the link can view your portfolio; you can make it private anytime.' : portfolio.published ? 'No public deployment URL is available in this session. Open the deployed app on its public domain to share this portfolio.' : 'Your portfolio is currently private and only you can view it.'}</p>
            {portfolio.published && portfolio.publicUrl && <div className="agent-link-card">
              <div className="agent-link-icon"><Globe2 size={18} /></div>
              <div className="agent-link-copy"><span>YOUR PUBLIC PORTFOLIO</span><a href={portfolio.publicUrl} target="_blank" rel="noreferrer">{portfolio.publicUrl}</a></div>
              <button className="agent-copy-button" type="button" onClick={copyLink}>{copied ? <Check size={16} /> : <Link2 size={16} />}{copied ? 'Copied' : 'Copy link'}</button>
            </div>}
            {portfolio.published && !portfolio.publicUrl && <div className="agent-link-card" role="status">
              <div className="agent-link-icon"><Globe2 size={18} /></div>
              <div className="agent-link-copy"><span>PUBLIC LINK UNAVAILABLE</span><p>Localhost links only work on this device. Deploy the app and open it on its HTTPS public URL to get a shareable portfolio link.</p></div>
            </div>}
            <div className="agent-preview-card">
              {portraitPreview && <img src={portraitPreview} alt="Your portrait" className="agent-preview-photo" />}
              <div className="agent-preview-content"><span className="agent-preview-label">PORTFOLIO PREVIEW</span><h2>{portfolio.name}</h2><p>{portfolio.title}{portfolio.location ? ` · ${portfolio.location}` : ''}</p><div className="agent-skill-row">{portfolio.skills.slice(0, 4).map((skill) => <span key={skill}>{skill}</span>)}</div></div>
            </div>
            <div className="agent-published-note"><Globe2 size={15} /> Contact details appear on the public portfolio only when listed in your resume. The original resume file is not retained, and its extracted source text stays private.</div>
            {visibilityError && <p className="agent-error" role="alert">{visibilityError}</p>}
            {downloadError && <p className="agent-error" role="alert">{downloadError}</p>}
            <div className="agent-visibility-actions">
              <button className="agent-visibility-action" type="button" onClick={() => void downloadPortfolioDocument()} disabled={downloadingPortfolio}>
                <Download size={15} /> {downloadingPortfolio ? 'Preparing PowerPoint…' : 'Download editable PowerPoint'}
              </button>
              <button className="agent-visibility-action" type="button" onClick={() => void updatePortfolioVisibility(portfolio.id, !portfolio.published)} disabled={visibilityUpdatingId === portfolio.id}>
                {visibilityUpdatingId === portfolio.id ? 'Saving…' : portfolio.published ? 'Make portfolio private' : 'Publish to anyone with the link'}
              </button>
              <button className="agent-start-over" type="button" onClick={reset}>Create another portfolio</button>
            </div>
          </div>
        ) : (
          <div className="agent-content">
            <div className="agent-greeting">
              <Image className="agent-greeting-mark" src="/infinity-coders-logo.png" alt="" aria-hidden="true" width={86} height={86} />
              <p className="agent-eyebrow">YOUR CAREER, CLEARLY TOLD</p>
              <h1>Let&apos;s build your<br /><span>next opportunity.</span></h1>
              <p className="agent-intro">I&apos;m your portfolio partner. Upload your resume and a photo, add any direction you like, and I&apos;ll turn your experience into a polished, shareable portfolio.</p>
            </div>

            {candidate && <AdministratorRoster />}
            {candidate && accountProfileData?.profile.isAdmin === false && membershipData?.membership && (
              <div className="agent-membership-usage">
                <BadgeCheck aria-hidden="true" />
                <span><strong>{membershipData.membership.planCode}</strong> · {membershipData.membership.usage.portfolioGenerations} of {membershipData.membership.plan.monthlyPortfolioLimit} portfolio builds used this month</span>
                <button type="button" onClick={() => selectDashboardOption('membership')}>Manage</button>
              </div>
            )}

            {!candidate && !isCheckingSession && <div className="agent-auth-required"><span>Create your account first</span><p>Sign in or register to save your portfolio in your account. The administrator can then manage it from the central dashboard.</p><a href="/login">Sign in or create an account</a></div>}
            <div className="agent-prompt-chips" aria-label="Suggested portfolio directions">{prompts.map((prompt) => <button key={prompt} type="button" onClick={() => { setNote(prompt); inputRef.current?.focus() }}>{prompt}<ArrowUp size={13} className="agent-prompt-arrow" /></button>)}</div>

            <form className="agent-composer" onSubmit={createPortfolio}>
              {candidate && (accountProfileData?.profile.isAdmin || membershipData?.membership?.plan.allowPortfolioBuilder) && <fieldset className="agent-template-picker" disabled={loading || isLoadingPortfolioTemplates || !availablePortfolioTemplates.length}>
                <legend>Choose a portfolio template</legend>
                {isLoadingPortfolioTemplates ? <p role="status">Loading templates…</p>
                  : portfolioTemplateError ? <p role="alert">Portfolio templates could not be loaded.</p>
                    : availablePortfolioTemplates.length ? <div className="agent-template-options">
                      {availablePortfolioTemplates.map((template) => <label key={template.code} className={`agent-template-option ${selectedPortfolioTemplate?.code === template.code ? 'is-selected' : ''}`}>
                        <input type="radio" name="portfolio-template-choice" value={template.code} checked={selectedPortfolioTemplate?.code === template.code} onChange={() => setSelectedTemplateCode(template.code)} />
                        <span className={`agent-template-preview is-${template.layout}`} aria-hidden="true"><i /><i /><i /></span>
                        <span className="agent-template-option-copy"><strong>{template.name}</strong><span>{template.description}</span></span>
                      </label>)}
                    </div>
                    : <p>No portfolio templates are available.</p>}
              </fieldset>}
              <textarea ref={inputRef} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What would you like your portfolio to highlight? (optional)" aria-label="Portfolio instructions" rows={2} disabled={loading || !candidate} />
              {isChoosingTheme && <div className="agent-theme-picker">
                <div className="agent-theme-picker-copy">
                  <strong>Choose your portfolio color</strong>
                  <span>Select an accent, then send again. Skip this by removing the color request to use the default theme.</span>
                </div>
                <div className="agent-theme-picker-controls">
                  <ToggleGroup
                    className="agent-theme-options"
                    value={portfolioColorPresets.some((preset) => preset.color === themeColor.toLowerCase()) ? [themeColor.toLowerCase()] : []}
                    onValueChange={(value) => {
                      const selectedColor = value[0]
                      if (selectedColor) {
                        setThemeColor(selectedColor)
                        setError('')
                      }
                    }}
                    aria-label="Choose a portfolio color"
                    disabled={!candidate || loading}
                  >
                    {portfolioColorPresets.map((preset) => (
                      <ToggleGroupItem
                        key={preset.color}
                        className="agent-theme-swatch"
                        value={preset.color}
                        aria-label={`${preset.name} ${preset.color}`}
                        title={`${preset.name} · ${preset.color}`}
                      ><span style={{ backgroundColor: preset.color }} /></ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  <label className="agent-theme-custom">
                    <input
                      type="color"
                      aria-label="Choose a custom portfolio color"
                      value={portfolioColorPattern.test(themeColor) ? themeColor : defaultPortfolioColor}
                      onChange={(event) => { setThemeColor(event.target.value); setError('') }}
                      disabled={!candidate || loading}
                    />
                    <span>Custom</span>
                  </label>
                  <label className="agent-theme-hex">
                    <span>HEX</span>
                    <input
                      type="text"
                      aria-label="Custom hex color"
                      value={themeColor}
                      onChange={(event) => { setThemeColor(event.target.value); setError('') }}
                      placeholder="#b85e42"
                      maxLength={7}
                      pattern="^#[0-9a-fA-F]{6}$"
                      title="Enter a 6-digit hex color, such as #b85e42."
                      required
                      disabled={!candidate || loading}
                    />
                  </label>
                </div>
              </div>}
              {(resume || portrait) && <div className="agent-attachments">{resume && <div className="agent-file-pill"><FileText size={15} /><span>{resume.name}</span><button type="button" aria-label="Remove resume" onClick={() => { setResume(null); if (resumeRef.current) resumeRef.current.value = '' }}><X size={14} /></button></div>}{portrait && <div className="agent-file-pill"><ImagePlus size={15} /><span>{portrait.name}</span><button type="button" aria-label="Remove portrait" onClick={() => { setPortrait(null); if (portraitRef.current) portraitRef.current.value = '' }}><X size={14} /></button></div>}</div>}
              <div className="agent-composer-toolbar">
                <div className="agent-upload-actions">
                  <button className="agent-attach-button" type="button" onClick={() => resumeRef.current?.click()} disabled={!candidate}><Plus size={16} /> Add resume</button>
                  <button className="agent-attach-button" type="button" onClick={() => portraitRef.current?.click()} disabled={!candidate} title="JPG, PNG, or WebP up to 1 MB"><ImagePlus size={15} /> Add photo</button>
                </div>
                <button className="agent-send-button" type="submit" disabled={loading || !candidate}>{loading ? <LoaderCircle size={17} className="agent-spin" /> : <ArrowUp size={17} />}<span className="sr-only">Generate portfolio</span></button>
              </div>
              <input ref={resumeRef} className="agent-hidden-input" type="file" accept={resumeFileAccept} onChange={(event) => {
                const file = event.target.files?.[0]
                if (!file) return
                if (!getResumeFileExtension(file.name)) {
                  setResume(null)
                  setError('Choose a supported document format, such as PDF, DOCX, ODT, RTF, or TXT.')
                  event.currentTarget.value = ''
                  return
                }
                if (file.size === 0 || file.size > maxResumeBytes) {
                  setResume(null)
                  setError('Choose a non-empty resume document under 3 MB.')
                  event.currentTarget.value = ''
                  return
                }
                setError('')
                setResume(file)
              }} aria-label="Upload a resume document" disabled={!candidate} />
                          <input ref={portraitRef} className="agent-hidden-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
                const file = event.target.files?.[0]
                if (!file) return
                if (!supportedPortraitTypes.has(file.type) || file.size === 0 || file.size > maxPortraitBytes) {
                  setPortrait(null)
                  setError('Choose a JPG, PNG, or WebP portrait that is 1 MB or smaller.')
                  event.currentTarget.value = ''
                  return
                }
                setError('')
                setPortrait(file)
              }} aria-label="Upload a portrait image (JPG, PNG, or WebP, up to 1 MB)" disabled={!candidate} />
            </form>
            {error && <p className="agent-error" role="alert">{error}</p>}
            <div className="agent-privacy"><span><FileText size={14} /> Your original resume file is not retained</span><span><ImagePlus size={14} /> Resume up to 3 MB · portrait up to 1 MB</span><span><Globe2 size={14} /> New portfolios are public; make them private anytime</span></div>
            {loading && <div className="agent-processing"><LoaderCircle size={16} className="agent-spin" /> Creating your portfolio and shareable URL…</div>}
            <div className="agent-disclaimer">INFINITY CODERS AI creates candidate-owned portfolios. It doesn&apos;t rank candidates or make hiring decisions.</div>
            <LegalPolicyLinks className="agent-legal-links" />
          </div>
        )}
      </section>
      {profileDialogOpen && (
        <div className="agent-profile-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfileDialogOpen(false) }}>
          <section
            className="agent-profile-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="agent-profile-dialog-title"
            onKeyDown={(event) => { if (event.key === 'Escape') setProfileDialogOpen(false) }}
          >
            <div className="agent-profile-dialog-heading">
              <div>
                <p className="agent-eyebrow">ACCOUNT SETTINGS</p>
                <h2 id="agent-profile-dialog-title">Your profile</h2>
              </div>
              <button className="agent-profile-dialog-close" type="button" aria-label="Close profile settings" autoFocus onClick={() => setProfileDialogOpen(false)}><X size={18} /></button>
            </div>
            {accountProfileError ? <p className="agent-profile-dialog-error" role="alert">Account details could not be loaded. Please close and try again.</p>
              : !accountProfileData ? <p className="agent-profile-dialog-loading" role="status">Loading your account details…</p>
                : <>
                  <dl className="agent-profile-details">
                    <div><dt>Name</dt><dd>{accountProfileData.profile.name || candidateName}</dd></div>
                    <div><dt>Email</dt><dd>{accountProfileData.profile.email}</dd></div>
                    <div><dt>Account type</dt><dd>{accountProfileData.profile.role}</dd></div>
                    <div><dt>Member since</dt><dd>{new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(accountProfileData.profile.createdAt))}</dd></div>
                  </dl>
                  <form className="agent-profile-settings-form" onSubmit={saveAccountSettings}>
                    <h3>Personal settings</h3>
                    <div className="agent-profile-image-field">
                      <div className="agent-profile-image-preview">
                        {profileImagePreview || accountProfileData.profile.profileImageUrl
                          ? <img src={profileImagePreview || accountProfileData.profile.profileImageUrl || ''} alt="Profile image preview" />
                          : <CircleUserRound size={24} aria-hidden="true" />}
                      </div>
                      <div className="agent-profile-image-copy">
                        <strong>Profile image</strong>
                        <span>JPG, PNG, or WebP · up to 5 MB</span>
                      </div>
                      <button className="agent-profile-image-button" type="button" onClick={() => profileImageRef.current?.click()} disabled={profileSaving}>
                        {profileImagePreview || accountProfileData.profile.profileImageUrl ? 'Change image' : 'Choose image'}
                      </button>
                      <input
                        ref={profileImageRef}
                        className="agent-hidden-input"
                        type="file"
                        name="profileImage"
                        accept="image/jpeg,image/png,image/webp"
                        aria-label="Upload a profile image"
                        onChange={(event) => {
                          const file = event.target.files?.[0]
                          if (!file) return
                          if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) {
                            setProfileImage(null)
                            setProfileSaveError('Choose a JPG, PNG, or WebP image smaller than 5 MB.')
                            event.currentTarget.value = ''
                            return
                          }
                          setProfileSaveError('')
                          setProfileImage(file)
                        }}
                        disabled={profileSaving}
                      />
                    </div>
                    {accountProfileData.profile.isAdmin ? (
                      <input type="hidden" name="gender" value={accountProfileData.profile.gender ?? ''} />
                    ) : (
                      <>
                        <label htmlFor="profile-phone-number">Phone number</label>
                        <input id="profile-phone-number" name="phoneNumber" type="tel" autoComplete="tel" defaultValue={accountProfileData.profile.phoneNumber ?? ''} minLength={7} maxLength={30} required />
                        <label htmlFor="profile-gender">Gender</label>
                        <select id="profile-gender" name="gender" defaultValue={accountProfileData.profile.gender ?? ''}>
                          <option value="">Not specified</option>
                          <option value="female">Female</option>
                          <option value="male">Male</option>
                        </select>
                      </>
                    )}
                    {profileSaveError && <p className="agent-profile-dialog-error" role="alert">{profileSaveError}</p>}
                    {profileSaveMessage && <p className="agent-profile-dialog-success" role="status">{profileSaveMessage}</p>}
                    <button className="agent-profile-save-button" type="submit" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save settings'}</button>
                  </form>
                </>}
          </section>
        </div>
      )}
    </main>
  )
}
