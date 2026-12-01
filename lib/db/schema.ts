import { bigint, boolean, date, index, integer, jsonb, numeric, pgSchema, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { ResumeContent } from '@/lib/resume-builder'
import type { PortfolioLayout } from '@/lib/portfolio-template-types'

type Experience = { role: string; company: string; dates: string; description: string }
type Education = { degree: string; school: string; dates: string }
type Highlight = { title: string; evidence: string; kind?: 'highlight' | 'resume-section' | 'resume-source' | 'contact' }

const neonAuthSchema = pgSchema('neon_auth')

export const authUsers = neonAuthSchema.table('user', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  emailVerified: boolean('emailVerified').notNull(),
  image: text('image'),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull(),
  role: text('role'),
  banned: boolean('banned'),
  banReason: text('banReason'),
  banExpires: timestamp('banExpires', { withTimezone: true }),
})

export const authAccounts = neonAuthSchema.table('account', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: uuid('userId').notNull(),
  password: text('password'),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull(),
})

export const userProfiles = pgTable('user_profiles', {
  userId: uuid('user_id').primaryKey(),
  phoneNumber: text('phone_number').notNull(),
  gender: text('gender'),
  profileImagePath: text('profile_image_path'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const chatConversations = pgTable('chat_conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull(),
  title: text('title').notNull().default('New chat'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  isPinned: boolean('is_pinned').notNull().default(false),
}, (table) => [index('chat_conversations_user_updated_idx').on(table.userId, table.updatedAt)])

export const chatMessages = pgTable('chat_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  conversationId: uuid('conversation_id').notNull(),
  userId: uuid('user_id').notNull(),
  role: text('role').notNull(),
  content: text('content').notNull(),
  attachmentName: text('attachment_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('chat_messages_conversation_created_idx').on(table.conversationId, table.createdAt)])

type SharedChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  attachmentName: string | null
  createdAt: string
}

export const chatShares = pgTable('chat_shares', {
  token: text('token').primaryKey(),
  conversationId: uuid('conversation_id').notNull().unique(),
  userId: uuid('user_id').notNull(),
  title: text('title').notNull(),
  messages: jsonb('messages').$type<SharedChatMessage[]>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const agentActivity = pgTable('agent_activity', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull(),
  conversationId: uuid('conversation_id'),
  messageId: uuid('message_id'),
  eventType: text('event_type').notNull(),
  status: text('status').notNull().default('completed'),
  summary: text('summary').notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('agent_activity_user_created_idx').on(table.userId, table.createdAt)])

export const portfolios = pgTable('candidate_portfolios', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id'),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  title: text('title').notNull(),
  themeColor: text('theme_color').notNull().default('#476c52'),
  portfolioTemplate: text('portfolio_template').notNull().default('gemini-editorial'),
  location: text('location'),
  summary: text('summary').notNull(),
  experience: jsonb('experience').$type<Experience[]>().notNull().default([]),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  education: jsonb('education').$type<Education[]>().notNull().default([]),
  highlights: jsonb('highlights').$type<Highlight[]>().notNull().default([]),
  photoPath: text('photo_path'),
  published: boolean('published').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('candidate_portfolios_owner_created_idx').on(table.ownerUserId, table.createdAt)])

export const membershipPlans = pgTable('membership_plans', {
  code: text('code').primaryKey(),
  displayName: text('display_name').notNull(),
  description: text('description').notNull().default(''),
  monthlyPrice: numeric('monthly_price', { precision: 10, scale: 2, mode: 'number' }),
  yearlyPrice: numeric('yearly_price', { precision: 10, scale: 2, mode: 'number' }),
  currency: text('currency').notNull().default('INR'),
  monthlyChatLimit: integer('monthly_chat_limit').notNull(),
  monthlyPortfolioLimit: integer('monthly_portfolio_limit').notNull(),
  monthlyDocumentLimit: integer('monthly_document_limit').notNull(),
  monthlyImageLimit: integer('monthly_image_limit').notNull(),
  monthlyResumeLimit: integer('monthly_resume_limit').notNull().default(0),
  allowChatAccess: boolean('allow_chat_access').notNull().default(true),
  allowPortfolioBuilder: boolean('allow_portfolio_builder').notNull().default(true),
  allowDocumentAnalysis: boolean('allow_document_analysis').notNull().default(true),
  allowImageGeneration: boolean('allow_image_generation').notNull().default(true),
  allowFileUploads: boolean('allow_file_uploads').notNull().default(false),
  allowAdvancedModels: boolean('allow_advanced_models').notNull().default(false),
  allowAgentTools: boolean('allow_agent_tools').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const portfolioTemplates = pgTable('portfolio_templates', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  layout: jsonb('layout').$type<PortfolioLayout>().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const membershipPlanPortfolioTemplates = pgTable('membership_plan_portfolio_templates', {
  planCode: text('plan_code').notNull(),
  templateCode: text('template_code').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.planCode, table.templateCode] })])

export const memberships = pgTable('memberships', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().unique(),
  planCode: text('plan_code').notNull(),
  status: text('status').notNull().default('active'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull().defaultNow(),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  billingInterval: text('billing_interval').notNull().default('manual'),
  razorpaySubscriptionId: text('razorpay_subscription_id'),
  stripeCustomerId: text('stripe_customer_id'),
  stripeSubscriptionId: text('stripe_subscription_id'),
  updatedByUserId: uuid('updated_by_user_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('memberships_plan_status_idx').on(table.planCode, table.status)])

export const razorpayPayments = pgTable('razorpay_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  razorpayPaymentId: text('razorpay_payment_id').notNull().unique(),
  razorpayEventId: text('razorpay_event_id').unique(),
  userId: uuid('user_id').notNull(),
  subscriptionId: text('subscription_id').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  status: text('status').notNull(),
  eventType: text('event_type').notNull(),
  providerCreatedAt: timestamp('provider_created_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('razorpay_payments_user_created_idx').on(table.userId, table.createdAt)])

export const razorpayPlanMappings = pgTable('razorpay_plan_mappings', {
  id: uuid('id').defaultRandom().primaryKey(),
  planCode: text('plan_code').notNull(),
  billingInterval: text('billing_interval').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: text('currency').notNull(),
  razorpayPlanId: text('razorpay_plan_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('razorpay_plan_mappings_plan_price_unique').on(table.planCode, table.billingInterval, table.amountMinor, table.currency),
  uniqueIndex('razorpay_plan_mappings_razorpay_plan_id_key').on(table.razorpayPlanId),
])

export const membershipUsage = pgTable('membership_usage', {
  userId: uuid('user_id').notNull(),
  periodStart: date('period_start', { mode: 'string' }).notNull(),
  metric: text('metric').notNull(),
  usageCount: integer('usage_count').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.userId, table.periodStart, table.metric] })])

export const resumes = pgTable('resumes', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerUserId: uuid('owner_user_id').notNull().references(() => authUsers.id, { onDelete: 'cascade' }),
  createdByUserId: uuid('created_by_user_id').notNull().references(() => authUsers.id, { onDelete: 'cascade' }),
  title: text('title').notNull().default('Untitled resume'),
  content: jsonb('content').$type<ResumeContent>().notNull(),
  jobDescription: text('job_description'),
  atsScore: integer('ats_score'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('resumes_owner_updated_idx').on(table.ownerUserId, table.updatedAt)])
