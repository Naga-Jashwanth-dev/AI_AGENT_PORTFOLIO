import { randomBytes } from 'node:crypto'
import { and, asc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { chatConversations, chatMessages, chatShares } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).origin === new URL(request.url).origin
  } catch {
    return false
  }
}

async function getOwnedConversation(conversationId: string, userId: string) {
  const [conversation] = await db
    .select({ id: chatConversations.id, title: chatConversations.title })
    .from(chatConversations)
    .where(and(eq(chatConversations.id, conversationId), eq(chatConversations.userId, userId)))
    .limit(1)
  return conversation
}

export async function POST(request: Request, { params }: { params: Promise<{ conversationId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to share a conversation.' }, { status: 401 })
  }

  const { conversationId } = await params
  if (!z.string().uuid().safeParse(conversationId).success) {
    return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })
  }

  const conversation = await getOwnedConversation(conversationId, current.account.id)
  if (!conversation) return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })

  const rows = await db
    .select({ id: chatMessages.id, role: chatMessages.role, content: chatMessages.content, attachmentName: chatMessages.attachmentName, createdAt: chatMessages.createdAt })
    .from(chatMessages)
    .where(and(eq(chatMessages.conversationId, conversationId), eq(chatMessages.userId, current.account.id)))
    .orderBy(asc(chatMessages.createdAt))

  const messages = rows
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map((message) => ({
      id: message.id,
      role: message.role as 'user' | 'assistant',
      content: message.content,
      attachmentName: message.attachmentName,
      createdAt: message.createdAt.toISOString(),
    }))

  if (!messages.length) return NextResponse.json({ error: 'There are no messages to share yet.' }, { status: 400 })

  const [share] = await db
    .insert(chatShares)
    .values({
      token: randomBytes(32).toString('hex'),
      conversationId,
      userId: current.account.id,
      title: conversation.title,
      messages,
    })
    .onConflictDoUpdate({
      target: chatShares.conversationId,
      set: { title: conversation.title, messages },
    })
    .returning({ token: chatShares.token })

  return NextResponse.json({ token: share.token })
}

export async function DELETE(request: Request, { params }: { params: Promise<{ conversationId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to manage shared conversations.' }, { status: 401 })
  }

  const { conversationId } = await params
  if (!z.string().uuid().safeParse(conversationId).success) {
    return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })
  }

  const [share] = await db
    .delete(chatShares)
    .where(and(eq(chatShares.conversationId, conversationId), eq(chatShares.userId, current.account.id)))
    .returning({ token: chatShares.token })

  if (!share) return NextResponse.json({ error: 'This conversation does not have an active share link.' }, { status: 404 })
  return NextResponse.json({ revoked: true })
}
