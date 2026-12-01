import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { getFeatureUpgradeMessage, getMembershipContext } from '@/lib/membership'
import { db } from '@/lib/db'
import { recordAgentActivity } from '@/lib/agent-activity'
import { chatMessages, portfolios } from '@/lib/db/schema'
import { appendPendingActionsMarker, parsePendingActionsMarker, type PendingChatAction } from '@/lib/chat-action-approval'
import { chatActionSchemas } from '@/lib/ai/chat-tools'
import { createGoogleCalendarEvent, getGoogleAccess, googleScopes, sendGoogleEmail } from '@/lib/google-connect'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const requestSchema = z.object({
  conversationId: z.string().uuid(),
  messageId: z.string().uuid(),
  actionId: z.string().uuid(),
  decision: z.enum(['approve', 'cancel']),
}).strict()

class ActionConflictError extends Error {}

function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).origin === new URL(request.url).origin
  } catch {
    return false
  }
}

function actionScopes(action: PendingChatAction) {
  if (action.type === 'send-email') return [googleScopes.gmailSend]
  if (action.type === 'create-calendar-event') return [googleScopes.calendarWrite]
  return []
}

function completeActionContent(content: string, messageId: string, actions: PendingChatAction[], note: string) {
  const completed = [content.trim(), note].filter(Boolean).join('\n\n')
  return appendPendingActionsMarker(completed, messageId, actions)
}

async function claimExternalAction(
  userId: string,
  message: { id: string; conversationId: string; content: string },
  parsedContent: string,
  messageId: string,
  actions: PendingChatAction[],
  action: PendingChatAction,
) {
  const nextActions = actions.map((candidate) => candidate.id === action.id ? { ...candidate, status: 'processing' as const } : candidate)
  const processingContent = appendPendingActionsMarker(parsedContent, messageId, nextActions)
  const [claimed] = await db
    .update(chatMessages)
    .set({ content: processingContent })
    .where(and(
      eq(chatMessages.id, message.id),
      eq(chatMessages.conversationId, message.conversationId),
      eq(chatMessages.userId, userId),
      eq(chatMessages.content, message.content),
    ))
    .returning({ id: chatMessages.id })
  if (!claimed) throw new ActionConflictError('This action is already being handled or has expired.')
  return processingContent
}

async function finishExternalAction(
  userId: string,
  message: { id: string; conversationId: string },
  processingContent: string,
  parsedContent: string,
  messageId: string,
  actions: PendingChatAction[],
  actionId: string,
  note: string,
) {
  const remainingActions = actions.filter((candidate) => candidate.id !== actionId)
  const content = completeActionContent(parsedContent, messageId, remainingActions, note)
  const [updated] = await db
    .update(chatMessages)
    .set({ content })
    .where(and(
      eq(chatMessages.id, message.id),
      eq(chatMessages.conversationId, message.conversationId),
      eq(chatMessages.userId, userId),
      eq(chatMessages.content, processingContent),
    ))
    .returning({ id: chatMessages.id })
  if (!updated) throw new ActionConflictError('The action result could not be saved. Check the connected account before retrying.')
  return content
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to approve chatbot actions.' }, { status: 401 })
  }

  const body = await request.json().catch(() => null)
  const parsedRequest = requestSchema.safeParse(body)
  if (!parsedRequest.success) return NextResponse.json({ error: 'This action request is invalid.' }, { status: 400 })

  const { conversationId, messageId, actionId, decision } = parsedRequest.data
  const userId = current.account.id
  const [message] = await db
    .select({ id: chatMessages.id, conversationId: chatMessages.conversationId, content: chatMessages.content })
    .from(chatMessages)
    .where(and(
      eq(chatMessages.id, messageId),
      eq(chatMessages.conversationId, conversationId),
      eq(chatMessages.userId, userId),
      eq(chatMessages.role, 'assistant'),
    ))
    .limit(1)
  if (!message) return NextResponse.json({ error: 'This action is no longer available.' }, { status: 404 })

  const marker = parsePendingActionsMarker(message.content)
  if (marker.messageId !== message.id) return NextResponse.json({ error: 'This action is no longer available.' }, { status: 404 })
  const action = marker.actions.find((candidate) => candidate.id === actionId)
  if (!action || action.status !== 'pending') return NextResponse.json({ error: 'This action has already been handled.' }, { status: 409 })
  if (action.expiresAt <= Date.now()) return NextResponse.json({ error: 'This approval expired. Ask the assistant to prepare the action again.' }, { status: 410 })

  if (decision === 'cancel') {
    const remainingActions = marker.actions.filter((candidate) => candidate.id !== actionId)
    const content = completeActionContent(marker.content, message.id, remainingActions, 'Cancelled. No changes were made.')
    const [updated] = await db
      .update(chatMessages)
      .set({ content })
      .where(and(eq(chatMessages.id, message.id), eq(chatMessages.userId, userId), eq(chatMessages.content, message.content)))
      .returning({ id: chatMessages.id })
    if (!updated) return NextResponse.json({ error: 'This action was already handled.' }, { status: 409 })
    await recordAgentActivity({
      userId,
      conversationId,
      messageId: message.id,
      eventType: 'agent_action_cancelled',
      status: 'cancelled',
      summary: `Cancelled ${action.type.replaceAll('-', ' ')} action.`,
      details: { actionType: action.type, decision },
    })
    return NextResponse.json({ messageId: message.id, content })
  }

  const membershipContext = await getMembershipContext(current.account)
  const memberPlan = membershipContext.membership?.plan
  if (!membershipContext.isAdmin && !memberPlan?.allowChatAccess) {
    return NextResponse.json({ error: getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'AI chat access') }, { status: 403 })
  }
  if (!membershipContext.isAdmin && !memberPlan?.allowAgentTools) {
    return NextResponse.json({ error: getFeatureUpgradeMessage(memberPlan?.code ?? 'FREE', 'Approving agent actions') }, { status: 403 })
  }

  if (action.type === 'portfolio-visibility') {
    const checked = chatActionSchemas.setPortfolioVisibility.safeParse({ portfolioId: action.portfolioId, published: action.published })
    if (!checked.success) return NextResponse.json({ error: 'This portfolio action is invalid.' }, { status: 400 })
    try {
      const content = await db.transaction(async (transaction) => {
        const remainingActions = marker.actions.filter((candidate) => candidate.id !== actionId)
        const processingActions = marker.actions.map((candidate) => candidate.id === actionId ? { ...candidate, status: 'processing' as const } : candidate)
        const processingContent = appendPendingActionsMarker(marker.content, message.id, processingActions)
        const [claimed] = await transaction
          .update(chatMessages)
          .set({ content: processingContent })
          .where(and(eq(chatMessages.id, message.id), eq(chatMessages.userId, userId), eq(chatMessages.content, message.content)))
          .returning({ id: chatMessages.id })
        if (!claimed) throw new ActionConflictError('This action was already handled.')

        const [portfolio] = await transaction
          .update(portfolios)
          .set({ published: checked.data.published })
          .where(and(eq(portfolios.id, checked.data.portfolioId), eq(portfolios.ownerUserId, userId)))
          .returning({ name: portfolios.name, title: portfolios.title })
        if (!portfolio) throw new ActionConflictError('This portfolio is no longer available.')

        const status = checked.data.published ? 'published' : 'unpublished'
        const finalContent = completeActionContent(marker.content, message.id, remainingActions, `Done: “${portfolio.name}” is now ${status}.`)
        await transaction.update(chatMessages).set({ content: finalContent }).where(eq(chatMessages.id, message.id))
        return finalContent
      })
      await recordAgentActivity({
        userId,
        conversationId,
        messageId: message.id,
        eventType: 'agent_action_completed',
        status: 'completed',
        summary: `Portfolio visibility set to ${checked.data.published ? 'public' : 'private'}.`,
        details: { actionType: action.type, portfolioId: checked.data.portfolioId, published: checked.data.published },
      })
      return NextResponse.json({ messageId: message.id, content })
    } catch (error) {
      if (error instanceof ActionConflictError) return NextResponse.json({ error: error.message }, { status: 409 })
      return NextResponse.json({ error: 'The portfolio could not be updated.' }, { status: 500 })
    }
  }

  const scopeList = actionScopes(action)
  const access = await getGoogleAccess(userId, scopeList, new URL(request.url).origin)
  if ('authorizationUrl' in access) return NextResponse.json({ authorizationUrl: access.authorizationUrl })
  if ('error' in access) return NextResponse.json({ error: access.error }, { status: 503 })

  let processingContent: string
  try {
    processingContent = await claimExternalAction(userId, message, marker.content, message.id, marker.actions, action)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'This action was already handled.' }, { status: 409 })
  }

  try {
    let note: string
    if (action.type === 'send-email') {
      const checked = chatActionSchemas.sendEmail.safeParse({ to: action.to, subject: action.subject, body: action.body })
      if (!checked.success) throw new Error('The email details are invalid.')
      await sendGoogleEmail(access.token, checked.data)
      note = `Done: Email sent to ${checked.data.to}.`
    } else {
      const checked = chatActionSchemas.createCalendarEvent.safeParse({
        summary: action.summaryText,
        start: action.start,
        end: action.end,
        timeZone: action.timeZone,
        description: action.description,
      })
      if (!checked.success) throw new Error('The calendar event details are invalid.')
      new Intl.DateTimeFormat('en', { timeZone: checked.data.timeZone })
      const event = await createGoogleCalendarEvent(access.token, checked.data)
      const eventLink = event.htmlLink ? ` [Open event](${event.htmlLink})` : ''
      note = `Done: Calendar event “${checked.data.summary}” created.${eventLink}`
    }

    const content = await finishExternalAction(userId, message, processingContent, marker.content, message.id, marker.actions, actionId, note)
    await recordAgentActivity({
      userId,
      conversationId,
      messageId: message.id,
      eventType: 'agent_action_completed',
      status: 'completed',
      summary: `Completed approved ${action.type.replaceAll('-', ' ')} action.`,
      details: { actionType: action.type, decision },
    })
    return NextResponse.json({ messageId: message.id, content })
  } catch {
    await recordAgentActivity({
      userId,
      conversationId,
      messageId: message.id,
      eventType: 'agent_action_result_uncertain',
      status: 'uncertain',
      summary: `Google did not confirm the ${action.type.replaceAll('-', ' ')} action result.`,
      details: { actionType: action.type, decision },
    })
    try {
      const note = action.type === 'send-email'
        ? 'Google did not confirm whether the email was sent. Check Gmail before trying again.'
        : 'Google did not confirm whether the event was created. Check Calendar before trying again.'
      const content = await finishExternalAction(userId, message, processingContent, marker.content, message.id, marker.actions, actionId, note)
      return NextResponse.json({ messageId: message.id, content, warning: note })
    } catch {
      return NextResponse.json({ error: 'The action result could not be saved. Check the connected Google account before retrying.' }, { status: 502 })
    }
  }
}
