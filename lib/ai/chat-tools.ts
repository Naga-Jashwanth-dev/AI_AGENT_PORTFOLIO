import { tool } from 'ai'
import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db'
import { chatMessages, portfolios } from '@/lib/db/schema'
import { getGoogleAccess, googleScopes, listGoogleCalendarEvents } from '@/lib/google-connect'
import type { PendingChatAction } from '@/lib/chat-action-approval'

const dateString = z.string().refine((value) => Number.isFinite(Date.parse(value)) && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value), 'Use a date and time with a timezone offset.')

const setVisibilitySchema = z.object({
  portfolioId: z.string().uuid(),
  published: z.boolean(),
}).strict()

const sendEmailSchema = z.object({
  to: z.email(),
  subject: z.string().trim().min(1).max(200).refine((value) => !/[\r\n]/.test(value), 'Subject must be a single line.'),
  body: z.string().trim().min(1).max(10_000),
}).strict()

const createEventSchema = z.object({
  summary: z.string().trim().min(1).max(200),
  start: dateString,
  end: dateString,
  timeZone: z.string().trim().min(1).max(100),
  description: z.string().trim().max(5_000).optional(),
}).strict().refine((value) => Date.parse(value.end) > Date.parse(value.start), {
  message: 'The event end must be after its start.',
})

const listEventsSchema = z.object({
  start: dateString,
  end: dateString,
}).strict().refine((value) => Date.parse(value.end) > Date.parse(value.start), {
  message: 'The time range end must be after its start.',
})

export function createChatTools(userId: string, requestOrigin: string, userPrompt: string) {
  return {
    listMyPortfolios: tool({
      description: 'List portfolios owned by the signed-in user. Use this before changing a portfolio so the user can identify it.',
      inputSchema: z.object({}).strict(),
      execute: async () => {
        const results = await db
          .select({ id: portfolios.id, name: portfolios.name, title: portfolios.title, slug: portfolios.slug, location: portfolios.location, published: portfolios.published, createdAt: portfolios.createdAt })
          .from(portfolios)
          .where(eq(portfolios.ownerUserId, userId))
          .orderBy(desc(portfolios.createdAt))
          .limit(10)
        return { portfolios: results }
      },
    }),
    findMyGeneratedFiles: tool({
      description: 'Find the signed-in user’s recent generated documents and images from their own chat history. Return only files with valid Vercel Blob links.',
      inputSchema: z.object({}).strict(),
      execute: async () => {
        const messages = await db
          .select({ content: chatMessages.content, createdAt: chatMessages.createdAt })
          .from(chatMessages)
          .where(and(eq(chatMessages.userId, userId), eq(chatMessages.role, 'assistant')))
          .orderBy(desc(chatMessages.createdAt))
          .limit(40)
        const files: Array<{ label: string; url: string; createdAt: string }> = []
        const linkPattern = /(?:!?)\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g

        for (const message of messages) {
          for (const match of message.content.matchAll(linkPattern)) {
            try {
              const url = new URL(match[2])
              const belongsToUser = url.hostname.endsWith('.blob.vercel-storage.com')
                && (url.pathname.startsWith(`/ai-chat-documents/${userId}/`) || url.pathname.startsWith(`/ai-chat-images/${userId}/`))
              if (!belongsToUser) continue
              files.push({
                label: match[1] || decodeURIComponent(url.pathname.split('/').pop() ?? 'Generated file'),
                url: url.toString(),
                createdAt: message.createdAt.toISOString(),
              })
            } catch {
              continue
            }
          }
          if (files.length >= 10) break
        }

        return { files: files.slice(0, 10) }
      },
    }),
    listMyCalendarEvents: tool({
      description: 'List events on the signed-in user’s primary Google Calendar within an explicitly provided time range. If Google authorization is needed, return the exact authorization link and do not claim the calendar was read.',
      inputSchema: listEventsSchema,
      execute: async ({ start, end }) => {
        if (!/\b(calendar|event|meeting|appointment)\b/i.test(userPrompt)) return { error: 'The user did not request calendar access.' }
        const access = await getGoogleAccess(userId, [googleScopes.calendarRead], requestOrigin)
        if ('authorizationUrl' in access) return { authorizationUrl: access.authorizationUrl }
        if ('error' in access) return { error: access.error }
        const events = await listGoogleCalendarEvents(access.token, new Date(start).toISOString(), new Date(end).toISOString())
        return { events }
      },
    }),
    setPortfolioVisibility: tool({
      description: 'Request publishing or unpublishing one of the signed-in user’s portfolios. This action always requires the user to review the exact portfolio and explicitly approve it in the chat before any change is made.',
      inputSchema: setVisibilitySchema,
      execute: async () => ({ status: 'This change must be confirmed in the chat before it can be applied.' }),
    }),
    sendEmail: tool({
      description: 'Prepare a plain-text email to one recipient. This action always requires the user to review the exact recipient, subject, and body and explicitly approve sending it in the chat.',
      inputSchema: sendEmailSchema,
      execute: async () => ({ status: 'This email must be confirmed in the chat before it can be sent.' }),
    }),
    createCalendarEvent: tool({
      description: 'Prepare a Google Calendar event on the signed-in user’s primary calendar. This action always requires the user to review the event details and explicitly approve it in the chat before it is created.',
      inputSchema: createEventSchema,
      execute: async () => ({ status: 'This event must be confirmed in the chat before it can be created.' }),
    }),
  }
}

export async function createPendingChatAction(
  toolName: string,
  input: unknown,
  userId: string,
  userPrompt: string,
): Promise<PendingChatAction | null> {
  const base = { id: crypto.randomUUID(), status: 'pending' as const, expiresAt: Date.now() + 10 * 60 * 1000 }

  if (toolName === 'setPortfolioVisibility') {
    if (!/\b(publish|unpublish|make public|make private|take down)\b/i.test(userPrompt)) return null
    const parsed = setVisibilitySchema.safeParse(input)
    if (!parsed.success) return null
    const [portfolio] = await db
      .select({ id: portfolios.id, name: portfolios.name, title: portfolios.title, published: portfolios.published })
      .from(portfolios)
      .where(and(eq(portfolios.id, parsed.data.portfolioId), eq(portfolios.ownerUserId, userId)))
      .limit(1)
    if (!portfolio || portfolio.published === parsed.data.published) return null
    return {
      ...base,
      type: 'portfolio-visibility',
      portfolioId: portfolio.id,
      published: parsed.data.published,
      title: parsed.data.published ? 'Publish portfolio' : 'Unpublish portfolio',
      summary: `${portfolio.name} — ${portfolio.title}`,
      details: parsed.data.published ? 'This makes the portfolio publicly visible.' : 'This removes the portfolio from public view.',
    }
  }

  if (toolName === 'sendEmail') {
    const explicitlyRequestsSend = /\b(send|sending|mail out|send out)\b/i.test(userPrompt)
      || (/\b(?:email|mail)\s+(?:to\s+)?(?:[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|[\w'-]+)\b/i.test(userPrompt) && !/\b(draft|write|compose)\b/i.test(userPrompt))
    if (!explicitlyRequestsSend) return null
    const parsed = sendEmailSchema.safeParse(input)
    if (!parsed.success) return null
    return {
      ...base,
      type: 'send-email',
      ...parsed.data,
      title: 'Send email',
      summary: `To: ${parsed.data.to}\nSubject: ${parsed.data.subject}`,
      details: parsed.data.body,
    }
  }

  if (toolName === 'createCalendarEvent') {
    if (!/\b(create|schedule|add|book|put)\b/i.test(userPrompt) || !/\b(calendar|event|meeting|appointment)\b/i.test(userPrompt)) return null
    const parsed = createEventSchema.safeParse(input)
    if (!parsed.success) return null
    try {
      new Intl.DateTimeFormat('en', { timeZone: parsed.data.timeZone })
    } catch {
      return null
    }
    return {
      ...base,
      type: 'create-calendar-event',
      summaryText: parsed.data.summary,
      start: new Date(parsed.data.start).toISOString(),
      end: new Date(parsed.data.end).toISOString(),
      timeZone: parsed.data.timeZone,
      description: parsed.data.description,
      title: 'Create calendar event',
      summary: `${parsed.data.summary}\n${new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: parsed.data.timeZone }).format(new Date(parsed.data.start))} – ${new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: parsed.data.timeZone }).format(new Date(parsed.data.end))} (${parsed.data.timeZone})`,
      details: parsed.data.description,
    }
  }

  return null
}

export const chatActionSchemas = {
  setPortfolioVisibility: setVisibilitySchema,
  sendEmail: sendEmailSchema,
  createCalendarEvent: createEventSchema,
}
