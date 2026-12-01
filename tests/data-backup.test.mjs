import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decryptDataBackup, encryptDataBackup } from '../lib/data-backup.ts'
import { getTableConfig } from 'drizzle-orm/pg-core'
import { razorpayPayments } from '../lib/db/schema.ts'

const timestamp = '2026-11-26T12:00:00.000Z'
const userId = '00000000-0000-4000-8000-000000000001'

function createArchive(includeBilling = true) {
  const archive = {
    format: 'infinity-coders-data-backup',
    version: 1,
    createdAt: timestamp,
    accounts: [{
      sourceUserId: userId,
      email: 'admin@example.com',
      name: 'Workspace Admin',
      createdAt: timestamp,
      updatedAt: timestamp,
      emailVerified: true,
      role: 'admin',
    }],
    credentialAccounts: [{
      sourceUserId: userId,
      accountId: userId,
      passwordHash: 'stored-password-hash',
      createdAt: timestamp,
      updatedAt: timestamp,
    }],
    profiles: [],
    conversations: [],
    messages: [],
    activities: [],
    portfolios: [],
    resumes: [],
  }

  if (includeBilling) {
    Object.assign(archive, {
      membershipPlans: [{
        code: 'pro',
        displayName: 'Pro',
        description: 'Pro plan',
        monthlyPrice: 199,
        yearlyPrice: 1990,
        currency: 'INR',
        monthlyChatLimit: 100,
        monthlyPortfolioLimit: 10,
        monthlyDocumentLimit: 20,
        monthlyImageLimit: 20,
        monthlyResumeLimit: 10,
        allowChatAccess: true,
        allowPortfolioBuilder: true,
        allowDocumentAnalysis: true,
        allowImageGeneration: true,
        allowFileUploads: true,
        allowAdvancedModels: true,
        allowAgentTools: true,
        isActive: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      }],
      memberships: [{
        sourceUserId: userId,
        planCode: 'pro',
        status: 'active',
        startsAt: timestamp,
        endsAt: null,
        billingInterval: 'monthly',
        razorpaySubscriptionId: 'sub_example',
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        sourceUpdatedByUserId: userId,
        createdAt: timestamp,
        updatedAt: timestamp,
      }],
      membershipUsage: [{
        sourceUserId: userId,
        periodStart: '2026-11-01',
        metric: 'chat',
        usageCount: 3,
        updatedAt: timestamp,
      }],
      razorpayPlanMappings: [{
        planCode: 'pro',
        billingInterval: 'monthly',
        amountMinor: 19900,
        currency: 'INR',
        razorpayPlanId: 'plan_example',
        createdAt: timestamp,
      }],
    })
  }

  return archive
}

test('encrypted backups preserve password hashes and billing data without exposing them', async () => {
  const archive = createArchive()
  const passphrase = 'a strong backup passphrase'
  const encrypted = await encryptDataBackup(archive, passphrase)

  assert.equal(encrypted.includes('stored-password-hash'), false)
  assert.deepEqual(await decryptDataBackup(encrypted, passphrase), archive)
})

test('encrypted backups preserve resume content and ownership', async () => {
  const archive = createArchive()
  archive.resumes = [{
    sourceId: '00000000-0000-4000-8000-000000000002',
    sourceOwnerUserId: userId,
    sourceCreatedByUserId: userId,
    title: 'Senior Engineer Resume',
    content: { fullName: 'Workspace Admin', headline: 'Senior Engineer' },
    jobDescription: 'Build dependable software',
    atsScore: 87,
    createdAt: timestamp,
    updatedAt: timestamp,
  }]

  const encrypted = await encryptDataBackup(archive, 'a strong backup passphrase')
  const restored = await decryptDataBackup(encrypted, 'a strong backup passphrase')

  assert.equal(restored.resumes?.[0].sourceOwnerUserId, userId)
  assert.equal(restored.resumes?.[0].content.fullName, 'Workspace Admin')
  assert.equal(restored.resumes?.[0].content.headline, 'Senior Engineer')
  assert.equal(restored.resumes?.[0].atsScore, 87)
})

test('legacy version-one backups without billing fields remain restorable', async () => {
  const archive = createArchive(false)
  const encrypted = await encryptDataBackup(archive, 'a strong backup passphrase')

  assert.deepEqual(await decryptDataBackup(encrypted, 'a strong backup passphrase'), archive)
})

test('version-two archives preserve payment history and omitted portfolio configuration', async () => {
  const archive = createArchive()
  archive.version = 2
  archive.portfolioTemplates = [{
    code: 'editorial',
    name: 'Editorial',
    description: 'Editorial layout',
    layout: 'editorial',
    isActive: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  }]
  archive.membershipPlanPortfolioTemplates = [{ planCode: 'pro', templateCode: 'editorial', createdAt: timestamp }]
  archive.razorpayPayments = [{
    sourceUserId: userId,
    razorpayPaymentId: 'pay_123',
    razorpayEventId: 'evt_123',
    subscriptionId: 'sub_example',
    amountMinor: 19900,
    currency: 'INR',
    status: 'captured',
    eventType: 'subscription.charged',
    providerCreatedAt: timestamp,
    createdAt: timestamp,
  }]

  const encrypted = await encryptDataBackup(archive, 'a strong backup passphrase')
  assert.equal(encrypted.includes('pay_123'), false)
  assert.equal(encrypted.includes('RAZORPAY_KEY_SECRET'), false)
  assert.deepEqual(await decryptDataBackup(encrypted, 'a strong backup passphrase'), archive)
})

test('payment ledger has unique provider payment and event IDs for retry-safe inserts', () => {
  const columns = getTableConfig(razorpayPayments).columns
  assert.equal(columns.find((column) => column.name === 'razorpay_payment_id')?.isUnique, true)
  assert.equal(columns.find((column) => column.name === 'razorpay_event_id')?.isUnique, true)
})

test('payment backup records reject raw payloads and secret fields', async () => {
  const archive = createArchive()
  archive.version = 2
  archive.razorpayPayments = [{
    sourceUserId: userId,
    razorpayPaymentId: 'pay_123',
    razorpayEventId: null,
    subscriptionId: 'sub_example',
    amountMinor: 19900,
    currency: 'INR',
    status: 'captured',
    eventType: 'subscription.charged',
    providerCreatedAt: null,
    createdAt: timestamp,
    rawPayload: { razorpay_key_secret: 'must-not-be-stored' },
  }]
  await assert.rejects(() => encryptDataBackup(archive, 'a strong backup passphrase'))
})

test('encrypted backups reject an incorrect passphrase', async () => {
  const encrypted = await encryptDataBackup(createArchive(), 'a strong backup passphrase')

  await assert.rejects(() => decryptDataBackup(encrypted, 'a different backup passphrase'))
})
