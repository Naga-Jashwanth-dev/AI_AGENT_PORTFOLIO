import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { portfolios } from '@/lib/db/schema'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const [profile] = await db.select({ photoPath: portfolios.photoPath }).from(portfolios).where(and(eq(portfolios.slug, slug), eq(portfolios.published, true))).limit(1)
  if (!profile?.photoPath) return new NextResponse('Not found', { status: 404 })

  let photoUrl: URL
  try {
    photoUrl = new URL(profile.photoPath)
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
  if (!response.ok || !response.body || !contentType || !/^image\/(jpeg|png|webp)$/i.test(contentType)) {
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
