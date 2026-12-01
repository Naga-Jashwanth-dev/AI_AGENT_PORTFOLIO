import { and, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { db } from '@/lib/db'
import { recordAgentActivity } from '@/lib/agent-activity'
import { portfolios } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const idSchema = z.string().uuid()
const visibilitySchema = z.object({ published: z.boolean() }).strict()

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: RouteContext) {
  const sessionResult = await auth.getSession()
  const ownerUserId = sessionResult.data?.user?.id
  if (sessionResult.error || !ownerUserId) {
    return NextResponse.json({ error: 'Sign in to update your portfolio.' }, { status: 401 })
  }

  const { id } = await params
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Choose a valid publication state.' }, { status: 400 })
  }

  const parsed = visibilitySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Choose a valid publication state.' }, { status: 400 })
  }

  const [updated] = await db
    .update(portfolios)
    .set({ published: parsed.data.published })
    .where(and(eq(portfolios.id, id), eq(portfolios.ownerUserId, ownerUserId)))
    .returning({ id: portfolios.id, slug: portfolios.slug, published: portfolios.published })

  if (!updated) return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })
  await recordAgentActivity({
    userId: ownerUserId,
    eventType: 'portfolio_visibility_changed',
    summary: `Made a portfolio ${updated.published ? 'public' : 'private'}.`,
    details: { portfolioId: updated.id, slug: updated.slug, published: updated.published },
  })
  return NextResponse.json({ portfolio: updated })
}
