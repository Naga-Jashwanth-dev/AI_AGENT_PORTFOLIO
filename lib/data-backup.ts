import { createCipheriv, createDecipheriv, randomBytes, scrypt as scryptCallback } from 'node:crypto'
import { gzip as gzipCallback, gunzip as gunzipCallback } from 'node:zlib'
import { z } from 'zod'
import { resumeContentSchema } from './resume-builder.ts'

const maxArchiveBytes = 64 * 1024 * 1024
const maxUncompressedBytes = 128 * 1024 * 1024
const aad = Buffer.from('infinity-coders-data-backup:v1')

const isoDate = z.string().datetime({ offset: true })
const archiveSchema = z.object({
  format: z.literal('infinity-coders-data-backup'),
  version: z.union([z.literal(1), z.literal(2)]),
  createdAt: isoDate,
  accounts: z.array(z.object({
    sourceUserId: z.string().uuid(),
    email: z.string().email().max(320),
    name: z.string().max(200).nullable(),
    createdAt: isoDate,
    updatedAt: isoDate.optional(),
    emailVerified: z.boolean().optional(),
    image: z.string().max(4_000).nullable().optional(),
    role: z.string().max(100).nullable().optional(),
    banned: z.boolean().nullable().optional(),
    banReason: z.string().max(2_000).nullable().optional(),
    banExpires: isoDate.nullable().optional(),
  }).strict()).max(100_000),
  credentialAccounts: z.array(z.object({
    sourceUserId: z.string().uuid(),
    accountId: z.string().max(320),
    passwordHash: z.string().min(1).max(4_096),
    createdAt: isoDate,
    updatedAt: isoDate,
  }).strict()).max(100_000).optional(),
  membershipPlans: z.array(z.object({
    code: z.string().min(1).max(100),
    displayName: z.string().max(300),
    description: z.string().max(10_000),
    monthlyPrice: z.number().finite().nullable(),
    yearlyPrice: z.number().finite().nullable(),
    currency: z.string().min(1).max(10),
    monthlyChatLimit: z.number().int(),
    monthlyPortfolioLimit: z.number().int(),
    monthlyDocumentLimit: z.number().int(),
    monthlyImageLimit: z.number().int(),
    monthlyResumeLimit: z.number().int().optional(),
    allowChatAccess: z.boolean().optional().default(true),
    allowPortfolioBuilder: z.boolean().optional().default(true),
    allowDocumentAnalysis: z.boolean().optional().default(true),
    allowImageGeneration: z.boolean().optional().default(true),
    allowFileUploads: z.boolean(),
    allowAdvancedModels: z.boolean(),
    allowAgentTools: z.boolean(),
    isActive: z.boolean(),
    createdAt: isoDate,
    updatedAt: isoDate,
  }).strict()).max(10_000).optional(),
  memberships: z.array(z.object({
    sourceUserId: z.string().uuid(),
    planCode: z.string().min(1).max(100),
    status: z.string().min(1).max(100),
    startsAt: isoDate,
    endsAt: isoDate.nullable(),
    billingInterval: z.string().min(1).max(40),
    razorpaySubscriptionId: z.string().max(255).nullable(),
    stripeCustomerId: z.string().max(255).nullable(),
    stripeSubscriptionId: z.string().max(255).nullable(),
    sourceUpdatedByUserId: z.string().uuid().nullable(),
    createdAt: isoDate,
    updatedAt: isoDate,
  }).strict()).max(100_000).optional(),
  membershipUsage: z.array(z.object({
    sourceUserId: z.string().uuid(),
    periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    metric: z.string().min(1).max(100),
    usageCount: z.number().int().nonnegative(),
    updatedAt: isoDate,
  }).strict()).max(1_000_000).optional(),
  razorpayPlanMappings: z.array(z.object({
    planCode: z.string().min(1).max(100),
    billingInterval: z.string().min(1).max(40),
    amountMinor: z.number().int().positive().refine(Number.isSafeInteger),
    currency: z.string().min(1).max(10),
    razorpayPlanId: z.string().min(1).max(255),
    createdAt: isoDate,
  }).strict()).max(100_000).optional(),
  portfolioTemplates: z.array(z.object({
    code: z.string().min(1).max(100),
    name: z.string().max(300),
    description: z.string().max(10_000),
    layout: z.enum(['editorial', 'modern', 'minimal']),
    isActive: z.boolean(),
    createdAt: isoDate,
    updatedAt: isoDate,
  }).strict()).max(10_000).optional(),
  membershipPlanPortfolioTemplates: z.array(z.object({
    planCode: z.string().min(1).max(100),
    templateCode: z.string().min(1).max(100),
    createdAt: isoDate,
  }).strict()).max(100_000).optional(),
  razorpayPayments: z.array(z.object({
    sourceUserId: z.string().uuid(),
    razorpayPaymentId: z.string().min(1).max(200),
    razorpayEventId: z.string().max(200).nullable(),
    subscriptionId: z.string().min(1).max(200),
    amountMinor: z.number().int().positive().refine(Number.isSafeInteger),
    currency: z.string().regex(/^[A-Z]{3}$/),
    status: z.string().min(1).max(100),
    eventType: z.string().min(1).max(100),
    providerCreatedAt: isoDate.nullable(),
    createdAt: isoDate,
  }).strict()).max(1_000_000).optional(),
  profiles: z.array(z.object({
    sourceUserId: z.string().uuid(),
    phoneNumber: z.string().max(80),
    gender: z.string().max(80).nullable(),
    profileImagePath: z.string().max(2_000).nullable(),
    createdAt: isoDate,
    updatedAt: isoDate,
  }).strict()).max(100_000),
  conversations: z.array(z.object({
    sourceId: z.string().uuid(),
    sourceUserId: z.string().uuid(),
    title: z.string().max(2_000),
    createdAt: isoDate,
    updatedAt: isoDate,
    isPinned: z.boolean(),
  }).strict()).max(500_000),
  messages: z.array(z.object({
    sourceId: z.string().uuid(),
    sourceConversationId: z.string().uuid(),
    sourceUserId: z.string().uuid(),
    role: z.string().max(80),
    content: z.string().max(1_000_000),
    attachmentName: z.string().max(1_000).nullable(),
    createdAt: isoDate,
  }).strict()).max(1_000_000),
  activities: z.array(z.object({
    sourceId: z.string().uuid(),
    sourceUserId: z.string().uuid(),
    sourceConversationId: z.string().uuid().nullable(),
    sourceMessageId: z.string().uuid().nullable(),
    eventType: z.string().max(200),
    status: z.string().max(100),
    summary: z.string().max(10_000),
    details: z.record(z.string(), z.unknown()),
    createdAt: isoDate,
  }).strict()).max(1_000_000),
  shares: z.array(z.object({
    sourceConversationId: z.string().uuid(),
    sourceUserId: z.string().uuid(),
    title: z.string().max(2_000),
    messages: z.array(z.object({
      id: z.string().uuid(),
      role: z.enum(['user', 'assistant']),
      content: z.string().max(1_000_000),
      attachmentName: z.string().max(1_000).nullable(),
      createdAt: isoDate,
    }).strict()).max(1_000_000),
    createdAt: isoDate,
  }).strict()).max(500_000).optional(),
  uploads: z.array(z.object({
    sourceKey: z.string().min(1).max(4_096),
    access: z.enum(['public', 'private']),
    contentType: z.string().min(1).max(255),
    data: z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/).max(20_000_000),
  }).strict()).max(1_000).optional(),
  portfolios: z.array(z.object({
    sourceId: z.string().uuid(),
    sourceOwnerUserId: z.string().uuid().nullable(),
    slug: z.string().min(1).max(240).regex(/^[a-zA-Z0-9-]+$/),
    name: z.string().max(300),
    title: z.string().max(400),
    themeColor: z.string().max(80),
    portfolioTemplate: z.string().max(80).optional(),
    location: z.string().max(300).nullable(),
    summary: z.string().max(10_000),
    experience: z.array(z.object({ role: z.string(), company: z.string(), dates: z.string(), description: z.string() })).max(500),
    skills: z.array(z.string()).max(2_000),
    education: z.array(z.object({ degree: z.string(), school: z.string(), dates: z.string() })).max(500),
    highlights: z.array(z.object({ title: z.string(), evidence: z.string(), kind: z.enum(['highlight', 'resume-section', 'resume-source', 'contact']).optional() })).max(1_000),
    photoPath: z.string().max(4_000).nullable(),
    published: z.boolean(),
    createdAt: isoDate,
  }).strict()).max(500_000),
  resumes: z.array(z.object({
    sourceId: z.string().uuid(),
    sourceOwnerUserId: z.string().uuid(),
    sourceCreatedByUserId: z.string().uuid(),
    title: z.string().max(300),
    content: resumeContentSchema,
    jobDescription: z.string().max(12_000).nullable(),
    atsScore: z.number().int().nullable(),
    createdAt: isoDate,
    updatedAt: isoDate,
  }).strict()).max(100_000).optional(),
}).strict().superRefine((archive, context) => {
  const checkUnique = (values: string[], label: string) => {
    const seen = new Set<string>()
    for (const value of values) {
      if (seen.has(value)) {
        context.addIssue({ code: 'custom', message: `Duplicate ${label} in archive.` })
        return
      }
      seen.add(value)
    }
  }

  checkUnique(archive.accounts.map((item) => item.sourceUserId), 'account ID')
  checkUnique(archive.accounts.map((item) => item.email.trim().toLowerCase()), 'account email')
  checkUnique((archive.credentialAccounts ?? []).map((item) => `${item.sourceUserId}:${item.accountId}`), 'credential account')
  checkUnique(archive.profiles.map((item) => item.sourceUserId), 'profile account ID')
  checkUnique(archive.conversations.map((item) => item.sourceId), 'conversation ID')
  checkUnique(archive.messages.map((item) => item.sourceId), 'message ID')
  checkUnique(archive.activities.map((item) => item.sourceId), 'activity ID')
  checkUnique(archive.shares?.map((item) => item.sourceConversationId) ?? [], 'shared conversation ID')
  checkUnique(archive.uploads?.map((item) => item.sourceKey) ?? [], 'uploaded file key')
  checkUnique(archive.portfolios.map((item) => item.sourceId), 'portfolio ID')
  checkUnique(archive.resumes?.map((item) => item.sourceId) ?? [], 'resume ID')
  checkUnique(archive.portfolioTemplates?.map((item) => item.code) ?? [], 'portfolio template code')
  checkUnique(archive.membershipPlanPortfolioTemplates?.map((item) => `${item.planCode}:${item.templateCode}`) ?? [], 'membership plan template mapping')
  checkUnique(archive.razorpayPayments?.map((item) => item.razorpayPaymentId) ?? [], 'Razorpay payment ID')
  checkUnique(archive.razorpayPayments?.map((item) => item.razorpayEventId).filter((item): item is string => Boolean(item)) ?? [], 'Razorpay event ID')
  checkUnique(archive.membershipPlans?.map((item) => item.code) ?? [], 'membership plan code')
  checkUnique(archive.memberships?.map((item) => item.sourceUserId) ?? [], 'membership user ID')
  checkUnique(
    archive.membershipUsage?.map((item) => `${item.sourceUserId}:${item.periodStart}:${item.metric}`) ?? [],
    'membership usage key',
  )
  checkUnique(
    archive.razorpayPlanMappings?.map((item) => `${item.planCode}:${item.billingInterval}:${item.amountMinor}:${item.currency}`) ?? [],
    'Razorpay plan mapping',
  )

  const encodedUploadBytes = archive.uploads?.reduce((total, upload) => total + upload.data.length, 0) ?? 0
  if (encodedUploadBytes > 60_000_000) {
    context.addIssue({ code: 'custom', message: 'Uploaded files exceed the archive size limit.' })
  }
})

const envelopeSchema = z.object({
  format: z.literal('infinity-coders-encrypted-backup'),
  version: z.literal(1),
  cipher: z.literal('aes-256-gcm'),
  kdf: z.literal('scrypt'),
  compression: z.literal('gzip'),
  salt: z.string().regex(/^[A-Za-z0-9+/]+=*$/).max(64),
  nonce: z.string().regex(/^[A-Za-z0-9+/]+=*$/).max(64),
  tag: z.string().regex(/^[A-Za-z0-9+/]+=*$/).max(64),
  ciphertext: z.string().min(1).max(90_000_000),
}).strict()

export type DataBackupArchive = z.infer<typeof archiveSchema>
export const MAX_DATA_BACKUP_BYTES = maxArchiveBytes

function deriveKey(passphrase: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(passphrase, salt, 32, { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error)
      else resolve(key as Buffer)
    })
  })
}

function gzip(input: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    gzipCallback(input, (error, result) => error ? reject(error) : resolve(result))
  })
}

function gunzip(input: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    gunzipCallback(input, { maxOutputLength: maxUncompressedBytes }, (error, result) => error ? reject(error) : resolve(result))
  })
}

export async function encryptDataBackup(archive: DataBackupArchive, passphrase: string) {
  const validArchive = archiveSchema.parse(archive)
  const plaintext = Buffer.from(JSON.stringify(validArchive), 'utf8')
  if (plaintext.byteLength > maxUncompressedBytes) throw new Error('Backup is too large to encrypt.')

  const compressed = await gzip(plaintext)
  const salt = randomBytes(16)
  const nonce = randomBytes(12)
  const key = await deriveKey(passphrase, salt)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(aad)
  const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()])
  const envelope = {
    format: 'infinity-coders-encrypted-backup',
    version: 1,
    cipher: 'aes-256-gcm',
    kdf: 'scrypt',
    compression: 'gzip',
    salt: salt.toString('base64'),
    nonce: nonce.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  }
  const serialized = JSON.stringify(envelope)
  if (Buffer.byteLength(serialized, 'utf8') > maxArchiveBytes) throw new Error('Encrypted backup exceeds the 64 MB limit.')
  return serialized
}

export async function decryptDataBackup(serialized: string, passphrase: string): Promise<DataBackupArchive> {
  if (Buffer.byteLength(serialized, 'utf8') > maxArchiveBytes) throw new Error('Backup is too large.')

  let parsed: unknown
  try {
    parsed = JSON.parse(serialized)
  } catch {
    throw new Error('Backup is not valid JSON.')
  }
  const envelope = envelopeSchema.parse(parsed)
  const salt = Buffer.from(envelope.salt, 'base64')
  const nonce = Buffer.from(envelope.nonce, 'base64')
  const tag = Buffer.from(envelope.tag, 'base64')
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64')
  if (salt.byteLength !== 16 || nonce.byteLength !== 12 || tag.byteLength !== 16 || ciphertext.byteLength === 0) {
    throw new Error('Backup envelope is invalid.')
  }

  const key = await deriveKey(passphrase, salt)
  const decipher = createDecipheriv('aes-256-gcm', key, nonce)
  decipher.setAAD(aad)
  decipher.setAuthTag(tag)
  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  const plaintext = await gunzip(compressed)
  let content: unknown
  try {
    content = JSON.parse(plaintext.toString('utf8'))
  } catch {
    throw new Error('Backup contents are invalid.')
  }
  return archiveSchema.parse(content)
}
