import { createPublicKey, verify as verifySignature } from 'node:crypto'

export const runtime = 'nodejs'

const MAX_BODY_BYTES = 16_384
const MAX_TIMESTAMP_SKEW_MS = 5 * 60 * 1000
const JWKS_CACHE_MS = 5 * 60 * 1000
const TWILIO_TIMEOUT_MS = 7_000

type NeonJwk = JsonWebKey & {
  kid?: string
  alg?: string
  use?: string
}

type NeonOtpPayload = {
  event_type?: unknown
  event_data?: {
    delivery_preference?: unknown
    otp_code?: unknown
  }
  user?: {
    phone_number?: unknown
    phoneNumber?: unknown
  }
}

let jwksCache: { expiresAt: number; keys: NeonJwk[] } | undefined

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function decodeProtectedHeader(segment: string): { alg?: string; kid?: string } | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'))
    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

function timestampToMilliseconds(timestamp: string): number {
  if (/^\d+(\.\d+)?$/.test(timestamp)) {
    const value = Number(timestamp)
    return value < 1_000_000_000_000 ? value * 1000 : value
  }

  return Date.parse(timestamp)
}

async function getNeonSigningKeys(authBaseUrl: string): Promise<NeonJwk[]> {
  if (jwksCache && jwksCache.expiresAt > Date.now()) {
    return jwksCache.keys
  }

  const response = await fetch(`${authBaseUrl.replace(/\/$/, '')}/.well-known/jwks.json`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(3_000),
  })
  if (!response.ok) {
    throw new Error('Could not load Neon Auth signing keys')
  }

  const payload: unknown = await response.json()
  if (!isRecord(payload) || !Array.isArray(payload.keys)) {
    throw new Error('Neon Auth returned an invalid key set')
  }

  const keys = payload.keys.filter(
    (key): key is NeonJwk =>
      isRecord(key) &&
      key.kty === 'OKP' &&
      key.crv === 'Ed25519' &&
      typeof key.kid === 'string' &&
      typeof key.x === 'string',
  )

  jwksCache = { keys, expiresAt: Date.now() + JWKS_CACHE_MS }
  return keys
}

async function isValidNeonSignature(request: Request, rawBody: string): Promise<boolean> {
  const signatureHeader = request.headers.get('x-neon-signature')
  const signatureKid = request.headers.get('x-neon-signature-kid')
  const timestamp = request.headers.get('x-neon-timestamp')
  const authBaseUrl = process.env.NEON_AUTH_BASE_URL

  if (!signatureHeader || !signatureKid || !timestamp || !authBaseUrl) {
    return false
  }

  const timestampMs = timestampToMilliseconds(timestamp)
  if (!Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > MAX_TIMESTAMP_SKEW_MS) {
    return false
  }

  const [protectedSegment, detachedPayload, signatureSegment] = signatureHeader.split('.')
  if (!protectedSegment || detachedPayload !== '' || !signatureSegment) {
    return false
  }

  const protectedHeader = decodeProtectedHeader(protectedSegment)
  if (
    protectedHeader?.alg !== 'EdDSA' ||
    (protectedHeader.kid && protectedHeader.kid !== signatureKid)
  ) {
    return false
  }

  const keys = await getNeonSigningKeys(authBaseUrl)
  const jwk = keys.find((key) => key.kid === signatureKid)
  if (!jwk) {
    return false
  }

  const detachedPayloadBase64 = Buffer.from(
    `${timestamp}.${Buffer.from(rawBody, 'utf8').toString('base64url')}`,
  ).toString('base64url')
  const signingInput = `${protectedSegment}.${detachedPayloadBase64}`
  const publicKey = createPublicKey({
    key: { kty: 'OKP', crv: 'Ed25519', x: jwk.x },
    format: 'jwk',
  })

  return verifySignature(
    null,
    Buffer.from(signingInput, 'utf8'),
    publicKey,
    Buffer.from(signatureSegment, 'base64url'),
  )
}

function getSmsDetails(payload: NeonOtpPayload): { phoneNumber: string; otpCode: string } | null {
  const phoneNumber = payload.user?.phone_number ?? payload.user?.phoneNumber
  const otpCode = payload.event_data?.otp_code

  if (
    payload.event_type !== 'send.otp' ||
    payload.event_data?.delivery_preference !== 'sms' ||
    typeof phoneNumber !== 'string' ||
    !/^\+[1-9]\d{7,14}$/.test(phoneNumber) ||
    typeof otpCode !== 'string' ||
    !/^\d{6}$/.test(otpCode)
  ) {
    return null
  }

  return { phoneNumber, otpCode }
}

async function sendTwilioSms(phoneNumber: string, otpCode: string): Promise<boolean> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID
  const authToken = process.env.TWILIO_AUTH_TOKEN
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID
  const dltPeId = process.env.TWILIO_DLT_PE_ID
  const dltTemplateId = process.env.TWILIO_DLT_TEMPLATE_ID
  const dltMessageTemplate = process.env.TWILIO_DLT_MESSAGE_TEMPLATE
  const fromNumber = process.env.TWILIO_FROM_NUMBER
  const useMessagingService = Boolean(messagingServiceSid)

  if (!accountSid || !/^AC[a-f0-9]{32}$/i.test(accountSid) || !authToken) {
    return false
  }

  if (useMessagingService) {
    if (
      !/^MG[a-f0-9]{32}$/i.test(messagingServiceSid!) ||
      !dltPeId ||
      !/^\d{19}$/.test(dltPeId) ||
      !dltTemplateId ||
      !/^\d{19}$/.test(dltTemplateId) ||
      !dltMessageTemplate ||
      dltMessageTemplate.split('{{otp}}').length !== 2
    ) {
      return false
    }
  } else if (!fromNumber || !/^\+[1-9]\d{7,14}$/.test(fromNumber)) {
    return false
  }

  const form = new URLSearchParams({
    To: phoneNumber,
    Body: useMessagingService
      ? dltMessageTemplate!.replace('{{otp}}', otpCode)
      : `Your sign-in code is ${otpCode}. It expires in 5 minutes.`,
  })

  if (useMessagingService) {
    form.set('MessagingServiceSid', messagingServiceSid!)
    form.set('DltPEId', dltPeId!)
    form.set('DltTemplateId', dltTemplateId!)
  } else {
    form.set('From', fromNumber!)
  }

  const authorization = Buffer.from(`${accountSid}:${authToken}`).toString('base64')

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authorization}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(TWILIO_TIMEOUT_MS),
    },
  )

  return response.ok
}

async function readRequestBody(request: Request): Promise<string | null> {
  if (!request.body) {
    return ''
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }

      size += value.byteLength
      if (size > MAX_BODY_BYTES) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  return Buffer.concat(chunks).toString('utf8')
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > MAX_BODY_BYTES) {
    return new Response('Payload too large', { status: 413 })
  }

  let rawBody: string | null
  try {
    rawBody = await readRequestBody(request)
  } catch {
    return new Response('Invalid request body', { status: 400 })
  }
  if (rawBody === null) {
    return new Response('Payload too large', { status: 413 })
  }

  try {
    if (!(await isValidNeonSignature(request, rawBody))) {
      return new Response('Unauthorized', { status: 401 })
    }
  } catch {
    return new Response('Unable to verify webhook', { status: 503 })
  }

  let payload: NeonOtpPayload
  try {
    payload = JSON.parse(rawBody) as NeonOtpPayload
  } catch {
    return new Response('Invalid JSON', { status: 400 })
  }

  if (payload.event_type !== 'send.otp') {
    return new Response('Unsupported event', { status: 400 })
  }

  if (payload.event_data?.delivery_preference !== 'sms') {
    return new Response('Unsupported OTP delivery preference', { status: 422 })
  }

  const smsDetails = getSmsDetails(payload)
  if (!smsDetails) {
    return new Response('Invalid SMS OTP event', { status: 400 })
  }

  try {
    if (!(await sendTwilioSms(smsDetails.phoneNumber, smsDetails.otpCode))) {
      return new Response('SMS delivery unavailable', { status: 502 })
    }
  } catch {
    return new Response('SMS delivery failed', { status: 502 })
  }

  return new Response(null, { status: 204 })
}
