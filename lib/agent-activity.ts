import { db } from '@/lib/db'
import { agentActivity } from '@/lib/db/schema'

type RecordAgentActivityInput = {
  userId: string
  eventType: string
  summary: string
  status?: string
  conversationId?: string | null
  messageId?: string | null
  details?: Record<string, unknown>
}

export async function recordAgentActivity({
  userId,
  eventType,
  summary,
  status = 'completed',
  conversationId,
  messageId,
  details = {},
}: RecordAgentActivityInput) {
  try {
    await db.insert(agentActivity).values({
      userId,
      eventType: eventType.slice(0, 100),
      status: status.slice(0, 40),
      summary: summary.trim().slice(0, 2_000) || eventType,
      conversationId: conversationId ?? null,
      messageId: messageId ?? null,
      details,
    })
  } catch (error) {
    console.error('Agent activity could not be saved:', {
      eventType,
      errorName: error instanceof Error ? error.name : 'UnknownError',
    })
  }
}
