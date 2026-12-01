import { and, asc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import { authUsers, chatConversations, chatMessages } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ conversationId: string }> }) {
  const { authenticated, account } = await getCurrentAccount()
  if (!authenticated) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  if (!canAccessAdmin(account)) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })

  const { conversationId } = await params
  if (!z.string().uuid().safeParse(conversationId).success) {
    return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })
  }

  try {
    const [conversation] = await db
      .select({
        id: chatConversations.id,
        title: chatConversations.title,
        createdAt: chatConversations.createdAt,
        updatedAt: chatConversations.updatedAt,
        ownerName: authUsers.name,
        ownerEmail: authUsers.email,
        userId: chatConversations.userId,
      })
      .from(chatConversations)
      .leftJoin(authUsers, eq(chatConversations.userId, authUsers.id))
      .where(eq(chatConversations.id, conversationId))
      .limit(1)
    if (!conversation) return NextResponse.json({ error: 'This conversation is not available.' }, { status: 404 })

    const messages = await db
      .select({ id: chatMessages.id, role: chatMessages.role, content: chatMessages.content, attachmentName: chatMessages.attachmentName, createdAt: chatMessages.createdAt })
      .from(chatMessages)
      .where(and(eq(chatMessages.conversationId, conversationId), eq(chatMessages.userId, conversation.userId)))
      .orderBy(asc(chatMessages.createdAt))

    const conversationDetails = {
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      ownerName: conversation.ownerName,
      ownerEmail: conversation.ownerEmail,
    }
    return NextResponse.json({ conversation: conversationDetails, messages })
  } catch (error) {
    console.error('Administrator chat detail could not be loaded:', error)
    return NextResponse.json({ error: 'Conversation details could not be loaded. Please try again.' }, { status: 500 })
  }
}
