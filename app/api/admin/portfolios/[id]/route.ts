import { del } from '@vercel/blob'
import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import { portfolios } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }
const idSchema = z.string().uuid()
const publishSchema = z.object({ published: z.boolean() }).strict()

async function hasAdminAccess() {
  const current = await getCurrentAccount()
  return current.authenticated && canAccessAdmin(current.account)
}

export async function GET(_request: Request, { params }: RouteContext) {
  if (!(await hasAdminAccess())) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  const { id } = await params
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })

  const [portfolio] = await db.select().from(portfolios).where(eq(portfolios.id, id)).limit(1)
  if (!portfolio) return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })

  return NextResponse.json({ portfolio })
}

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!(await hasAdminAccess())) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  const { id } = await params
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
  const parsed = publishSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid publication state.' }, { status: 400 })

  const [updated] = await db
    .update(portfolios)
    .set({ published: parsed.data.published })
    .where(eq(portfolios.id, id))
    .returning({ id: portfolios.id, slug: portfolios.slug, published: portfolios.published })

  if (!updated) return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })
  return NextResponse.json({ portfolio: updated })
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  if (!(await hasAdminAccess())) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  const { id } = await params
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })

  const [portfolio] = await db
    .select({ photoPath: portfolios.photoPath })
    .from(portfolios)
    .where(eq(portfolios.id, id))
    .limit(1)
  if (!portfolio) return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })

  try {
    if (portfolio.photoPath) await del(portfolio.photoPath)
  } catch {
    return NextResponse.json({ error: 'The portfolio photo could not be removed, so the record was kept.' }, { status: 502 })
  }

  const [deleted] = await db
    .delete(portfolios)
    .where(eq(portfolios.id, id))
    .returning({ id: portfolios.id })
  if (!deleted) return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })

  return NextResponse.json({ deleted: true })
}
