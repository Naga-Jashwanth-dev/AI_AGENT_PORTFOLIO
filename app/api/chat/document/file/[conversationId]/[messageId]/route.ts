import { get } from '@vercel/blob'
import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { chatConversations, chatMessages } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuid = z.string().uuid()

export async function GET(_request: Request, { params }: { params: Promise<{ conversationId: string; messageId: string }> }) {
  const { conversationId, messageId } = await params
  if (!uuid.safeParse(conversationId).success || !uuid.safeParse(messageId).success) {
    return new NextResponse('Document not found.', { status: 404 })
  }

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return new NextResponse('Sign in to download this document.', { status: 401 })
  }

  const [message] = await db.select({ content: chatMessages.content })
    .from(chatMessages)
    .innerJoin(chatConversations, eq(chatMessages.conversationId, chatConversations.id))
    .where(and(
      eq(chatMessages.id, messageId),
      eq(chatMessages.conversationId, conversationId),
      eq(chatMessages.userId, current.account.id),
      eq(chatConversations.userId, current.account.id),
      eq(chatMessages.role, 'assistant'),
    )).limit(1)

  const expectedLink = `/api/chat/document/file/${conversationId}/${messageId}`
  const match = message?.content.match(/\[(?:Open|Download) ([a-z0-9][a-z0-9-]{0,63}\.(?:pdf|txt|docx|xlsx|pptx))\]\(([^)]+)\)/)
  if (!match || match[2] !== expectedLink) return new NextResponse('Document not found.', { status: 404 })

  const filename = match[1]
  try {
    const blob = await get(`ai-chat-documents/${current.account.id}/${conversationId}/${messageId}/${filename}`, { access: 'private' })
    if (!blob || blob.statusCode !== 200) return new NextResponse('Document not found.', { status: 404 })
    return new NextResponse(blob.stream, {
      headers: {
        'Content-Type': blob.blob.contentType,
        'Content-Disposition': `${filename.endsWith('.pdf') ? 'inline' : 'attachment'}; filename="${filename}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('Private document download failed:', { name: error instanceof Error ? error.name : 'UnknownError' })
    return new NextResponse('The document could not be downloaded. Please try again.', { status: 502 })
  }
}
