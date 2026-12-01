import { and, asc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { chatConversations, chatMessages, chatShares } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ conversationId: string }> }) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to view chat history.' }, { status: 401 })
  }

  const { conversationId } = await params
  if (!z.string().uuid().safeParse(conversationId).success) {
    return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })
  }

  const [conversation] = await db
    .select({ id: chatConversations.id, title: chatConversations.title })
    .from(chatConversations)
    .where(and(eq(chatConversations.id, conversationId), eq(chatConversations.userId, current.account.id)))
    .limit(1)
  if (!conversation) return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })

  const messages = await db
    .select({ id: chatMessages.id, role: chatMessages.role, content: chatMessages.content, attachmentName: chatMessages.attachmentName, createdAt: chatMessages.createdAt })
    .from(chatMessages)
    .where(and(eq(chatMessages.conversationId, conversationId), eq(chatMessages.userId, current.account.id)))
    .orderBy(asc(chatMessages.createdAt))

  return NextResponse.json({ conversation, messages })
}

export async function PATCH(request: Request, { params }: { params: Promise<{ conversationId: string }> }) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to update chat history.' }, { status: 401 })
  }

  const { conversationId } = await params
  if (!z.string().uuid().safeParse(conversationId).success) {
    return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Send a valid pin setting.' }, { status: 400 })
  }
  const parsed = z.object({ isPinned: z.boolean() }).strict().safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Send a valid pin setting.' }, { status: 400 })

  const [conversation] = await db
    .update(chatConversations)
    .set({ isPinned: parsed.data.isPinned })
    .where(and(eq(chatConversations.id, conversationId), eq(chatConversations.userId, current.account.id)))
    .returning({ id: chatConversations.id, isPinned: chatConversations.isPinned })
  if (!conversation) return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })

  return NextResponse.json({ conversation })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ conversationId: string }> }) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to delete chat history.' }, { status: 401 })
  }

  const { conversationId } = await params
  if (!z.string().uuid().safeParse(conversationId).success) {
    return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })
  }

  const deleted = await db.transaction(async (transaction) => {
    const [conversation] = await transaction
      .select({ id: chatConversations.id })
      .from(chatConversations)
      .where(and(eq(chatConversations.id, conversationId), eq(chatConversations.userId, current.account.id)))
      .limit(1)
    if (!conversation) return false

    await transaction
      .delete(chatShares)
      .where(and(eq(chatShares.conversationId, conversationId), eq(chatShares.userId, current.account.id)))
    await transaction
      .delete(chatMessages)
      .where(and(eq(chatMessages.conversationId, conversationId), eq(chatMessages.userId, current.account.id)))
    await transaction
      .delete(chatConversations)
      .where(and(eq(chatConversations.id, conversationId), eq(chatConversations.userId, current.account.id)))
    return true
  })
  if (!deleted) return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })

  return NextResponse.json({ deleted: true })
}
