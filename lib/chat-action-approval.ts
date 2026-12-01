export type PendingChatAction = {
  id: string
  status: 'pending' | 'processing'
  expiresAt: number
  title: string
  summary: string
  details?: string
} & (
  | { type: 'portfolio-visibility'; portfolioId: string; published: boolean }
  | { type: 'send-email'; to: string; subject: string; body: string }
  | { type: 'create-calendar-event'; summaryText: string; start: string; end: string; timeZone: string; description?: string }
)

export type ParsedActionMessage = {
  content: string
  messageId: string | null
  actions: PendingChatAction[]
}

const markerPattern = /\s*<!--infinity-action-v1:([A-Za-z0-9_-]+)-->\s*$/

function encodeBase64Url(value: string) {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function decodeBase64Url(value: string) {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4)
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPendingAction(value: unknown): value is PendingChatAction {
  if (!isRecord(value) || typeof value.id !== 'string' || !['pending', 'processing'].includes(String(value.status)) || typeof value.expiresAt !== 'number' || typeof value.title !== 'string' || typeof value.summary !== 'string') return false
  if (value.type === 'portfolio-visibility') return typeof value.portfolioId === 'string' && typeof value.published === 'boolean'
  if (value.type === 'send-email') return typeof value.to === 'string' && typeof value.subject === 'string' && typeof value.body === 'string'
  if (value.type === 'create-calendar-event') return typeof value.summaryText === 'string' && typeof value.start === 'string' && typeof value.end === 'string' && typeof value.timeZone === 'string' && (value.description === undefined || typeof value.description === 'string')
  return false
}

export function appendPendingActionsMarker(content: string, messageId: string, actions: PendingChatAction[]) {
  const cleanContent = content.trimEnd()
  if (!actions.length) return cleanContent
  const marker = encodeBase64Url(JSON.stringify({ version: 1, messageId, actions }))
  return `${cleanContent}\n\n<!--infinity-action-v1:${marker}-->`
}

export function parsePendingActionsMarker(content: string): ParsedActionMessage {
  const markerStart = content.lastIndexOf('<!--infinity-action-v1:')
  const cleanContent = markerStart >= 0 ? content.slice(0, markerStart).trimEnd() : content
  const match = markerPattern.exec(content)
  if (!match || match.index === undefined) return { content: cleanContent, messageId: null, actions: [] }

  try {
    const payload: unknown = JSON.parse(decodeBase64Url(match[1]))
    if (!isRecord(payload) || payload.version !== 1 || typeof payload.messageId !== 'string' || !Array.isArray(payload.actions)) {
      return { content: cleanContent, messageId: null, actions: [] }
    }
    const actions = payload.actions.filter(isPendingAction)
    return {
      content: content.slice(0, match.index).trimEnd(),
      messageId: payload.messageId,
      actions,
    }
  } catch {
    return { content: cleanContent, messageId: null, actions: [] }
  }
}
