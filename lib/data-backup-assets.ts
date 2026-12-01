import { del, get, put } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import { Buffer } from 'node:buffer'

export type DataBackupUpload = {
  sourceKey: string
  access: 'public' | 'private'
  contentType: string
  data: string
}

export type BackupUploadReference = {
  sourceKey: string
  access: 'public' | 'private'
  source: string
}

export type RestoredBackupUpload = {
  access: 'public' | 'private'
  pathname: string
  url?: string
  downloadUrl?: string
}

const maxSingleUploadBytes = 15 * 1024 * 1024
const maxTotalUploadBytes = 45 * 1024 * 1024
const profileImageStoreId = process.env.PROFILE_BLOB_STORE_ID?.trim()
const hasProfileBlobCredentials = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim())
const allowedPublicPrefixes = ['candidate-portraits/', 'ai-chat-images/', 'ai-chat-documents/']
const blobUrlPattern = /https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com\/[^\s<>"')\]]+/gi

function isAllowedPublicBlobUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:'
      && url.hostname.endsWith('.blob.vercel-storage.com')
      && allowedPublicPrefixes.some((prefix) => url.pathname.slice(1).startsWith(prefix))
  } catch {
    return false
  }
}

export function publicUploadKey(value: string) {
  try {
    const url = new URL(value)
    if (!isAllowedPublicBlobUrl(value)) return null
    return `public:${url.origin}${url.pathname}`
  } catch {
    return null
  }
}

export function addPrivateUploadReference(references: Map<string, BackupUploadReference>, pathname: string | null | undefined) {
  if (!pathname || !/^profile-images\/[0-9a-f-]{36}\/[a-zA-Z0-9._-]+$/i.test(pathname)) return
  const sourceKey = `private:${pathname}`
  references.set(sourceKey, { sourceKey, access: 'private', source: pathname })
}

export function addPrivatePortfolioPhotoReference(references: Map<string, BackupUploadReference>, pathname: string | null | undefined) {
  if (!pathname || !/^candidate-portraits\/[a-zA-Z0-9._-]+$/.test(pathname)) return
  const sourceKey = `private-portfolio:${pathname}`
  references.set(sourceKey, { sourceKey, access: 'private', source: pathname })
}

export function collectPublicUploadReferences(value: unknown, references: Map<string, BackupUploadReference>) {
  if (typeof value === 'string') {
    for (const candidate of value.match(blobUrlPattern) ?? []) {
      const trimmed = candidate.replace(/[.,;!?]+$/, '')
      const sourceKey = publicUploadKey(trimmed)
      if (sourceKey) references.set(sourceKey, { sourceKey, access: 'public', source: trimmed })
    }
    return
  }

  if (Array.isArray(value)) {
    for (const item of value) collectPublicUploadReferences(item, references)
    return
  }

  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectPublicUploadReferences(item, references)
  }
}

async function streamToBuffer(stream: ReadableStream<Uint8Array>, remainingBytes: number) {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let byteLength = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      byteLength += value.byteLength
      if (byteLength > Math.min(maxSingleUploadBytes, remainingBytes)) {
        await reader.cancel()
        throw new Error('An uploaded file exceeds the backup size limit.')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), byteLength)
}

export async function captureBackupUploads(references: BackupUploadReference[]): Promise<DataBackupUpload[]> {
  let totalBytes = 0
  const uploads: DataBackupUpload[] = []

  for (const reference of references) {
    let bytes: Buffer
    let contentType: string
    if (reference.access === 'private') {
      const isPortfolioPhoto = reference.sourceKey.startsWith('private-portfolio:')
      if (!isPortfolioPhoto && (!profileImageStoreId || !hasProfileBlobCredentials)) throw new Error('Private profile image storage is not configured for backup.')
      const result = await get(reference.source, {
        access: 'private',
        ...(!isPortfolioPhoto && profileImageStoreId ? { storeId: profileImageStoreId } : {}),
      })
      if (!result || result.statusCode !== 200) throw new Error(isPortfolioPhoto ? 'A referenced portfolio photo is unavailable.' : 'A referenced profile image is unavailable.')
      bytes = await streamToBuffer(result.stream, maxTotalUploadBytes - totalBytes)
      contentType = result.blob.contentType
    } else {
      const response = await fetch(reference.source, { cache: 'no-store', redirect: 'error' })
      if (!response.ok || !response.body) throw new Error('A referenced uploaded file is unavailable.')
      const declaredSize = Number(response.headers.get('content-length') ?? 0)
      if (declaredSize > maxSingleUploadBytes || declaredSize > maxTotalUploadBytes - totalBytes) {
        throw new Error('Uploaded files exceed the backup size limit.')
      }
      bytes = await streamToBuffer(response.body, maxTotalUploadBytes - totalBytes)
      contentType = response.headers.get('content-type')?.split(';', 1)[0] || 'application/octet-stream'
    }

    totalBytes += bytes.byteLength
    if (totalBytes > maxTotalUploadBytes) throw new Error('Uploaded files exceed the backup size limit.')
    uploads.push({
      sourceKey: reference.sourceKey,
      access: reference.access,
      contentType: contentType.slice(0, 255),
      data: bytes.toString('base64'),
    })
  }

  return uploads
}

export async function restoreBackupUploads(
  uploads: DataBackupUpload[] | undefined,
  sourceToTargetUser: Map<string, string>,
): Promise<Map<string, RestoredBackupUpload>> {
  const restored = new Map<string, RestoredBackupUpload>()

  for (const upload of uploads ?? []) {
    const bytes = Buffer.from(upload.data, 'base64')
    if (!bytes.byteLength || bytes.byteLength > maxSingleUploadBytes) throw new Error('An uploaded file in the backup is invalid or oversized.')

    if (upload.access === 'private') {
      if (upload.sourceKey.startsWith('private-portfolio:')) {
        const originalPath = upload.sourceKey.slice('private-portfolio:'.length)
        const filename = originalPath.split('/').pop()
        if (!filename) continue
        const extension = filename.match(/\.[a-zA-Z0-9]{1,8}$/)?.[0] ?? ''
        const pathname = `candidate-portraits/${randomUUID()}${extension}`
        await put(pathname, bytes, {
          access: 'private',
          addRandomSuffix: false,
          contentType: upload.contentType,
        })
        restored.set(upload.sourceKey, { access: 'private', pathname })
        continue
      }

      if (!profileImageStoreId || !hasProfileBlobCredentials) throw new Error('Private profile image storage is not configured for restore.')
      const originalPath = upload.sourceKey.slice('private:'.length)
      const [, sourceUserId, filename] = originalPath.split('/')
      const targetUserId = sourceToTargetUser.get(sourceUserId)
      if (!targetUserId || !filename) continue
      const extension = filename.match(/\.[a-zA-Z0-9]{1,8}$/)?.[0] ?? ''
      const pathname = `profile-images/${targetUserId}/${randomUUID()}${extension}`
      await put(pathname, bytes, {
        access: 'private',
        storeId: profileImageStoreId,
        addRandomSuffix: false,
        contentType: upload.contentType,
      })
      restored.set(upload.sourceKey, { access: 'private', pathname })
      continue
    }

    const originalUrl = upload.sourceKey.slice('public:'.length)
    const parsedUrl = new URL(originalUrl)
    const originalFilename = parsedUrl.pathname.split('/').pop() ?? 'upload'
    const extension = originalFilename.match(/\.[a-zA-Z0-9]{1,8}$/)?.[0] ?? ''
    const pathname = `backup-restores/${randomUUID()}${extension}`
    const blob = await put(pathname, bytes, {
      access: 'public',
      addRandomSuffix: false,
      contentType: upload.contentType,
    })
    restored.set(upload.sourceKey, { access: 'public', pathname: blob.pathname, url: blob.url, downloadUrl: blob.downloadUrl })
  }

  return restored
}

export async function deleteRestoredBackupUploads(uploads: Map<string, RestoredBackupUpload>) {
  await Promise.all([...uploads.values()].map((upload) => {
    if (upload.access === 'private') {
      const options = upload.pathname.startsWith('profile-images/') && profileImageStoreId ? { storeId: profileImageStoreId } : undefined
      return del(upload.pathname, options).catch(() => undefined)
    }
    if (upload.access === 'public' && upload.url) return del(upload.url).catch(() => undefined)
    return Promise.resolve()
  }))
}

export function remapBackupReference(value: string, uploads: Map<string, RestoredBackupUpload>) {
  if (value.startsWith('profile-images/')) {
    return uploads.get(`private:${value}`)?.pathname ?? value
  }
  if (value.startsWith('candidate-portraits/')) {
    return uploads.get(`private-portfolio:${value}`)?.pathname ?? value
  }

  return value.replace(blobUrlPattern, (candidate) => {
    const trimmed = candidate.replace(/[.,;!?]+$/, '')
    const key = publicUploadKey(trimmed)
    const upload = key ? uploads.get(key) : undefined
    if (!upload?.url) return candidate
    const destination = /[?&]download(?:=|&|$)/i.test(trimmed) ? upload.downloadUrl ?? upload.url : upload.url
    return `${destination}${candidate.slice(trimmed.length)}`
  })
}
