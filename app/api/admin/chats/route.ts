import { and, count, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import { authUsers, chatConversations, chatMessages } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { authenticated, account } = await getCurrentAccount()
  if (!authenticated) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  if (!canAccessAdmin(account)) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })

  try {
    const conversations = await db
      .select({
        id: chatConversations.id,
        title: chatConversations.title,
        createdAt: chatConversations.createdAt,
        updatedAt: chatConversations.updatedAt,
        userId: chatConversations.userId,
        ownerName: authUsers.name,
        ownerEmail: authUsers.email,
        messageCount: count(chatMessages.id),
      })
      .from(chatConversations)
      .leftJoin(authUsers, eq(chatConversations.userId, authUsers.id))
      .leftJoin(chatMessages, and(
        eq(chatMessages.conversationId, chatConversations.id),
        eq(chatMessages.userId, chatConversations.userId),
      ))
      .groupBy(
        chatConversations.id,
        chatConversations.title,
        chatConversations.createdAt,
        chatConversations.updatedAt,
        chatConversations.userId,
        authUsers.name,
        authUsers.email,
      )
      .orderBy(desc(chatConversations.updatedAt))

    return NextResponse.json({ conversations })
  } catch (error) {
    console.error('Administrator chat history could not be loaded:', error)
    return NextResponse.json({ error: 'Chat history could not be loaded. Please try again.' }, { status: 500 })
  }
}
