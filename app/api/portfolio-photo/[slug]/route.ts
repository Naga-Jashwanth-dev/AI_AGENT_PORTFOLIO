import { get } from '@vercel/blob'
import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { portfolios } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const privatePortfolioPhotoPath = /^candidate-portraits\/[a-zA-Z0-9._-]+$/
const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const [profile] = await db.select({ photoPath: portfolios.photoPath }).from(portfolios).where(and(eq(portfolios.slug, slug), eq(portfolios.published, true))).limit(1)
  const photoPath = profile?.photoPath
  if (!photoPath) return new NextResponse('Not found', { status: 404 })

  if (privatePortfolioPhotoPath.test(photoPath)) {
    try {
      const result = await get(photoPath, {
        access: 'private',
        ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
      })
      if (!result) return new NextResponse('Not found', { status: 404 })

      const headers = {
        ETag: result.blob.etag,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      }
      if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers })

      const contentType = result.blob.contentType.toLowerCase()
      if (!allowedImageTypes.has(contentType)) return new NextResponse('Unsupported image type', { status: 415 })

      return new NextResponse(result.stream, {
        headers: { ...headers, 'Content-Type': contentType },
      })
    } catch (error) {
      console.error('Portfolio photo could not be loaded:', error)
      return new NextResponse('Image unavailable', { status: 502 })
    }
  }

  let photoUrl: URL
  try {
    photoUrl = new URL(photoPath)
  } catch {
    return new NextResponse('Not found', { status: 404 })
  }
  if (photoUrl.protocol !== 'https:' || !photoUrl.hostname.endsWith('.public.blob.vercel-storage.com')) {
    return new NextResponse('Not found', { status: 404 })
  }

  let response: Response
  try {
    response = await fetch(photoUrl, { cache: 'no-store' })
  } catch {
    return new NextResponse('Image unavailable', { status: 502 })
  }

  const contentType = response.headers.get('content-type')
  if (!response.ok || !response.body || !contentType || !allowedImageTypes.has(contentType.toLowerCase())) {
    return new NextResponse('Image unavailable', { status: 502 })
  }

  return new NextResponse(response.body, {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
