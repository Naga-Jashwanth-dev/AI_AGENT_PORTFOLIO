import 'server-only'

import { getToken, startAuthorization, UserAuthorizationRequiredError } from '@vercel/connect'

const googleConnectorUid = process.env.GOOGLE_CONNECTOR_UID?.trim() || 'google/google-workspace-actions'

export const googleScopes = {
  gmailSend: 'https://www.googleapis.com/auth/gmail.send',
  calendarRead: 'https://www.googleapis.com/auth/calendar.events.owned.readonly',
  calendarWrite: 'https://www.googleapis.com/auth/calendar.events.owned',
} as const

function getApplicationOrigin(requestOrigin: string) {
  if (process.env.NODE_ENV !== 'production' && process.env.V0_RUNTIME_URL) {
    return new URL(process.env.V0_RUNTIME_URL).origin
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return new URL(requestOrigin).origin
}

export async function getGoogleAccess(userId: string, scopes: string[], requestOrigin: string) {
  const params = { subject: { type: 'user' as const, id: userId }, scopes }

  try {
    return { token: await getToken(googleConnectorUid, params) } as const
  } catch (error) {
    if (error instanceof UserAuthorizationRequiredError) {
      try {
        const authorization = await startAuthorization(googleConnectorUid, params, {
          callbackUrl: getApplicationOrigin(requestOrigin),
        })
        return { authorizationUrl: authorization.url } as const
      } catch {
        return { error: 'Google authorization could not be started. Check the Google Connect setup and try again.' } as const
      }
    }
    return { error: 'Google actions are unavailable. Check the Google Connect setup and try again.' } as const
  }
}

async function googleRequest<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
    cache: 'no-store',
  })

  if (!response.ok) throw new Error(`Google API returned ${response.status}.`)
  return response.json() as Promise<T>
}

export async function listGoogleCalendarEvents(token: string, start: string, end: string) {
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events')
  url.searchParams.set('timeMin', start)
  url.searchParams.set('timeMax', end)
  url.searchParams.set('singleEvents', 'true')
  url.searchParams.set('orderBy', 'startTime')
  url.searchParams.set('maxResults', '20')

  const result = await googleRequest<{
    items?: Array<{
      id?: string
      summary?: string
      description?: string
      htmlLink?: string
      start?: { dateTime?: string; date?: string }
      end?: { dateTime?: string; date?: string }
    }>
  }>(token, url.toString())

  return (result.items ?? []).map((event) => ({
    id: event.id,
    summary: event.summary ?? 'Untitled event',
    start: event.start?.dateTime ?? event.start?.date ?? null,
    end: event.end?.dateTime ?? event.end?.date ?? null,
    link: event.htmlLink,
  }))
}

export async function sendGoogleEmail(token: string, input: { to: string; subject: string; body: string }) {
  const subject = /[^\x20-\x7e]/.test(input.subject)
    ? input.subject
    : `=?UTF-8?B?${Buffer.from(input.subject, 'utf8').toString('base64')}?=`
  const message = [
    `To: ${input.to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    input.body,
  ].join('\r\n')
  const raw = Buffer.from(message, 'utf8').toString('base64url')

  return googleRequest<{ id?: string }>(
    token,
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    { method: 'POST', body: JSON.stringify({ raw }) },
  )
}

export async function createGoogleCalendarEvent(token: string, input: {
  summary: string
  start: string
  end: string
  timeZone: string
  description?: string
}) {
  return googleRequest<{ id?: string; htmlLink?: string; summary?: string }>(
    token,
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      body: JSON.stringify({
        summary: input.summary,
        description: input.description,
        start: { dateTime: input.start, timeZone: input.timeZone },
        end: { dateTime: input.end, timeZone: input.timeZone },
      }),
    },
  )
}
