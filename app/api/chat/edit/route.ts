import { NextResponse } from 'next/server'
import { z } from 'zod'
import { POST as handleChatPost } from '../route'

const editRequestSchema = z.object({
  conversationId: z.string().uuid(),
  editMessageId: z.string().uuid(),
}).passthrough()

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.clone().json()
  } catch {
    return handleChatPost(request)
  }

  if (!editRequestSchema.safeParse(body).success) {
    return NextResponse.json({ error: 'Editing requires a valid conversation and message.' }, { status: 400 })
  }

  return handleChatPost(request)
}
