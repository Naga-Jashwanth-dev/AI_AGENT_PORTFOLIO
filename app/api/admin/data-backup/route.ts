import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { and, eq, isNotNull, sql } from 'drizzle-orm'
import { get, list, put } from '@vercel/blob'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import {
  addPrivatePortfolioPhotoReference,
  addPrivateUploadReference,
  captureBackupUploads,
  collectPublicUploadReferences,
  deleteRestoredBackupUploads,
  publicUploadKey,
  remapBackupReference,
  restoreBackupUploads,
  type BackupUploadReference,
} from '@/lib/data-backup-assets'
import { decryptDataBackup, encryptDataBackup, MAX_DATA_BACKUP_BYTES, type DataBackupArchive } from '@/lib/data-backup'
import {
  agentActivity,
  authAccounts,
  authUsers,
  chatConversations,
  chatMessages,
  chatShares,
  membershipPlans,
  membershipPlanPortfolioTemplates,
  membershipUsage,
  memberships,
  portfolioTemplates,
  portfolios,
  razorpayPayments,
  razorpayPlanMappings,
  resumes,
  userProfiles,
} from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const maxRequestBytes = 66 * 1024 * 1024
const exportSchema = z.object({ action: z.literal('export'), passphrase: z.string().min(12).max(256) }).strict()
const importSchema = z.object({ action: z.literal('import'), passphrase: z.string().min(12).max(256) }).strict()
const jsonImportSchema = importSchema.extend({ archive: z.string().min(1).max(MAX_DATA_BACKUP_BYTES) }).strict()
const automaticRestoreSchema = z.object({
  action: z.literal('restore-automatic'),
  backupPath: z.string().regex(/^automatic-data-backups\/\d{4}-\d{2}-\d{2}-[0-9a-f-]{36}\.icbackup$/i),
}).strict()
const automaticBackupPrefix = 'automatic-data-backups/'
const backupBlobStoreId = process.env.PROFILE_BLOB_STORE_ID?.trim()
const backupPackageSchema = z.object({
  format: z.literal('infinity-coders-data-backup-package'),
  version: z.literal(1),
  createdAt: z.string().datetime({ offset: true }),
  backupFile: z.literal('backup.icbackup'),
}).strict()

async function readBoundedStream(body: ReadableStream<Uint8Array> | null) {
  const reader = body?.getReader()
  if (!reader) return Buffer.alloc(0)
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > maxRequestBytes) {
        await reader.cancel()
        throw new Error('The backup request exceeds the size limit.')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), totalBytes)
}

async function readBoundedBody(request: Request) {
  return readBoundedStream(request.body)
}

function readStoredBackupZip(input: Buffer) {
  const minimumEndRecordSize = 22
  const maxCommentLength = 65_535
  let endRecord = -1
  for (let offset = Math.max(0, input.length - minimumEndRecordSize - maxCommentLength); offset <= input.length - minimumEndRecordSize; offset += 1) {
    if (input.readUInt32LE(offset) === 0x06054b50) endRecord = offset
  }
  if (endRecord < 0 || endRecord + minimumEndRecordSize + input.readUInt16LE(endRecord + 20) !== input.length) {
    throw new Error('The ZIP backup is invalid.')
  }

  const entries = input.readUInt16LE(endRecord + 10)
  const directorySize = input.readUInt32LE(endRecord + 12)
  let cursor = input.readUInt32LE(endRecord + 16)
  const directoryEnd = cursor + directorySize
  if (entries !== 2 || directoryEnd !== endRecord) throw new Error('The ZIP backup has an unsupported structure.')

  const allowedNames = new Set(['backup.icbackup', 'manifest.json'])
  for (let index = 0; index < entries; index += 1) {
    if (input.readUInt32LE(cursor) !== 0x02014b50) throw new Error('The ZIP backup is invalid.')
    const compressionMethod = input.readUInt16LE(cursor + 10)
    const compressedSize = input.readUInt32LE(cursor + 20)
    const uncompressedSize = input.readUInt32LE(cursor + 24)
    const nameLength = input.readUInt16LE(cursor + 28)
    const extraLength = input.readUInt16LE(cursor + 30)
    const commentLength = input.readUInt16LE(cursor + 32)
    const name = input.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8')
    if (!allowedNames.delete(name) || compressionMethod !== 0 || compressedSize !== uncompressedSize || uncompressedSize > MAX_DATA_BACKUP_BYTES) {
      throw new Error('The ZIP backup contains unsupported entries.')
    }
    cursor += 46 + nameLength + extraLength + commentLength
  }
  if (cursor !== directoryEnd || allowedNames.size !== 0) throw new Error('The ZIP backup is incomplete.')

  const files = unzipSync(new Uint8Array(input))
  const manifestBytes = files['manifest.json']
  const backupBytes = files['backup.icbackup']
  if (!manifestBytes || !backupBytes) throw new Error('The ZIP backup is missing required files.')
  backupPackageSchema.parse(JSON.parse(strFromU8(manifestBytes)))
  if (backupBytes.byteLength > MAX_DATA_BACKUP_BYTES) throw new Error('The encrypted backup is too large.')
  return strFromU8(backupBytes)
}

function toIso(value: Date) {
  return value.toISOString()
}

async function buildArchive(): Promise<DataBackupArchive> {
  const [
    accounts,
    credentialAccounts,
    profiles,
    conversations,
    messages,
    activities,
    shares,
    portfolioRows,
    resumeRows,
    planRows,
    membershipRows,
    usageRows,
    planMappingRows,
    templateRows,
    planTemplateRows,
    paymentRows,
  ] = await Promise.all([
    db.select({
      sourceUserId: authUsers.id,
      email: authUsers.email,
      name: authUsers.name,
      createdAt: authUsers.createdAt,
      updatedAt: authUsers.updatedAt,
      emailVerified: authUsers.emailVerified,
      image: authUsers.image,
      role: authUsers.role,
      banned: authUsers.banned,
      banReason: authUsers.banReason,
      banExpires: authUsers.banExpires,
    }).from(authUsers),
    db.select({
      sourceUserId: authAccounts.userId,
      accountId: authAccounts.accountId,
      passwordHash: authAccounts.password,
      createdAt: authAccounts.createdAt,
      updatedAt: authAccounts.updatedAt,
    }).from(authAccounts).where(and(eq(authAccounts.providerId, 'credential'), isNotNull(authAccounts.password))),
    db.select({ sourceUserId: userProfiles.userId, phoneNumber: userProfiles.phoneNumber, gender: userProfiles.gender, profileImagePath: userProfiles.profileImagePath, createdAt: userProfiles.createdAt, updatedAt: userProfiles.updatedAt })
      .from(userProfiles),
    db.select({ sourceId: chatConversations.id, sourceUserId: chatConversations.userId, title: chatConversations.title, createdAt: chatConversations.createdAt, updatedAt: chatConversations.updatedAt, isPinned: chatConversations.isPinned })
      .from(chatConversations),
    db.select({ sourceId: chatMessages.id, sourceConversationId: chatMessages.conversationId, sourceUserId: chatMessages.userId, role: chatMessages.role, content: chatMessages.content, attachmentName: chatMessages.attachmentName, createdAt: chatMessages.createdAt })
      .from(chatMessages),
    db.select({ sourceId: agentActivity.id, sourceUserId: agentActivity.userId, sourceConversationId: agentActivity.conversationId, sourceMessageId: agentActivity.messageId, eventType: agentActivity.eventType, status: agentActivity.status, summary: agentActivity.summary, details: agentActivity.details, createdAt: agentActivity.createdAt })
      .from(agentActivity),
    db.select({ sourceConversationId: chatShares.conversationId, sourceUserId: chatShares.userId, title: chatShares.title, messages: chatShares.messages, createdAt: chatShares.createdAt })
      .from(chatShares),
    db.select({ sourceId: portfolios.id, sourceOwnerUserId: portfolios.ownerUserId, slug: portfolios.slug, name: portfolios.name, title: portfolios.title, themeColor: portfolios.themeColor, portfolioTemplate: portfolios.portfolioTemplate, location: portfolios.location, summary: portfolios.summary, experience: portfolios.experience, skills: portfolios.skills, education: portfolios.education, highlights: portfolios.highlights, photoPath: portfolios.photoPath, published: portfolios.published, createdAt: portfolios.createdAt })
      .from(portfolios),
    db.select({ sourceId: resumes.id, sourceOwnerUserId: resumes.ownerUserId, sourceCreatedByUserId: resumes.createdByUserId, title: resumes.title, content: resumes.content, jobDescription: resumes.jobDescription, atsScore: resumes.atsScore, createdAt: resumes.createdAt, updatedAt: resumes.updatedAt })
      .from(resumes),
    db.select({
      code: membershipPlans.code,
      displayName: membershipPlans.displayName,
      description: membershipPlans.description,
      monthlyPrice: membershipPlans.monthlyPrice,
      yearlyPrice: membershipPlans.yearlyPrice,
      currency: membershipPlans.currency,
      monthlyChatLimit: membershipPlans.monthlyChatLimit,
      monthlyPortfolioLimit: membershipPlans.monthlyPortfolioLimit,
      monthlyDocumentLimit: membershipPlans.monthlyDocumentLimit,
      monthlyImageLimit: membershipPlans.monthlyImageLimit,
      monthlyResumeLimit: membershipPlans.monthlyResumeLimit,
      allowChatAccess: membershipPlans.allowChatAccess,
      allowPortfolioBuilder: membershipPlans.allowPortfolioBuilder,
      allowDocumentAnalysis: membershipPlans.allowDocumentAnalysis,
      allowImageGeneration: membershipPlans.allowImageGeneration,
      allowFileUploads: membershipPlans.allowFileUploads,
      allowAdvancedModels: membershipPlans.allowAdvancedModels,
      allowAgentTools: membershipPlans.allowAgentTools,
      isActive: membershipPlans.isActive,
      createdAt: membershipPlans.createdAt,
      updatedAt: membershipPlans.updatedAt,
    }).from(membershipPlans),
    db.select({
      sourceUserId: memberships.userId,
      planCode: memberships.planCode,
      status: memberships.status,
      startsAt: memberships.startsAt,
      endsAt: memberships.endsAt,
      billingInterval: memberships.billingInterval,
      razorpaySubscriptionId: memberships.razorpaySubscriptionId,
      stripeCustomerId: memberships.stripeCustomerId,
      stripeSubscriptionId: memberships.stripeSubscriptionId,
      sourceUpdatedByUserId: memberships.updatedByUserId,
      createdAt: memberships.createdAt,
      updatedAt: memberships.updatedAt,
    }).from(memberships),
    db.select({
      sourceUserId: membershipUsage.userId,
      periodStart: membershipUsage.periodStart,
      metric: membershipUsage.metric,
      usageCount: membershipUsage.usageCount,
      updatedAt: membershipUsage.updatedAt,
    }).from(membershipUsage),
    db.select({
      planCode: razorpayPlanMappings.planCode,
      billingInterval: razorpayPlanMappings.billingInterval,
      amountMinor: razorpayPlanMappings.amountMinor,
      currency: razorpayPlanMappings.currency,
      razorpayPlanId: razorpayPlanMappings.razorpayPlanId,
      createdAt: razorpayPlanMappings.createdAt,
    }).from(razorpayPlanMappings),
    db.select({
      code: portfolioTemplates.code,
      name: portfolioTemplates.name,
      description: portfolioTemplates.description,
      layout: portfolioTemplates.layout,
      isActive: portfolioTemplates.isActive,
      createdAt: portfolioTemplates.createdAt,
      updatedAt: portfolioTemplates.updatedAt,
    }).from(portfolioTemplates),
    db.select({
      planCode: membershipPlanPortfolioTemplates.planCode,
      templateCode: membershipPlanPortfolioTemplates.templateCode,
      createdAt: membershipPlanPortfolioTemplates.createdAt,
    }).from(membershipPlanPortfolioTemplates),
    db.select({
      sourceUserId: razorpayPayments.userId,
      razorpayPaymentId: razorpayPayments.razorpayPaymentId,
      razorpayEventId: razorpayPayments.razorpayEventId,
      subscriptionId: razorpayPayments.subscriptionId,
      amountMinor: razorpayPayments.amountMinor,
      currency: razorpayPayments.currency,
      status: razorpayPayments.status,
      eventType: razorpayPayments.eventType,
      providerCreatedAt: razorpayPayments.providerCreatedAt,
      createdAt: razorpayPayments.createdAt,
    }).from(razorpayPayments),
  ])

  const uploadReferences = new Map<string, BackupUploadReference>()
  for (const profile of profiles) addPrivateUploadReference(uploadReferences, profile.profileImagePath)
  for (const portfolio of portfolioRows) addPrivatePortfolioPhotoReference(uploadReferences, portfolio.photoPath)
  collectPublicUploadReferences(messages.map((message) => message.content), uploadReferences)
  collectPublicUploadReferences(activities.map((activity) => activity.details), uploadReferences)
  collectPublicUploadReferences(shares.map((share) => share.messages), uploadReferences)
  collectPublicUploadReferences(portfolioRows.map((portfolio) => portfolio.photoPath), uploadReferences)
  const uploads = await captureBackupUploads([...uploadReferences.values()])

  return {
    format: 'infinity-coders-data-backup',
    version: 2,
    createdAt: new Date().toISOString(),
    accounts: accounts.map((account) => ({
      ...account,
      createdAt: toIso(account.createdAt),
      updatedAt: toIso(account.updatedAt),
      banExpires: account.banExpires ? toIso(account.banExpires) : null,
    })),
    credentialAccounts: credentialAccounts.map((credential) => ({
      ...credential,
      passwordHash: credential.passwordHash!,
      createdAt: toIso(credential.createdAt),
      updatedAt: toIso(credential.updatedAt),
    })),
    profiles: profiles.map((profile) => ({ ...profile, createdAt: toIso(profile.createdAt), updatedAt: toIso(profile.updatedAt) })),
    conversations: conversations.map((conversation) => ({ ...conversation, createdAt: toIso(conversation.createdAt), updatedAt: toIso(conversation.updatedAt) })),
    messages: messages.map((message) => ({ ...message, createdAt: toIso(message.createdAt) })),
    activities: activities.map((activity) => ({ ...activity, createdAt: toIso(activity.createdAt) })),
    shares: shares.map((share) => ({
      ...share,
      messages: share.messages.map((message) => ({ ...message, createdAt: new Date(message.createdAt).toISOString() })),
      createdAt: toIso(share.createdAt),
    })),
    uploads,
    portfolios: portfolioRows.map((portfolio) => ({ ...portfolio, createdAt: toIso(portfolio.createdAt) })),
    resumes: resumeRows.map((resume) => ({
      ...resume,
      createdAt: toIso(resume.createdAt),
      updatedAt: toIso(resume.updatedAt),
    })),
    membershipPlans: planRows.map((plan) => ({
      ...plan,
      createdAt: toIso(plan.createdAt),
      updatedAt: toIso(plan.updatedAt),
    })),
    memberships: membershipRows.map((membership) => ({
      ...membership,
      startsAt: toIso(membership.startsAt),
      endsAt: membership.endsAt ? toIso(membership.endsAt) : null,
      createdAt: toIso(membership.createdAt),
      updatedAt: toIso(membership.updatedAt),
    })),
    membershipUsage: usageRows.map((usage) => ({ ...usage, updatedAt: toIso(usage.updatedAt) })),
    razorpayPlanMappings: planMappingRows.map((mapping) => ({ ...mapping, createdAt: toIso(mapping.createdAt) })),
    portfolioTemplates: templateRows.map((template) => ({ ...template, createdAt: toIso(template.createdAt), updatedAt: toIso(template.updatedAt) })),
    membershipPlanPortfolioTemplates: planTemplateRows.map((mapping) => ({ ...mapping, createdAt: toIso(mapping.createdAt) })),
    razorpayPayments: paymentRows.map((payment) => ({
      ...payment,
      providerCreatedAt: payment.providerCreatedAt ? toIso(payment.providerCreatedAt) : null,
      createdAt: toIso(payment.createdAt),
    })),
  }
}

function remapDetails(
  value: unknown,
  conversationIds: Map<string, string>,
  messageIds: Map<string, string>,
  portfolioIds: Map<string, string>,
  portfolioSlugs: Map<string, string>,
  uploads: Map<string, { access: 'public' | 'private'; pathname: string; url?: string; downloadUrl?: string }>,
): unknown {
  if (typeof value === 'string') return remapBackupReference(value, uploads)
  if (Array.isArray(value)) return value.map((item) => remapDetails(item, conversationIds, messageIds, portfolioIds, portfolioSlugs, uploads))
  if (!value || typeof value !== 'object') return value

  const result: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (key === 'conversationId' && typeof item === 'string') result[key] = conversationIds.get(item) ?? null
    else if (key === 'messageId' && typeof item === 'string') result[key] = messageIds.get(item) ?? null
    else if (key === 'portfolioId' && typeof item === 'string') result[key] = portfolioIds.get(item) ?? item
    else if (key === 'slug' && typeof item === 'string') result[key] = portfolioSlugs.get(item) ?? item
    else result[key] = remapDetails(item, conversationIds, messageIds, portfolioIds, portfolioSlugs, uploads)
  }
  return result
}

type RestoreUserPlan = {
  sourceToTargetUser: Map<string, string>
  createdSourceUserIds: Set<string>
  newUsers: Array<typeof authUsers.$inferInsert>
  existingUsers: Array<typeof authUsers.$inferInsert>
  unmatchedEmails: string[]
}

async function prepareRestoreUsers(archive: DataBackupArchive): Promise<RestoreUserPlan> {
  const targetAccounts = await db.select({ id: authUsers.id, email: authUsers.email }).from(authUsers)
  const targetByEmail = new Map<string, string | null>()
  const targetIds = new Set(targetAccounts.map((account) => account.id))
  for (const account of targetAccounts) {
    const normalizedEmail = account.email.trim().toLowerCase()
    if (targetByEmail.has(normalizedEmail)) targetByEmail.set(normalizedEmail, null)
    else targetByEmail.set(normalizedEmail, account.id)
  }

  const sourceToTargetUser = new Map<string, string>()
  const createdSourceUserIds = new Set<string>()
  const newUsers: Array<typeof authUsers.$inferInsert> = []
  const existingUsers: Array<typeof authUsers.$inferInsert> = []
  const unmatchedEmails: string[] = []
  for (const account of archive.accounts) {
    const email = account.email.trim().toLowerCase()
    const targetId = targetByEmail.get(email)
    if (targetId) {
      sourceToTargetUser.set(account.sourceUserId, targetId)
      existingUsers.push({
        id: targetId,
        name: account.name ?? account.email,
        email: account.email,
        emailVerified: account.emailVerified ?? false,
        image: account.image ?? null,
        createdAt: new Date(account.createdAt),
        updatedAt: new Date(account.updatedAt ?? account.createdAt),
        role: account.role ?? null,
        banned: account.banned ?? null,
        banReason: account.banReason ?? null,
        banExpires: account.banExpires ? new Date(account.banExpires) : null,
      })
      continue
    }
    if (targetByEmail.has(email)) {
      unmatchedEmails.push(account.email)
      continue
    }

    const id = targetIds.has(account.sourceUserId) ? randomUUID() : account.sourceUserId
    targetIds.add(id)
    targetByEmail.set(email, id)
    sourceToTargetUser.set(account.sourceUserId, id)
    createdSourceUserIds.add(account.sourceUserId)
    newUsers.push({
      id,
      name: account.name ?? account.email,
      email: account.email,
      emailVerified: account.emailVerified ?? false,
      image: account.image ?? null,
      createdAt: new Date(account.createdAt),
      updatedAt: new Date(account.updatedAt ?? account.createdAt),
      role: account.role ?? null,
      banned: account.banned ?? null,
      banReason: account.banReason ?? null,
      banExpires: account.banExpires ? new Date(account.banExpires) : null,
    })
  }

  return { sourceToTargetUser, createdSourceUserIds, newUsers, existingUsers, unmatchedEmails }
}

async function restoreArchive(
  archive: DataBackupArchive,
  userPlan: RestoreUserPlan,
  uploads: Map<string, { access: 'public' | 'private'; pathname: string; url?: string; downloadUrl?: string }>,
) {
  return db.transaction(async (transaction) => {
    const { sourceToTargetUser, createdSourceUserIds, newUsers, existingUsers, unmatchedEmails } = userPlan
    const restoredUsers = [...newUsers, ...existingUsers]
    for (let start = 0; start < restoredUsers.length; start += 300) {
      await transaction.insert(authUsers).values(restoredUsers.slice(start, start + 300)).onConflictDoUpdate({
        target: authUsers.id,
        set: {
          name: sql`excluded.name`,
          email: sql`excluded.email`,
          emailVerified: sql`excluded."emailVerified"`,
          image: sql`excluded.image`,
          createdAt: sql`excluded."createdAt"`,
          updatedAt: sql`excluded."updatedAt"`,
          role: sql`excluded.role`,
          banned: sql`excluded.banned`,
          banReason: sql`excluded."banReason"`,
          banExpires: sql`excluded."banExpires"`,
        },
      })
    }

    const credentialAccountIds = new Map(
      (await transaction.select({ id: authAccounts.id, userId: authAccounts.userId }).from(authAccounts).where(eq(authAccounts.providerId, 'credential')))
        .map((account) => [account.userId, account.id]),
    )
    const newCredentials: Array<typeof authAccounts.$inferInsert> = []
    let restoredCredentialAccounts = 0
    for (const credential of archive.credentialAccounts ?? []) {
      const userId = sourceToTargetUser.get(credential.sourceUserId)
      if (!userId) continue
      const existingCredentialId = credentialAccountIds.get(userId)
      if (existingCredentialId) {
        await transaction.update(authAccounts).set({
          password: credential.passwordHash,
          updatedAt: new Date(credential.updatedAt),
        }).where(eq(authAccounts.id, existingCredentialId))
      } else {
        const id = randomUUID()
        newCredentials.push({
          id,
          accountId: credential.accountId === credential.sourceUserId ? userId : credential.accountId,
          providerId: 'credential',
          userId,
          password: credential.passwordHash,
          createdAt: new Date(credential.createdAt),
          updatedAt: new Date(credential.updatedAt),
        })
        credentialAccountIds.set(userId, id)
      }
      restoredCredentialAccounts += 1
    }
    for (let start = 0; start < newCredentials.length; start += 300) {
      await transaction.insert(authAccounts).values(newCredentials.slice(start, start + 300))
    }

    const planRows = (archive.membershipPlans ?? []).map((plan) => ({
      ...plan,
      monthlyResumeLimit: plan.monthlyResumeLimit ?? plan.monthlyPortfolioLimit,
      createdAt: new Date(plan.createdAt),
      updatedAt: new Date(plan.updatedAt),
    }))
    for (let start = 0; start < planRows.length; start += 200) {
      await transaction.insert(membershipPlans).values(planRows.slice(start, start + 200)).onConflictDoUpdate({
        target: membershipPlans.code,
        set: {
          displayName: sql`excluded.display_name`,
          description: sql`excluded.description`,
          monthlyPrice: sql`excluded.monthly_price`,
          yearlyPrice: sql`excluded.yearly_price`,
          currency: sql`excluded.currency`,
          monthlyChatLimit: sql`excluded.monthly_chat_limit`,
          monthlyPortfolioLimit: sql`excluded.monthly_portfolio_limit`,
          monthlyDocumentLimit: sql`excluded.monthly_document_limit`,
          monthlyImageLimit: sql`excluded.monthly_image_limit`,
          monthlyResumeLimit: sql`excluded.monthly_resume_limit`,
          allowChatAccess: sql`excluded.allow_chat_access`,
          allowPortfolioBuilder: sql`excluded.allow_portfolio_builder`,
          allowDocumentAnalysis: sql`excluded.allow_document_analysis`,
          allowImageGeneration: sql`excluded.allow_image_generation`,
          allowFileUploads: sql`excluded.allow_file_uploads`,
          allowAdvancedModels: sql`excluded.allow_advanced_models`,
          allowAgentTools: sql`excluded.allow_agent_tools`,
          isActive: sql`excluded.is_active`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
    }

    const planMappingRows = (archive.razorpayPlanMappings ?? []).map((mapping) => ({
      ...mapping,
      id: randomUUID(),
      createdAt: new Date(mapping.createdAt),
    }))
    const templateRestoreRows = (archive.portfolioTemplates ?? []).map((template) => ({
      ...template,
      createdAt: new Date(template.createdAt),
      updatedAt: new Date(template.updatedAt),
    }))
    for (let start = 0; start < templateRestoreRows.length; start += 200) {
      await transaction.insert(portfolioTemplates).values(templateRestoreRows.slice(start, start + 200)).onConflictDoUpdate({
        target: portfolioTemplates.code,
        set: {
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          layout: sql`excluded.layout`,
          isActive: sql`excluded.is_active`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
    }
    const planTemplateRestoreRows = (archive.membershipPlanPortfolioTemplates ?? []).map((mapping) => ({
      ...mapping,
      createdAt: new Date(mapping.createdAt),
    }))
    for (let start = 0; start < planTemplateRestoreRows.length; start += 300) {
      await transaction.insert(membershipPlanPortfolioTemplates).values(planTemplateRestoreRows.slice(start, start + 300)).onConflictDoNothing()
    }

    let importedPlanMappings = 0
    for (let start = 0; start < planMappingRows.length; start += 200) {
      const inserted = await transaction.insert(razorpayPlanMappings)
        .values(planMappingRows.slice(start, start + 200))
        .onConflictDoNothing()
        .returning({ id: razorpayPlanMappings.id })
      importedPlanMappings += inserted.length
    }

    const membershipRows = (archive.memberships ?? []).flatMap((membership) => {
      const userId = sourceToTargetUser.get(membership.sourceUserId)
      if (!userId) return []
      return [{
        id: randomUUID(),
        userId,
        planCode: membership.planCode,
        status: membership.status,
        startsAt: new Date(membership.startsAt),
        endsAt: membership.endsAt ? new Date(membership.endsAt) : null,
        billingInterval: membership.billingInterval,
        razorpaySubscriptionId: membership.razorpaySubscriptionId,
        stripeCustomerId: membership.stripeCustomerId,
        stripeSubscriptionId: membership.stripeSubscriptionId,
        updatedByUserId: membership.sourceUpdatedByUserId ? sourceToTargetUser.get(membership.sourceUpdatedByUserId) ?? null : null,
        createdAt: new Date(membership.createdAt),
        updatedAt: new Date(membership.updatedAt),
      }]
    })
    for (let start = 0; start < membershipRows.length; start += 200) {
      await transaction.insert(memberships).values(membershipRows.slice(start, start + 200)).onConflictDoUpdate({
        target: memberships.userId,
        set: {
          planCode: sql`excluded.plan_code`,
          status: sql`excluded.status`,
          startsAt: sql`excluded.starts_at`,
          endsAt: sql`excluded.ends_at`,
          billingInterval: sql`excluded.billing_interval`,
          razorpaySubscriptionId: sql`excluded.razorpay_subscription_id`,
          stripeCustomerId: sql`excluded.stripe_customer_id`,
          stripeSubscriptionId: sql`excluded.stripe_subscription_id`,
          updatedByUserId: sql`excluded.updated_by_user_id`,
          createdAt: sql`excluded.created_at`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
    }

    const paymentRestoreRows = (archive.razorpayPayments ?? []).flatMap((payment) => {
      const userId = sourceToTargetUser.get(payment.sourceUserId)
      if (!userId) return []
      return [{
        id: randomUUID(),
        razorpayPaymentId: payment.razorpayPaymentId,
        razorpayEventId: payment.razorpayEventId,
        userId,
        subscriptionId: payment.subscriptionId,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        status: payment.status,
        eventType: payment.eventType,
        providerCreatedAt: payment.providerCreatedAt ? new Date(payment.providerCreatedAt) : null,
        createdAt: new Date(payment.createdAt),
      }]
    })
    let importedPayments = 0
    for (let start = 0; start < paymentRestoreRows.length; start += 300) {
      const inserted = await transaction.insert(razorpayPayments)
        .values(paymentRestoreRows.slice(start, start + 300))
        .onConflictDoNothing()
        .returning({ id: razorpayPayments.id })
      importedPayments += inserted.length
    }

    const usageRows = (archive.membershipUsage ?? []).flatMap((usage) => {
      const userId = sourceToTargetUser.get(usage.sourceUserId)
      if (!userId) return []
      return [{
        userId,
        periodStart: usage.periodStart,
        metric: usage.metric,
        usageCount: usage.usageCount,
        updatedAt: new Date(usage.updatedAt),
      }]
    })
    for (let start = 0; start < usageRows.length; start += 500) {
      await transaction.insert(membershipUsage).values(usageRows.slice(start, start + 500)).onConflictDoUpdate({
        target: [membershipUsage.userId, membershipUsage.periodStart, membershipUsage.metric],
        set: {
          usageCount: sql`excluded.usage_count`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
    }

    const conversationIds = new Map<string, string>()
    const conversationOwners = new Map<string, string>()
    const newConversations = archive.conversations.flatMap((conversation) => {
      const userId = sourceToTargetUser.get(conversation.sourceUserId)
      if (!userId) return []
      const id = randomUUID()
      conversationIds.set(conversation.sourceId, id)
      conversationOwners.set(conversation.sourceId, userId)
      return [{ id, userId, title: conversation.title, createdAt: new Date(conversation.createdAt), updatedAt: new Date(conversation.updatedAt), isPinned: conversation.isPinned }]
    })

    const messageIds = new Map<string, string>()
    const newMessages = archive.messages.flatMap((message) => {
      const userId = sourceToTargetUser.get(message.sourceUserId)
      const conversationId = conversationIds.get(message.sourceConversationId)
      if (!userId || !conversationId || conversationOwners.get(message.sourceConversationId) !== userId) return []
      const id = randomUUID()
      messageIds.set(message.sourceId, id)
      return [{ id, conversationId, userId, role: message.role, content: remapBackupReference(message.content, uploads), attachmentName: message.attachmentName, createdAt: new Date(message.createdAt) }]
    })

    const newShares = (archive.shares ?? []).flatMap((share) => {
      const userId = sourceToTargetUser.get(share.sourceUserId)
      const conversationId = conversationIds.get(share.sourceConversationId)
      if (!userId || !conversationId || conversationOwners.get(share.sourceConversationId) !== userId) return []
      return [{
        token: randomBytes(32).toString('hex'),
        conversationId,
        userId,
        title: share.title,
        messages: share.messages.map((message) => ({
          ...message,
          id: messageIds.get(message.id) ?? randomUUID(),
          content: remapBackupReference(message.content, uploads),
        })),
        createdAt: new Date(share.createdAt),
      }]
    })

    const portfolioIds = new Map<string, string>()
    const portfolioSlugs = new Map<string, string>()
    const occupiedSlugs = new Set((await transaction.select({ slug: portfolios.slug }).from(portfolios)).map((portfolio) => portfolio.slug))
    const newPortfolios = archive.portfolios.flatMap((portfolio) => {
      const ownerUserId = portfolio.sourceOwnerUserId === null ? null : sourceToTargetUser.get(portfolio.sourceOwnerUserId)
      if (portfolio.sourceOwnerUserId !== null && !ownerUserId) return []
      const id = randomUUID()
      let slug = portfolio.slug
      if (occupiedSlugs.has(slug)) slug = `${slug.slice(0, 200)}-copy-${randomUUID().slice(0, 8)}`
      occupiedSlugs.add(slug)
      portfolioIds.set(portfolio.sourceId, id)
      portfolioSlugs.set(portfolio.slug, slug)
      return [{
        id,
        ownerUserId,
        slug,
        name: portfolio.name,
        title: portfolio.title,
        themeColor: portfolio.themeColor,
        portfolioTemplate: portfolio.portfolioTemplate ?? 'gemini-editorial',
        location: portfolio.location,
        summary: portfolio.summary,
        experience: portfolio.experience,
        skills: portfolio.skills,
        education: portfolio.education,
        highlights: portfolio.highlights,
        photoPath: portfolio.photoPath ? remapBackupReference(portfolio.photoPath, uploads) : null,
        published: portfolio.published,
        createdAt: new Date(portfolio.createdAt),
      }]
    })
    const newResumes = (archive.resumes ?? []).flatMap((resume) => {
      const ownerUserId = sourceToTargetUser.get(resume.sourceOwnerUserId)
      const createdByUserId = sourceToTargetUser.get(resume.sourceCreatedByUserId)
      if (!ownerUserId || !createdByUserId) return []
      return [{
        id: randomUUID(),
        ownerUserId,
        createdByUserId,
        title: resume.title,
        content: resume.content,
        jobDescription: resume.jobDescription,
        atsScore: resume.atsScore,
        createdAt: new Date(resume.createdAt),
        updatedAt: new Date(resume.updatedAt),
      }]
    })

    let importedProfiles = 0
    for (const profile of archive.profiles) {
      const userId = sourceToTargetUser.get(profile.sourceUserId)
      if (!userId) continue
      await transaction.insert(userProfiles).values({
        userId,
        phoneNumber: profile.phoneNumber,
        gender: profile.gender,
        profileImagePath: profile.profileImagePath ? remapBackupReference(profile.profileImagePath, uploads) : null,
        createdAt: new Date(profile.createdAt),
        updatedAt: new Date(profile.updatedAt),
      }).onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          phoneNumber: profile.phoneNumber,
          gender: profile.gender,
          profileImagePath: profile.profileImagePath ? remapBackupReference(profile.profileImagePath, uploads) : null,
          updatedAt: new Date(profile.updatedAt),
        },
      })
      importedProfiles += 1
    }

    for (let start = 0; start < newConversations.length; start += 500) {
      await transaction.insert(chatConversations).values(newConversations.slice(start, start + 500))
    }
    for (let start = 0; start < newMessages.length; start += 500) {
      await transaction.insert(chatMessages).values(newMessages.slice(start, start + 500))
    }
    for (let start = 0; start < newShares.length; start += 300) {
      await transaction.insert(chatShares).values(newShares.slice(start, start + 300))
    }
    for (let start = 0; start < newPortfolios.length; start += 200) {
      await transaction.insert(portfolios).values(newPortfolios.slice(start, start + 200))
    }
    for (let start = 0; start < newResumes.length; start += 200) {
      await transaction.insert(resumes).values(newResumes.slice(start, start + 200))
    }

    const newActivities = archive.activities.flatMap((activity) => {
      const userId = sourceToTargetUser.get(activity.sourceUserId)
      if (!userId) return []
      const conversationId = activity.sourceConversationId ? conversationIds.get(activity.sourceConversationId) ?? null : null
      const messageId = activity.sourceMessageId ? messageIds.get(activity.sourceMessageId) ?? null : null
      return [{
        id: randomUUID(),
        userId,
        conversationId,
        messageId,
        eventType: activity.eventType,
        status: activity.status,
        summary: activity.summary,
        details: remapDetails(activity.details, conversationIds, messageIds, portfolioIds, portfolioSlugs, uploads) as Record<string, unknown>,
        createdAt: new Date(activity.createdAt),
      }]
    })
    for (let start = 0; start < newActivities.length; start += 300) {
      await transaction.insert(agentActivity).values(newActivities.slice(start, start + 300))
    }

    const importedShares = newShares.length
    const skippedRecords = archive.profiles.length - importedProfiles
      + archive.conversations.length - newConversations.length
      + archive.messages.length - newMessages.length
      + (archive.shares?.length ?? 0) - importedShares
      + archive.portfolios.length - newPortfolios.length
      + (archive.resumes?.length ?? 0) - newResumes.length
      + archive.activities.length - newActivities.length
      + (archive.memberships?.length ?? 0) - membershipRows.length
      + (archive.membershipUsage?.length ?? 0) - usageRows.length

    return {
      matchedAccounts: sourceToTargetUser.size - newUsers.length,
      createdAccounts: newUsers.length,
      restoredCredentialAccounts,
      accountsRequiringPasswordReset: newUsers.filter((user) => !newCredentials.some((credential) => credential.userId === user.id)).length,
      unmatchedEmails: [...new Set(unmatchedEmails)].sort(),
      imported: {
        profiles: importedProfiles,
        conversations: newConversations.length,
        messages: newMessages.length,
        shares: importedShares,
        uploads: uploads.size,
        portfolios: newPortfolios.length,
        resumes: newResumes.length,
        activities: newActivities.length,
        membershipPlans: planRows.length,
        memberships: membershipRows.length,
        membershipUsage: usageRows.length,
        razorpayPlanMappings: importedPlanMappings,
        portfolioTemplates: templateRestoreRows.length,
        membershipPlanPortfolioTemplates: planTemplateRestoreRows.length,
        razorpayPayments: importedPayments,
      },
      skippedRecords,
    }
  })
}

async function restoreArchiveWithUploads(archive: DataBackupArchive) {
  const userPlan = await prepareRestoreUsers(archive)
  const restoredUploads = await restoreBackupUploads(archive.uploads, userPlan.sourceToTargetUser)
  try {
    return await restoreArchive(archive, userPlan, restoredUploads)
  } catch (error) {
    await deleteRestoredBackupUploads(restoredUploads)
    throw error
  }
}

function matchesSecret(received: string | null, expected: string) {
  if (!received) return false
  const receivedBytes = Buffer.from(received)
  const expectedBytes = Buffer.from(expected)
  return receivedBytes.byteLength === expectedBytes.byteLength && timingSafeEqual(receivedBytes, expectedBytes)
}

async function createAutomaticBackup() {
  const encryptionKey = process.env.DATA_BACKUP_ENCRYPTION_KEY?.trim()
  if (!encryptionKey || encryptionKey.length < 32) {
    throw new Error('Automatic backup encryption is not configured.')
  }

  const createdAt = new Date().toISOString()
  const archive = await buildArchive()
  const encrypted = await encryptDataBackup(archive, encryptionKey)
  if (!backupBlobStoreId) throw new Error('Private backup Blob storage is not configured.')
  const pathname = `${automaticBackupPrefix}${createdAt.slice(0, 10)}-${randomUUID()}.icbackup`
  const blob = await put(pathname, Buffer.from(encrypted), {
    access: 'private',
    storeId: backupBlobStoreId,
    addRandomSuffix: false,
    contentType: 'application/octet-stream',
  })

  return { createdAt, backupPath: blob.pathname }
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim()
  if (cronSecret && matchesSecret(request.headers.get('authorization'), `Bearer ${cronSecret}`)) {
    try {
      return NextResponse.json({ backup: await createAutomaticBackup() })
    } catch (error) {
      console.error('Scheduled data backup failed:', { name: error instanceof Error ? error.name : 'UnknownError' })
      return NextResponse.json({ error: 'The scheduled backup could not be completed.' }, { status: 500 })
    }
  }

  const current = await getCurrentAccount()
  if (!current.authenticated) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  if (!canAccessAdmin(current.account)) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })

  try {
    if (!backupBlobStoreId) throw new Error('Private backup Blob storage is not configured.')
    const { blobs: privateBlobs } = await list({ prefix: automaticBackupPrefix, limit: 100, storeId: backupBlobStoreId })
    const { blobs: legacyBlobs } = await list({ prefix: automaticBackupPrefix, limit: 100 }).catch(() => ({ blobs: [] }))
    const backups = [...privateBlobs, ...legacyBlobs]
      .filter((blob, index, all) => all.findIndex((candidate) => candidate.pathname === blob.pathname) === index)
      .filter((blob) => /^automatic-data-backups\/\d{4}-\d{2}-\d{2}-[0-9a-f-]{36}\.icbackup$/i.test(blob.pathname))
      .sort((left, right) => right.uploadedAt.getTime() - left.uploadedAt.getTime())
      .map((blob) => ({ backupPath: blob.pathname, createdAt: blob.uploadedAt.toISOString(), size: blob.size }))
    return NextResponse.json({ backups }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Automatic backup list could not be loaded:', { name: error instanceof Error ? error.name : 'UnknownError' })
    return NextResponse.json({ error: 'Automatic backups are not available in this environment.' }, { status: 503 })
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Backup requests must come from this site.' }, { status: 403 })
  }

  const current = await getCurrentAccount()
  if (!current.authenticated) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  if (!canAccessAdmin(current.account)) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })

  let rawBody: Buffer
  try {
    rawBody = await readBoundedBody(request)
  } catch {
    return NextResponse.json({ error: 'The backup request exceeds the 64 MB size limit.' }, { status: 413 })
  }

  let parsed: z.infer<typeof exportSchema> | (z.infer<typeof importSchema> & { archive: string }) | z.infer<typeof automaticRestoreSchema> | null = null
  try {
    if (request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
      const contentType = request.headers.get('content-type')
      const multipartRequest = new Request(request.url, { method: 'POST', headers: { 'content-type': contentType! }, body: rawBody })
      const form = await multipartRequest.formData()
      const importFields = importSchema.safeParse({ action: form.get('action'), passphrase: form.get('passphrase') })
      const file = form.get('archive')
      if (!importFields.success || !(file instanceof File) || file.size > MAX_DATA_BACKUP_BYTES + 1_000_000) {
        return NextResponse.json({ error: 'Choose a valid backup ZIP and enter its passphrase.' }, { status: 400 })
      }
      const fileBytes = Buffer.from(await file.arrayBuffer())
      const archive = fileBytes[0] === 0x50 && fileBytes[1] === 0x4b
        ? readStoredBackupZip(fileBytes)
        : fileBytes.toString('utf8')
      if (Buffer.byteLength(archive, 'utf8') > MAX_DATA_BACKUP_BYTES) {
        return NextResponse.json({ error: 'The encrypted backup exceeds the 64 MB size limit.' }, { status: 413 })
      }
      parsed = { ...importFields.data, archive }
    } else {
      const body: unknown = JSON.parse(rawBody.toString('utf8'))
      const exportRequest = exportSchema.safeParse(body)
      if (exportRequest.success) parsed = exportRequest.data
      else {
        const automaticRestoreRequest = automaticRestoreSchema.safeParse(body)
        if (automaticRestoreRequest.success) parsed = automaticRestoreRequest.data
        else {
          const importRequest = jsonImportSchema.safeParse(body)
          if (importRequest.success) parsed = importRequest.data
        }
      }
    }
  } catch (error) {
    if (error instanceof Error && /size limit/i.test(error.message)) {
      return NextResponse.json({ error: 'The backup request exceeds the 64 MB size limit.' }, { status: 413 })
    }
    return NextResponse.json({ error: 'Send a valid backup request or ZIP archive.' }, { status: 400 })
  }
  if (!parsed) return NextResponse.json({ error: 'Use a passphrase of at least 12 characters and provide a valid backup file.' }, { status: 400 })

  if (parsed.action === 'export') {
    try {
      const archive = await buildArchive()
      const encrypted = await encryptDataBackup(archive, parsed.passphrase)
      const createdAt = new Date().toISOString()
      const packaged = zipSync({
        'backup.icbackup': strToU8(encrypted),
        'manifest.json': strToU8(JSON.stringify({
          format: 'infinity-coders-data-backup-package',
          version: 1,
          createdAt,
          backupFile: 'backup.icbackup',
        })),
      }, { level: 0 })
      if (packaged.byteLength > maxRequestBytes) throw new Error('Encrypted backup exceeds the ZIP size limit.')
      const date = createdAt.slice(0, 10)
      return new Response(Buffer.from(packaged), {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="infinity-coders-backup-${date}.zip"`,
          'Cache-Control': 'private, no-store, max-age=0',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    } catch (error) {
      console.error('Administrator backup export failed:', { name: error instanceof Error ? error.name : 'UnknownError' })
      return NextResponse.json({ error: 'The encrypted backup could not be created. Check that the archive is under 64 MB and try again.' }, { status: 500 })
    }
  }

  if (parsed.action === 'restore-automatic') {
    try {
      const encryptionKey = process.env.DATA_BACKUP_ENCRYPTION_KEY?.trim()
      if (!encryptionKey || encryptionKey.length < 32) throw new Error('Automatic backup encryption is not configured.')
      if (!backupBlobStoreId) throw new Error('Private backup Blob storage is not configured.')
      let backup = await get(parsed.backupPath, { access: 'private', storeId: backupBlobStoreId }).catch(() => null)
      if (!backup) backup = await get(parsed.backupPath, { access: 'public' })
      if (!backup || backup.statusCode !== 200) throw new Error('The selected automatic backup is unavailable.')
      const encrypted = (await readBoundedStream(backup.stream)).toString('utf8')
      const archive = await decryptDataBackup(encrypted, encryptionKey)
      const restored = await restoreArchiveWithUploads(archive)
      return NextResponse.json({ restored })
    } catch (error) {
      if (error instanceof z.ZodError) {
        return NextResponse.json({ error: 'This automatic backup is invalid or uses an unsupported version.' }, { status: 422 })
      }
      console.error('Administrator automatic backup restore failed:', { name: error instanceof Error ? error.name : 'UnknownError' })
      return NextResponse.json({ error: 'The automatic backup could not be opened or restored.' }, { status: 422 })
    }
  }

  try {
    const archive = await decryptDataBackup(parsed.archive, parsed.passphrase)
    const restored = await restoreArchiveWithUploads(archive)
    return NextResponse.json({ restored })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'This backup is invalid or uses an unsupported version.' }, { status: 422 })
    }
    console.error('Administrator backup import failed:', { name: error instanceof Error ? error.name : 'UnknownError' })
    return NextResponse.json({ error: 'The backup could not be opened or restored. Verify the passphrase, archive, and destination database.' }, { status: 422 })
  }
}
