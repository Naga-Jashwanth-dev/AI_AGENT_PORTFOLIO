export type PlanCode = 'FREE' | 'GO' | 'PRO' | 'PREMIUM'
export type MembershipStatus = 'active' | 'expired' | 'canceled'
export type PaidBillingInterval = 'monthly' | 'quarterly' | 'yearly'
export type BillingInterval = 'manual' | PaidBillingInterval
export type MembershipMetric = 'chat_messages' | 'portfolio_generations' | 'document_generations' | 'image_generations' | 'resume_generations'

export type MembershipPlanView = {
  code: PlanCode
  displayName: string
  description: string
  monthlyPrice: number | null
  yearlyPrice: number | null
  currency: string
  monthlyChatLimit: number
  monthlyPortfolioLimit: number
  monthlyDocumentLimit: number
  monthlyImageLimit: number
  monthlyResumeLimit: number
  allowChatAccess: boolean
  allowPortfolioBuilder: boolean
  allowDocumentAnalysis: boolean
  allowImageGeneration: boolean
  allowFileUploads: boolean
  allowAdvancedModels: boolean
  allowAgentTools: boolean
  isActive: boolean
}

export type MembershipUsageView = {
  chatMessages: number
  portfolioGenerations: number
  documentGenerations: number
  imageGenerations: number
  resumeGenerations: number
}

export type MembershipSummary = {
  plan: MembershipPlanView
  planCode: PlanCode
  assignedPlanCode: PlanCode
  status: MembershipStatus
  startsAt: string | null
  endsAt: string | null
  billingInterval: BillingInterval
  billingProvider: 'manual' | 'razorpay'
  hasRazorpaySubscription: boolean
  cancelAtPeriodEnd: boolean
  usage: MembershipUsageView
}

export type MembershipResponse = {
  isAdmin: boolean
  membership: MembershipSummary | null
  plans: MembershipPlanView[]
}
