import { ApiError, fal } from '@fal-ai/client'
import { del, put } from '@vercel/blob'
import { Buffer } from 'node:buffer'
import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { recordAgentActivity } from '@/lib/agent-activity'
import { getFeatureUpgradeMessage, getMembershipContext, getUsageLimitMessage, releaseMonthlyUsage, reserveMonthlyUsage } from '@/lib/membership'
import { chatConversations, chatMessages } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const imageRequestSchema = z.object({
  conversationId: z.string().uuid().nullable().optional(),
  prompt: z.string().trim().min(1).max(5_000),
}).strict()

export async function POST(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in before generating an image.' }, { status: 401 })
  }

  const body = await request.json().catch(() => null)
  const parsed = imageRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter an image prompt under 5,000 characters.' }, { status: 400 })
  }

  const userId = current.account.id
  const membershipContext = await getMembershipContext(current.account)
  const memberPlan = membershipContext.membership?.plan
  const { conversationId: requestedConversationId, prompt } = parsed.data
  if (!membershipContext.isAdmin && !memberPlan?.allowImageGeneration) {
    return NextResponse.json({ error: getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'Image generation') }, { status: 403 })
  }
  if (!membershipContext.isAdmin && (memberPlan?.monthlyImageLimit ?? 0) === 0) {
    return NextResponse.json({ error: getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'Image generation') }, { status: 403 })
  }
  if (requestedConversationId) {
    const [conversation] = await db
      .select({ id: chatConversations.id })
      .from(chatConversations)
      .where(and(eq(chatConversations.id, requestedConversationId), eq(chatConversations.userId, userId)))
      .limit(1)
    if (!conversation) return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })
  }

  const falKey = process.env.FAL_KEY?.trim()
  if (!falKey) {
    return NextResponse.json({ error: 'Image generation is not configured. Check the Fal integration connection.' }, { status: 503 })
  }

  if (!membershipContext.isAdmin) {
    const planCode = memberPlan?.code ?? 'FREE'
    const imageLimit = memberPlan?.monthlyImageLimit ?? 0
    const imageReservation = await reserveMonthlyUsage(userId, 'image_generations', imageLimit)
    if (!imageReservation.allowed) {
      return NextResponse.json({ error: getUsageLimitMessage(planCode, 'image generations', imageLimit) }, { status: 429 })
    }
    const chatLimit = memberPlan?.monthlyChatLimit ?? 0
    const chatReservation = await reserveMonthlyUsage(userId, 'chat_messages', chatLimit)
    if (!chatReservation.allowed) {
      await releaseMonthlyUsage(userId, 'image_generations')
      return NextResponse.json({ error: getUsageLimitMessage(planCode, 'AI chat messages', chatLimit) }, { status: 429 })
    }
  }

  let uploadedImageUrl: string | undefined
  try {
    fal.config({ credentials: falKey })
    const result = await fal.subscribe('fal-ai/flux/schnell', {
      input: {
        prompt,
        image_size: 'square_hd',
        num_inference_steps: 4,
        num_images: 1,
        sync_mode: true,
      },
    })
    const generatedDataUrl = result.data.images?.[0]?.url
    if (typeof generatedDataUrl !== 'string' || generatedDataUrl.length > 14_000_000) {
      throw new Error('Fal returned an invalid or oversized image.')
    }
    const imageMatch = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(generatedDataUrl)
    if (!imageMatch) throw new Error('Fal returned an unsupported image format.')

    const mediaType = imageMatch[1]
    const imageBytes = Buffer.from(imageMatch[2], 'base64')
    if (!imageBytes.length || imageBytes.byteLength > 10 * 1024 * 1024) {
      throw new Error('Fal returned an empty or oversized image.')
    }
    const extension = mediaType === 'image/jpeg' ? 'jpg' : 'png'
    const blob = await put(`ai-chat-images/${userId}/${crypto.randomUUID()}.${extension}`, imageBytes, {
      access: 'public',
      contentType: mediaType,
      addRandomSuffix: false,
    })
    uploadedImageUrl = blob.url
    const content = `![AI-generated image](${blob.url})`

    const saved = await db.transaction(async (transaction) => {
      let conversationId = requestedConversationId
      if (conversationId) {
        const [updated] = await transaction
          .update(chatConversations)
          .set({ updatedAt: new Date() })
          .where(and(eq(chatConversations.id, conversationId), eq(chatConversations.userId, userId)))
          .returning({ id: chatConversations.id })
        if (!updated) throw new Error('Conversation is no longer available.')
      } else {
        const [created] = await transaction
          .insert(chatConversations)
          .values({ userId: userId, title: prompt.slice(0, 90) })
          .returning({ id: chatConversations.id })
        if (!created) throw new Error('Conversation could not be created.')
        conversationId = created.id
      }

      const [savedUserMessage] = await transaction.insert(chatMessages).values({
        conversationId,
        userId,
        role: 'user',
        content: prompt,
      }).returning({ id: chatMessages.id })
      const assistantMessageId = crypto.randomUUID()
      await transaction.insert(chatMessages).values({
        id: assistantMessageId,
        conversationId,
        userId,
        role: 'assistant',
        content,
      })
      return { conversationId, userMessageId: savedUserMessage.id, messageId: assistantMessageId }
    })

    await Promise.all([
      recordAgentActivity({
        userId,
        conversationId: saved.conversationId,
        messageId: saved.userMessageId,
        eventType: 'chat_prompt',
        summary: prompt,
        details: { generatedContent: 'image' },
      }),
      recordAgentActivity({
        userId,
        conversationId: saved.conversationId,
        messageId: saved.messageId,
        eventType: 'assistant_reply',
        summary: 'Generated an image in response to the prompt.',
        details: { generatedContent: 'image' },
      }),
      recordAgentActivity({
        userId,
        conversationId: saved.conversationId,
        messageId: saved.messageId,
        eventType: 'image_generated',
        summary: 'Generated an image.',
        details: { imageUrl: uploadedImageUrl },
      }),
    ])

    return NextResponse.json({ ...saved, content })
  } catch (error) {
    if (uploadedImageUrl) await del(uploadedImageUrl).catch(() => undefined)
    if (
      error instanceof ApiError
      && typeof error.body?.detail === 'string'
      && error.body.detail.toLowerCase().includes('exhausted balance')
    ) {
      return NextResponse.json(
        { error: 'Fal has no available balance. Add funds to the connected Fal account and try again.' },
        { status: 402 },
      )
    }
    console.error('Chat image generation failed:', {
      name: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message : 'Unknown error',
    })
    return NextResponse.json({ error: 'Image generation failed. Please try again.' }, { status: 502 })
  }
}
