'use client'

import { BadgeCheck, Check, CreditCard, FileImage, FileText, Sparkles, Zap } from 'lucide-react'
import { MemberBillingControls } from '@/components/member-billing-controls'
import { MembershipPlanCard } from '@/components/membership-plan-card'
import type { MembershipMetric, MembershipPlanView, MembershipResponse, MembershipSummary, MembershipUsageView } from '@/lib/membership-types'

type UsageCardProps = {
  label: string
  used: number
  limit: number
  metric: MembershipMetric
}

function formatDate(value: string | null) {
  if (!value) return 'No end date'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Not set' : new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(date)
}

function getUsageValue(usage: MembershipUsageView, metric: MembershipMetric) {
  if (metric === 'chat_messages') return usage.chatMessages
  if (metric === 'portfolio_generations') return usage.portfolioGenerations
  if (metric === 'document_generations') return usage.documentGenerations
  if (metric === 'image_generations') return usage.imageGenerations
  return usage.resumeGenerations
}

function UsageCard({ label, used, limit }: UsageCardProps) {
  const included = limit > 0
  const progress = included ? Math.min(100, (used / limit) * 100) : 0

  return (
    <article className="membership-usage-card">
      <div className="membership-usage-heading"><span>{label}</span><strong>{included ? `${used} / ${limit}` : 'Not included'}</strong></div>
      {included ? <progress value={progress} max={100} aria-label={`${label}: ${used} of ${limit} used`} /> : <div className="membership-usage-empty" aria-hidden="true" />}
      <small>{included ? `${Math.max(0, limit - used)} remaining this month` : 'Available on an upgraded plan'}</small>
    </article>
  )
}

function PlanFeatures({ plan }: { plan: MembershipPlanView }) {
  const features = [
    { included: plan.allowChatAccess && plan.monthlyChatLimit > 0, label: plan.allowChatAccess && plan.monthlyChatLimit > 0 ? `${plan.monthlyChatLimit.toLocaleString()} AI chat messages per month` : 'AI chat access not included', icon: Sparkles },
    { included: plan.allowPortfolioBuilder && plan.monthlyPortfolioLimit > 0, label: plan.allowPortfolioBuilder && plan.monthlyPortfolioLimit > 0 ? `${plan.monthlyPortfolioLimit.toLocaleString()} portfolio generations per month` : 'Portfolio generation not included', icon: BadgeCheck },
    { included: plan.allowDocumentAnalysis && plan.monthlyDocumentLimit > 0, label: plan.allowDocumentAnalysis && plan.monthlyDocumentLimit > 0 ? `Document analysis · ${plan.monthlyDocumentLimit.toLocaleString()} monthly` : 'Document analysis not included', icon: FileText },
    { included: plan.allowFileUploads, label: plan.allowFileUploads ? 'Chat file uploads' : 'Chat file uploads not included', icon: FileText },
    { included: plan.allowImageGeneration && plan.monthlyImageLimit > 0, label: plan.allowImageGeneration && plan.monthlyImageLimit > 0 ? `${plan.monthlyImageLimit.toLocaleString()} AI images per month` : 'AI image generation not included', icon: FileImage },
    { included: plan.monthlyResumeLimit > 0, label: plan.monthlyResumeLimit > 0 ? `${plan.monthlyResumeLimit.toLocaleString()} resume builds per month` : 'Resume builder not included', icon: FileText },
    { included: plan.allowAdvancedModels, label: plan.allowAdvancedModels ? 'Advanced AI model access' : 'Standard AI model access', icon: Zap },
    { included: plan.allowAgentTools, label: plan.allowAgentTools ? 'Connected agent tools' : 'Agent actions require approval-enabled plans', icon: Check },
  ]

  return (
    <ul className="membership-plan-features">
      {features.map(({ included, label, icon: Icon }) => (
        <li key={label} className={included ? '' : 'is-limited'}>
          <Icon aria-hidden="true" />
          <span>{label}</span>
          {included && <Check className="membership-feature-check" aria-label="Included" />}
        </li>
      ))}
    </ul>
  )
}

function CurrentMembership({ membership, onRefresh }: { membership: MembershipSummary; onRefresh?: () => Promise<unknown> | void }) {
  const isAssignedPlanActive = membership.status === 'active'
  const displayedPlan = isAssignedPlanActive ? membership.plan : membership.assignedPlanCode

  return (
    <section className="membership-current-card" aria-labelledby="membership-current-title">
      <div className="membership-current-top">
        <span className="membership-current-icon"><BadgeCheck aria-hidden="true" /></span>
        <div className="membership-current-copy">
          <p className="membership-section-kicker">YOUR MEMBERSHIP</p>
          <h2 id="membership-current-title">{typeof displayedPlan === 'string' ? displayedPlan : displayedPlan.displayName}</h2>
          <p>{membership.cancelAtPeriodEnd
            ? `Your access continues through ${formatDate(membership.endsAt)}.`
            : isAssignedPlanActive
              ? membership.plan.description
              : `Your ${membership.assignedPlanCode} assignment is ${membership.status}. FREE access remains available.`}</p>
        </div>
        <span className={`membership-status-pill ${isAssignedPlanActive ? 'is-active' : 'is-inactive'}`}>
          <i aria-hidden="true" />{membership.cancelAtPeriodEnd ? 'Cancellation scheduled' : membership.status}
        </span>
      </div>

      <div className="membership-current-details">
        <div><span>Access today</span><strong>{membership.plan.displayName}</strong></div>
        <div><span>Started</span><strong>{formatDate(membership.startsAt)}</strong></div>
        <div><span>{membership.cancelAtPeriodEnd ? 'Access through' : membership.status === 'active' ? 'Renewal / expiry' : 'Expired / canceled'}</span><strong>{formatDate(membership.endsAt)}</strong></div>
        <div><span>Billing</span><strong>{membership.billingProvider === 'razorpay' ? `${membership.billingInterval} subscription` : 'Manual assignment'}</strong></div>
      </div>
      <a className="membership-manage-link" href="#membership-plans">Compare plans <span aria-hidden="true">↓</span></a>
      <MemberBillingControls membership={membership} onRefresh={onRefresh} />
    </section>
  )
}

export function MembershipDashboard({
  data,
  isLoading,
  error,
  checkoutNotice,
  upgradeNotice,
  onMembershipRefresh,
  selectedSignupPlanCode,
}: {
  data?: MembershipResponse
  isLoading: boolean
  error?: string
  checkoutNotice?: 'success' | null
  upgradeNotice?: string | null
  onMembershipRefresh?: () => Promise<unknown> | void
  selectedSignupPlanCode?: MembershipPlanView['code'] | null
}) {
  if (data?.isAdmin) return null

  const membership = data?.membership
  const plans = data?.plans ?? []
  const selectedSignupPlan = plans.find((plan) => plan.code === selectedSignupPlanCode)
  const usage = membership?.usage

  return (
    <section className="membership-dashboard" aria-labelledby="membership-dashboard-title">
      <header className="membership-dashboard-heading">
        <div>
          <p className="membership-section-kicker">INFINITY CODERS AI · ACCOUNT</p>
          <h1 id="membership-dashboard-title">Membership</h1>
          <p>One plan for AI CHATBOT and Portfolio Builder. Choose monthly, every 3 months, or yearly recurring billing through Razorpay, with cancellation controls in your account.</p>
        </div>
        <span className="membership-manual-note"><CreditCard aria-hidden="true" /> Secure Razorpay checkout</span>
      </header>

      {checkoutNotice === 'success' && <p className="membership-state membership-checkout-notice" role="status">
        Payment authorized. Razorpay is confirming your membership; this page will update automatically.
      </p>}
      {upgradeNotice && <p className="membership-state membership-checkout-notice" role="alert">{upgradeNotice}</p>}
      {selectedSignupPlan && <p className="membership-state membership-checkout-notice" role="status">{selectedSignupPlan.code === 'FREE' ? 'FREE is selected for your new account.' : `${selectedSignupPlan.displayName} is selected. Your account starts with FREE access until you complete secure checkout.`}</p>}

      {isLoading ? <p className="membership-state" role="status">Loading your membership…</p>
        : error ? <p className="membership-state is-error" role="alert">{error}</p>
          : membership ? <>
            <CurrentMembership membership={membership} onRefresh={onMembershipRefresh} />

            <section className="membership-usage-section" aria-labelledby="membership-usage-title">
              <div className="membership-subheading"><div><p className="membership-section-kicker">THIS MONTH</p><h2 id="membership-usage-title">Usage and limits</h2></div><span>Resets on the first of each month</span></div>
              <div className="membership-usage-grid">
                <UsageCard label="AI chat" metric="chat_messages" used={getUsageValue(usage!, 'chat_messages')} limit={membership.plan.monthlyChatLimit} />
                <UsageCard label="Portfolio builder" metric="portfolio_generations" used={getUsageValue(usage!, 'portfolio_generations')} limit={membership.plan.monthlyPortfolioLimit} />
                <UsageCard label="Document analysis" metric="document_generations" used={getUsageValue(usage!, 'document_generations')} limit={membership.plan.monthlyDocumentLimit} />
                <UsageCard label="AI images" metric="image_generations" used={getUsageValue(usage!, 'image_generations')} limit={membership.plan.monthlyImageLimit} />
                <UsageCard label="Resume builder" metric="resume_generations" used={getUsageValue(usage!, 'resume_generations')} limit={membership.plan.monthlyResumeLimit} />
              </div>
            </section>

            <section id="membership-plans" className="membership-plans-section" aria-labelledby="membership-plans-title">
              <div className="membership-subheading"><div><p className="membership-section-kicker">CHOOSE YOUR ACCESS</p><h2 id="membership-plans-title">Compare plans</h2></div><span>Monthly, every 3 months, or yearly billing</span></div>
              <div className="membership-plan-grid">
                {plans.map((plan) => {
                  const isCurrent = plan.code === membership.planCode && membership.status === 'active'
                  return (
                    <MembershipPlanCard
                      key={plan.code}
                      plan={plan}
                      isCurrent={isCurrent}
                      isSelected={plan.code === selectedSignupPlanCode}
                      hasActiveRazorpaySubscription={membership.billingProvider === 'razorpay' && (membership.status === 'active' || membership.cancelAtPeriodEnd)}
                    >
                      <PlanFeatures plan={plan} />
                    </MembershipPlanCard>
                  )
                })}
              </div>
              {!plans.length && <p className="membership-state">There are no plans available right now. Contact an administrator for help.</p>}
            </section>
          </> : <p className="membership-state" role="status">Your membership details are not available yet.</p>}
    </section>
  )
}
