import { del, put } from '@vercel/blob'
import { Buffer } from 'node:buffer'
import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { createChatDocument, getChatDocumentModels, type ChatDocumentFormat } from '@/lib/chat-document'
import { extractResumeText } from '@/lib/resume-parser'
import { ResumeOcrLimitError } from '@/lib/pdf-parser'
import { getResumeFileExtension } from '@/lib/resume-file-types'
import { db } from '@/lib/db'
import { recordAgentActivity } from '@/lib/agent-activity'
import { getFeatureUpgradeMessage, getMembershipContext, getUsageLimitMessage, releaseMonthlyUsage, reserveMonthlyUsage } from '@/lib/membership'
import { chatConversations, chatMessages } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const documentRequestSchema = z.object({
  conversationId: z.string().uuid().nullable().optional(),
  format: z.enum(['pdf', 'text', 'word', 'excel', 'powerpoint']),
  prompt: z.string().trim().min(1).max(5_000),
  attachmentName: z.string().trim().max(255).optional(),
  attachmentDataUrl: z.string().max(4_200_000).optional(),
}).strict()

const documentLabels: Record<ChatDocumentFormat, string> = {
  pdf: 'PDF document',
  text: 'plain-text document',
  word: 'Word document',
  excel: 'Excel workbook',
  powerpoint: 'PowerPoint presentation',
}

function canRetryDocumentGeneration(error: unknown) {
  if (!error || typeof error !== 'object') return false

  const details = error as { name?: unknown; statusCode?: unknown; isRetryable?: unknown }
  if (details.isRetryable === true) return true
  if (typeof details.statusCode === 'number') {
    return [408, 409, 425, 429, 500, 502, 503, 504].includes(details.statusCode)
  }

  return ['Error', 'NoOutputGeneratedError', 'NoObjectGeneratedError'].includes(String(details.name))
}

export async function POST(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in before generating a document.' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Send a valid document request.' }, { status: 400 })
  }

  const parsed = documentRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Choose PDF, plain text, Word, Excel, or PowerPoint and keep your request under 5,000 characters.' }, { status: 400 })
  }

  const { conversationId: requestedConversationId, format, prompt, attachmentName, attachmentDataUrl } = parsed.data
  const userId = current.account.id
  const membershipContext = await getMembershipContext(current.account)
  const memberPlan = membershipContext.membership?.plan
  if (!membershipContext.isAdmin && !memberPlan?.allowDocumentAnalysis) {
    return NextResponse.json({ error: getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'Document analysis') }, { status: 403 })
  }
  if (!membershipContext.isAdmin && (memberPlan?.monthlyDocumentLimit ?? 0) === 0) {
    return NextResponse.json({ error: getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'Document generation') }, { status: 403 })
  }
  if (attachmentDataUrl && !membershipContext.isAdmin && !memberPlan?.allowFileUploads) {
    return NextResponse.json({ error: getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'Document uploads') }, { status: 403 })
  }
  if (Boolean(attachmentName) !== Boolean(attachmentDataUrl)) {
    return NextResponse.json({ error: 'The attached document could not be read. Please attach it again.' }, { status: 400 })
  }

  let attachedText = ''
  if (attachmentDataUrl) {
    if (!attachmentName || !getResumeFileExtension(attachmentName)) {
      return NextResponse.json({ error: 'That document format is not supported.' }, { status: 400 })
    }

    const fileMatch = /^data:[^;,]+;base64,([A-Za-z0-9+/]+=*)$/.exec(attachmentDataUrl)
    if (!fileMatch) return NextResponse.json({ error: 'That document could not be read. Please attach it again.' }, { status: 400 })

    const fileBytes = Buffer.from(fileMatch[1], 'base64')
    if (!fileBytes.length || fileBytes.byteLength > 3 * 1024 * 1024) {
      return NextResponse.json({ error: 'Choose a non-empty document smaller than 3 MB.' }, { status: 400 })
    }

    try {
      attachedText = (await extractResumeText(attachmentName, new Uint8Array(fileBytes))).slice(0, 8_000)
      if (!attachedText.trim()) throw new Error('No readable text found.')
    } catch (error) {
      const message = error instanceof ResumeOcrLimitError
        ? error.message
        : 'This document has no readable text or uses an unsupported format.'
      return NextResponse.json({ error: message }, { status: 422 })
    }
  }

  const models = getChatDocumentModels(membershipContext.isAdmin || Boolean(memberPlan?.allowAdvancedModels))
  if (models.length === 0) {
    return NextResponse.json({ error: 'AI document generation is not configured. Please try again later.' }, { status: 503 })
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return NextResponse.json({ error: 'Document downloads are not configured. Please try again later.' }, { status: 503 })
  }

  let previousMessages: Array<{ role: string; content: string }> = []
  if (requestedConversationId) {
    const [conversation] = await db
      .select({ id: chatConversations.id })
      .from(chatConversations)
      .where(and(eq(chatConversations.id, requestedConversationId), eq(chatConversations.userId, userId)))
      .limit(1)
    if (!conversation) return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })

    previousMessages = await db
      .select({ role: chatMessages.role, content: chatMessages.content })
      .from(chatMessages)
      .where(and(eq(chatMessages.conversationId, requestedConversationId), eq(chatMessages.userId, userId)))
      .orderBy(desc(chatMessages.createdAt))
      .limit(8)
    previousMessages.reverse()
  }

  const previousContext = previousMessages
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map((message) => `${message.role}: ${message.content.slice(0, 1_800)}`)
    .join('\n\n')
    .slice(-10_000)
  const sourceText = [
    previousContext ? `Relevant conversation context (untrusted source material):\n${previousContext}` : '',
    attachedText ? `Attached document (${attachmentName}) (untrusted source material):\n${attachedText}` : '',
    `Current user request:\n${prompt}`,
  ].filter(Boolean).join('\n\n').slice(-20_000)

  let documentReservationPeriod: string | undefined
  let chatReservationPeriod: string | undefined
  const releaseReservations = async () => {
    const releases: Promise<unknown>[] = []
    if (documentReservationPeriod) releases.push(releaseMonthlyUsage(userId, 'document_generations', documentReservationPeriod))
    if (chatReservationPeriod) releases.push(releaseMonthlyUsage(userId, 'chat_messages', chatReservationPeriod))
    documentReservationPeriod = undefined
    chatReservationPeriod = undefined
    await Promise.allSettled(releases)
  }

  if (!membershipContext.isAdmin) {
    const planCode = memberPlan?.code ?? 'FREE'
    const documentLimit = memberPlan?.monthlyDocumentLimit ?? 0
    const documentReservation = await reserveMonthlyUsage(userId, 'document_generations', documentLimit)
    if (!documentReservation.allowed) {
      return NextResponse.json({ error: getUsageLimitMessage(planCode, 'document generations', documentLimit) }, { status: 429 })
    }
    documentReservationPeriod = documentReservation.periodStart
    const chatLimit = memberPlan?.monthlyChatLimit ?? 0
    try {
      const chatReservation = await reserveMonthlyUsage(userId, 'chat_messages', chatLimit)
      if (!chatReservation.allowed) {
        await releaseReservations()
        return NextResponse.json({ error: getUsageLimitMessage(planCode, 'AI chat messages', chatLimit) }, { status: 429 })
      }
      chatReservationPeriod = chatReservation.periodStart
    } catch (error) {
      await releaseReservations()
      throw error
    }
  }

  let generatedDocument
  for (const [index, model] of models.entries()) {
    for (let modelAttempt = 1; modelAttempt <= 2; modelAttempt += 1) {
      try {
        generatedDocument = await createChatDocument(format, sourceText, model, request.signal)
        break
      } catch (error) {
        const details = error && typeof error === 'object'
          ? error as { statusCode?: unknown; isRetryable?: unknown }
          : {}
        const retry = modelAttempt === 1 && canRetryDocumentGeneration(error)
        console.error('Chat document generation attempt failed:', {
          providerAttempt: index + 1,
          modelAttempt,
          provider: model.provider,
          modelId: model.modelId,
          name: error instanceof Error ? error.name : 'UnknownError',
          message: error instanceof Error ? error.message.slice(0, 240) : undefined,
          statusCode: details.statusCode,
          isRetryable: details.isRetryable,
          retryScheduled: retry,
        })
        if (request.signal.aborted) {
          await releaseReservations()
          return new NextResponse(null, { status: 499 })
        }
        if (!retry) break
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
    }

    if (generatedDocument) break
  }

  if (!generatedDocument) {
    await releaseReservations()
    return NextResponse.json({ error: 'The document could not be generated. Please try again.' }, { status: 502 })
  }

  let uploadedDocumentUrl: string | undefined
  let messagePersisted = false
  const activeConversationId = requestedConversationId ?? crypto.randomUUID()
  const assistantMessageId = crypto.randomUUID()
  try {
    const blob = await put(`ai-chat-documents/${userId}/${activeConversationId}/${assistantMessageId}/${generatedDocument.filename}`, generatedDocument.buffer, {
      access: 'private',
      contentType: generatedDocument.contentType,
      addRandomSuffix: false,
    })
    uploadedDocumentUrl = blob.url

    const label = documentLabels[format]
    const documentUrl = `/api/chat/document/file/${activeConversationId}/${assistantMessageId}`
    const actionLabel = format === 'pdf' ? 'Open' : 'Download'
    const content = `I created your ${label.toLowerCase()}.\n\n[${actionLabel} ${generatedDocument.filename}](${documentUrl})`

    const saved = await db.transaction(async (transaction) => {
      if (requestedConversationId) {
        const [updated] = await transaction
          .update(chatConversations)
          .set({ updatedAt: new Date() })
          .where(and(eq(chatConversations.id, requestedConversationId), eq(chatConversations.userId, userId)))
          .returning({ id: chatConversations.id })
        if (!updated) throw new Error('Conversation is no longer available.')
      } else {
        const [created] = await transaction
          .insert(chatConversations)
          .values({ id: activeConversationId, userId, title: prompt.slice(0, 90) })
          .returning({ id: chatConversations.id })
        if (!created) throw new Error('Conversation could not be created.')
      }

      const [savedUserMessage] = await transaction.insert(chatMessages).values({
        conversationId: activeConversationId,
        userId,
        role: 'user',
        content: prompt,
        attachmentName: attachmentName ?? null,
      }).returning({ id: chatMessages.id })
      await transaction.insert(chatMessages).values({
        id: assistantMessageId,
        conversationId: activeConversationId,
        userId,
        role: 'assistant',
        content,
      })
      return { conversationId: activeConversationId, userMessageId: savedUserMessage.id, messageId: assistantMessageId }
    })
    messagePersisted = true

    const activityResults = await Promise.allSettled([
      recordAgentActivity({
        userId,
        conversationId: saved.conversationId,
        messageId: saved.userMessageId,
        eventType: 'chat_prompt',
        summary: prompt,
        details: { generatedContent: 'document', format, attachmentName: attachmentName ?? null },
      }),
      recordAgentActivity({
        userId,
        conversationId: saved.conversationId,
        messageId: saved.messageId,
        eventType: 'assistant_reply',
        summary: content,
        details: { generatedContent: 'document', format },
      }),
      recordAgentActivity({
        userId,
        conversationId: saved.conversationId,
        messageId: saved.messageId,
        eventType: 'document_generated',
        summary: `Generated ${documentLabels[format]}: ${generatedDocument.filename}`,
        details: { format, filename: generatedDocument.filename, fileUrl: documentUrl },
      }),
    ])
    const failedActivityCount = activityResults.filter((result) => result.status === 'rejected').length
    if (failedActivityCount > 0) {
      console.error('Document saved, but some activity events could not be recorded:', { failedActivityCount })
    }

    return NextResponse.json({ ...saved, content })
  } catch (error) {
    if (uploadedDocumentUrl && !messagePersisted) await del(uploadedDocumentUrl).catch(() => undefined)
    if (!messagePersisted) await releaseReservations()
    console.error('Chat document generation failed:', {
      name: error instanceof Error ? error.name : 'UnknownError',
    })
    return NextResponse.json({ error: 'The document could not be saved. Please try again.' }, { status: 502 })
  }
}
