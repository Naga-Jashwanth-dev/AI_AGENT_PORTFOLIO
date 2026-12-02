import { del, put } from '@vercel/blob'
import { and, desc, eq, lte } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { createChatDocument, getChatDocumentModels, type ChatDocumentFormat } from '@/lib/chat-document'
import { getFeatureUpgradeMessage, getMembershipContext, getUsageLimitMessage, releaseMonthlyUsage, reserveMonthlyUsage } from '@/lib/membership'
import { db } from '@/lib/db'
import { chatConversations, chatMessages } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const uuidSchema = z.string().uuid()
const documentFormats: Record<string, ChatDocumentFormat> = {
  pdf: 'pdf',
  txt: 'text',
  docx: 'word',
  xlsx: 'excel',
  pptx: 'powerpoint',
}
const documentLabels: Record<ChatDocumentFormat, string> = {
  pdf: 'PDF document',
  text: 'plain-text document',
  word: 'Word document',
  excel: 'Excel workbook',
  powerpoint: 'PowerPoint presentation',
}

function pageResponse(title: string, description: string, status: number, action?: { url: string; label: string }) {
  const actionMarkup = action
    ? `<form method="post" action="${action.url}"><button type="submit">${action.label}</button></form>`
    : '<a href="/login">Sign in</a>'

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0f14; color: #e8edf2; font: 16px/1.6 system-ui, sans-serif; }
      main { width: min(520px, calc(100% - 40px)); padding: 32px; border: 1px solid #27313d; border-radius: 20px; background: #111820; }
      h1 { margin: 0 0 12px; font-size: 24px; }
      p { color: #a9b6c4; }
      button, a { display: inline-flex; align-items: center; justify-content: center; margin-top: 12px; padding: 11px 16px; border: 0; border-radius: 10px; background: #60c9ee; color: #07131a; font: inherit; font-weight: 700; text-decoration: none; cursor: pointer; }
    </style>
  </head>
  <body>
    <main>
      <h1>${title}</h1>
      <p>${description}</p>
      ${actionMarkup}
    </main>
  </body>
</html>`

  return new NextResponse(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

async function getDocumentRecord(conversationId: string, messageId: string) {
  const [record] = await db
    .select({
      id: chatMessages.id,
      conversationId: chatMessages.conversationId,
      userId: chatMessages.userId,
      content: chatMessages.content,
      createdAt: chatMessages.createdAt,
    })
    .from(chatMessages)
    .innerJoin(chatConversations, eq(chatConversations.id, chatMessages.conversationId))
    .where(and(
      eq(chatMessages.id, messageId),
      eq(chatMessages.conversationId, conversationId),
      eq(chatMessages.role, 'assistant'),
      eq(chatMessages.userId, chatConversations.userId),
    ))
    .limit(1)

  if (!record) return null

  const urlMatch = record.content.match(/\]\((https:\/\/[^)\s]+)\)/)
  if (!urlMatch) return null

  try {
    const blobUrl = new URL(urlMatch[1])
    if (
      blobUrl.protocol !== 'https:'
      || !blobUrl.hostname.endsWith('.blob.vercel-storage.com')
      || !blobUrl.pathname.startsWith(`/ai-chat-documents/${record.userId}/`)
    ) return null

    const extension = blobUrl.pathname.toLowerCase().match(/\.(pdf|txt|docx|xlsx|pptx)$/)?.[1]
    const format = extension ? documentFormats[extension] : undefined
    if (!format) return null

    return { ...record, blobUrl, format }
  } catch {
    return null
  }
}

async function getBlobStatus(url: URL) {
  try {
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' })
    return response.status
  } catch {
    return 0
  }
}

async function loadParams(params: Promise<{ conversationId: string; messageId: string }>) {
  const values = await params
  if (!uuidSchema.safeParse(values.conversationId).success || !uuidSchema.safeParse(values.messageId).success) return null
  return values
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return false

  try {
    return new URL(origin).origin === new URL(request.url).origin
  } catch {
    return false
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ conversationId: string; messageId: string }> }) {
  const values = await loadParams(params)
  if (!values) return new NextResponse('Document not found.', { status: 404 })

  const record = await getDocumentRecord(values.conversationId, values.messageId)
  if (!record) return new NextResponse('Document not found.', { status: 404 })

  const blobStatus = await getBlobStatus(record.blobUrl)
  if (blobStatus >= 200 && blobStatus < 300) return NextResponse.redirect(record.blobUrl)
  if (blobStatus !== 404) return new NextResponse('The document could not be checked. Please try again.', { status: 502 })

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return pageResponse('Document unavailable', 'This saved file is missing. Sign in to the account that created it, then reopen this link to restore the document.', 401)
  }
  if (current.account.id !== record.userId) return new NextResponse('Document not found.', { status: 404 })

  return pageResponse(
    'Restore this document',
    'The saved file is missing, but it can be recreated from the original chat request.',
    200,
    { url: `/api/chat/document/${values.conversationId}/${values.messageId}`, label: 'Restore document' },
  )
}

export async function POST(request: Request, { params }: { params: Promise<{ conversationId: string; messageId: string }> }) {
  if (!isSameOrigin(request)) return new NextResponse('Request origin is not allowed.', { status: 403 })

  const values = await loadParams(params)
  if (!values) return new NextResponse('Document not found.', { status: 404 })

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return pageResponse('Sign in required', 'Sign in to the account that created this document, then reopen the link to restore it.', 401)
  }

  const record = await getDocumentRecord(values.conversationId, values.messageId)
  if (!record || record.userId !== current.account.id) return new NextResponse('Document not found.', { status: 404 })

  const blobStatus = await getBlobStatus(record.blobUrl)
  if (blobStatus >= 200 && blobStatus < 300) return NextResponse.redirect(record.blobUrl, 303)
  if (blobStatus !== 404) return new NextResponse('The document could not be checked. Please try again.', { status: 502 })
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return new NextResponse('Document downloads are not configured.', { status: 503 })
  }

  const messages = await db
    .select({ id: chatMessages.id, role: chatMessages.role, content: chatMessages.content, attachmentName: chatMessages.attachmentName, createdAt: chatMessages.createdAt })
    .from(chatMessages)
    .where(and(
      eq(chatMessages.conversationId, values.conversationId),
      eq(chatMessages.userId, record.userId),
      lte(chatMessages.createdAt, record.createdAt),
    ))
    .orderBy(desc(chatMessages.createdAt))
    .limit(40)
  messages.reverse()
  messages.sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime()
    || Number(right.role === 'user') - Number(left.role === 'user'))
  const assistantIndex = messages.findIndex((message) => message.id === record.id)
  const messagesBeforeDocument = assistantIndex >= 0 ? messages.slice(0, assistantIndex) : []
  let promptIndex = -1
  for (let index = messagesBeforeDocument.length - 1; index >= 0; index -= 1) {
    if (messagesBeforeDocument[index].role === 'user') {
      promptIndex = index
      break
    }
  }

  if (promptIndex < 0 || !messagesBeforeDocument[promptIndex].content.trim()) {
    return pageResponse('Cannot restore this document', 'The original chat request is unavailable. Ask the chatbot to create the document again.', 410)
  }
  if (messagesBeforeDocument[promptIndex].attachmentName) {
    return pageResponse('Source file needed', 'This document was based on an uploaded file. Return to the chat, attach the source again, and ask the chatbot to recreate it.', 409)
  }

  const prompt = messagesBeforeDocument[promptIndex].content.trim().slice(0, 5_000)
  const previousContext = messagesBeforeDocument
    .slice(Math.max(0, promptIndex - 8), promptIndex)
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map((message) => `${message.role}: ${message.content.slice(0, 1_800)}`)
    .join('\n\n')
    .slice(-10_000)
  const sourceText = [
    previousContext ? `Relevant conversation context (untrusted source material):\n${previousContext}` : '',
    `Current user request:\n${prompt}`,
  ].filter(Boolean).join('\n\n').slice(-20_000)
  const membershipContext = await getMembershipContext(current.account)
  const memberPlan = membershipContext.membership?.plan
  if (!membershipContext.isAdmin && !memberPlan?.allowDocumentAnalysis) {
    return new NextResponse(getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'Document analysis'), { status: 403 })
  }
  if (!membershipContext.isAdmin && (memberPlan?.monthlyDocumentLimit ?? 0) === 0) {
    return new NextResponse(getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'Document restoration'), { status: 403 })
  }

  const models = getChatDocumentModels(membershipContext.isAdmin || Boolean(memberPlan?.allowAdvancedModels))
  if (models.length === 0) return new NextResponse('Document generation is not configured.', { status: 503 })

  let documentReservationPeriod: string | undefined
  let chatReservationPeriod: string | undefined
  const releaseReservations = async () => {
    const releases: Promise<unknown>[] = []
    if (documentReservationPeriod) releases.push(releaseMonthlyUsage(current.account!.id, 'document_generations', documentReservationPeriod))
    if (chatReservationPeriod) releases.push(releaseMonthlyUsage(current.account!.id, 'chat_messages', chatReservationPeriod))
    documentReservationPeriod = undefined
    chatReservationPeriod = undefined
    await Promise.allSettled(releases)
  }

  if (!membershipContext.isAdmin) {
    const planCode = memberPlan?.code ?? 'FREE'
    const documentLimit = memberPlan?.monthlyDocumentLimit ?? 0
    const documentReservation = await reserveMonthlyUsage(current.account.id, 'document_generations', documentLimit)
    if (!documentReservation.allowed) {
      return new NextResponse(getUsageLimitMessage(planCode, 'document generations', documentLimit), { status: 429 })
    }
    documentReservationPeriod = documentReservation.periodStart
    const chatLimit = memberPlan?.monthlyChatLimit ?? 0
    try {
      const chatReservation = await reserveMonthlyUsage(current.account.id, 'chat_messages', chatLimit)
      if (!chatReservation.allowed) {
        await releaseReservations()
        return new NextResponse(getUsageLimitMessage(planCode, 'AI chat messages', chatLimit), { status: 429 })
      }
      chatReservationPeriod = chatReservation.periodStart
    } catch (error) {
      await releaseReservations()
      throw error
    }
  }

  let generatedDocument
  for (const [index, model] of models.entries()) {
    try {
      generatedDocument = await createChatDocument(record.format, sourceText, model, request.signal)
      break
    } catch (error) {
      console.error('Chat document recovery attempt failed:', {
        attempt: index + 1,
        name: error instanceof Error ? error.name : 'UnknownError',
      })
      if (request.signal.aborted) {
        await releaseReservations()
        return new NextResponse(null, { status: 499 })
      }
    }
  }
  if (!generatedDocument) {
    await releaseReservations()
    return new NextResponse('The document could not be restored. Please try again.', { status: 502 })
  }

  let uploadedDocumentUrl: string | undefined
  let replacementUrl: URL | undefined
  try {
    const blob = await put(`ai-chat-documents/${record.userId}/${record.conversationId}/${record.id}/${generatedDocument.filename}`, generatedDocument.buffer, {
      access: 'private',
      contentType: generatedDocument.contentType,
      addRandomSuffix: false,
    })
    uploadedDocumentUrl = blob.url

    const downloadUrl = `/api/chat/document/file/${record.conversationId}/${record.id}`
    const actionLabel = record.format === 'pdf' ? 'Open' : 'Download'
    const updatedContent = record.content.replace(
      /\[[^\]]+\]\(https:\/\/[^)\s]+\)/,
      `[${actionLabel} ${generatedDocument.filename}](${downloadUrl})`,
    )
    if (updatedContent === record.content) throw new Error('Stored document link could not be replaced.')

    const [updated] = await db
      .update(chatMessages)
      .set({ content: updatedContent })
      .where(and(
        eq(chatMessages.id, record.id),
        eq(chatMessages.conversationId, record.conversationId),
        eq(chatMessages.userId, record.userId),
        eq(chatMessages.role, 'assistant'),
        eq(chatMessages.content, record.content),
      ))
      .returning({ id: chatMessages.id })
    if (!updated) throw new Error('Stored document message could not be updated.')

    replacementUrl = new URL(downloadUrl, request.url)
    uploadedDocumentUrl = undefined
  } catch (error) {
    if (uploadedDocumentUrl) await del(uploadedDocumentUrl).catch(() => undefined)
    await releaseReservations()
    console.error('Chat document recovery failed:', {
      name: error instanceof Error ? error.name : 'UnknownError',
    })
    return new NextResponse('The document could not be restored. Please try again.', { status: 502 })
  }

  return NextResponse.redirect(replacementUrl!, 303)
}
