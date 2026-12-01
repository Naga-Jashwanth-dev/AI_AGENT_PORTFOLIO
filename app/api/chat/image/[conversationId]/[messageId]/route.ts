import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { chatConversations, chatMessages } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const uuidSchema = z.string().uuid()
const maxImageBytes = 10 * 1024 * 1024

export async function GET(_request: Request, { params }: { params: Promise<{ conversationId: string; messageId: string }> }) {
  const values = await params
  if (!uuidSchema.safeParse(values.conversationId).success || !uuidSchema.safeParse(values.messageId).success) {
    return new NextResponse('Image not found.', { status: 404 })
  }

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return new NextResponse('Sign in to access this image.', { status: 401 })
  }

  const userId = current.account.id
  const [record] = await db
    .select({ content: chatMessages.content })
    .from(chatMessages)
    .innerJoin(chatConversations, eq(chatConversations.id, chatMessages.conversationId))
    .where(and(
      eq(chatMessages.id, values.messageId),
      eq(chatMessages.conversationId, values.conversationId),
      eq(chatMessages.role, 'assistant'),
      eq(chatMessages.userId, userId),
      eq(chatConversations.userId, userId),
    ))
    .limit(1)

  const imageMatch = record?.content.match(/!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/)
  if (!imageMatch) return new NextResponse('Image not found.', { status: 404 })

  let imageUrl: URL
  try {
    imageUrl = new URL(imageMatch[1])
  } catch {
    return new NextResponse('Image not found.', { status: 404 })
  }

  if (
    imageUrl.protocol !== 'https:'
    || !imageUrl.hostname.endsWith('.blob.vercel-storage.com')
    || !imageUrl.pathname.startsWith(`/ai-chat-images/${userId}/`)
    || !/\.(?:png|jpg)$/i.test(imageUrl.pathname)
  ) {
    return new NextResponse('Image not found.', { status: 404 })
  }

  try {
    const imageResponse = await fetch(imageUrl, { cache: 'no-store' })
    if (!imageResponse.ok) return new NextResponse('Image could not be downloaded.', { status: 502 })

    const contentType = imageResponse.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (contentType !== 'image/png' && contentType !== 'image/jpeg') {
      return new NextResponse('Image format is not supported.', { status: 502 })
    }

    const contentLength = Number(imageResponse.headers.get('content-length'))
    if (Number.isFinite(contentLength) && contentLength > maxImageBytes) {
      return new NextResponse('Image is too large to download.', { status: 413 })
    }

    const image = await imageResponse.arrayBuffer()
    if (!image.byteLength || image.byteLength > maxImageBytes) {
      return new NextResponse('Image is too large or empty.', { status: 502 })
    }

    const extension = contentType === 'image/jpeg' ? 'jpg' : 'png'
    return new NextResponse(image, {
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(image.byteLength),
        'Content-Disposition': `attachment; filename="ai-generated-image.${extension}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new NextResponse('Image could not be downloaded.', { status: 502 })
  }
}
