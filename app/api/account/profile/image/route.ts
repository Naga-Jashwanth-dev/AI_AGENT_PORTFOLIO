import { get } from '@vercel/blob'
import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { userProfiles } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const current = await getCurrentAccount()
  const userId = current.account?.id
  if (!current.authenticated || !userId) {
    return new NextResponse('Sign in to view your profile image.', { status: 401 })
  }

  const [profile] = await db
    .select({ profileImagePath: userProfiles.profileImagePath })
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1)
  const pathname = profile?.profileImagePath
  if (!pathname || !pathname.startsWith(`profile-images/${userId}/`)) {
    return new NextResponse('Not found.', { status: 404 })
  }

  try {
    const profileImageStoreId = process.env.PROFILE_BLOB_STORE_ID?.trim()
    const hasProfileBlobCredentials = Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim())
    if (!hasProfileBlobCredentials) {
      return new NextResponse('Private profile image storage is unavailable.', { status: 503 })
    }

    const result = await get(pathname, {
      access: 'private',
      ...(profileImageStoreId ? { storeId: profileImageStoreId } : {}),
      ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
    })
    if (!result) return new NextResponse('Not found.', { status: 404 })

    const headers = {
      ETag: result.blob.etag,
      'Cache-Control': 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
    }
    if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers })

    const contentType = result.blob.contentType.toLowerCase()
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
      return new NextResponse('Unsupported image type.', { status: 415 })
    }

    return new NextResponse(result.stream, {
      headers: { ...headers, 'Content-Type': contentType },
    })
  } catch (error) {
    console.error('Profile image could not be loaded:', error)
    return new NextResponse('Image unavailable.', { status: 502 })
  }
}
