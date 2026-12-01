import { desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { auth } from '@/lib/auth/server'
import { db } from '@/lib/db'
import { authUsers, portfolios, userProfiles } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const accountStatusSchema = z.object({
  accountId: z.string().uuid(),
  banned: z.boolean(),
}).strict()

type AdminActionResult = { error?: { message?: string } | null }
type NeonAdminMethods = {
  banUser: (options: { userId: string; reason: string }) => Promise<AdminActionResult>
  unbanUser: (options: { userId: string }) => Promise<AdminActionResult>
}

export async function PATCH(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  if (!canAccessAdmin(current.account)) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }

  const parsed = accountStatusSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid account status.' }, { status: 400 })
  if (parsed.data.banned && current.account?.id === parsed.data.accountId) {
    return NextResponse.json({ error: 'You cannot suspend your current administrator account.' }, { status: 400 })
  }

  try {
    const adminApi = auth.admin as NeonAdminMethods
    const result = parsed.data.banned
      ? await adminApi.banUser({ userId: parsed.data.accountId, reason: 'Suspended by an administrator.' })
      : await adminApi.unbanUser({ userId: parsed.data.accountId })

    if (result.error) return NextResponse.json({ error: result.error.message ?? 'The account status could not be updated.' }, { status: 400 })
    return NextResponse.json({ accountId: parsed.data.accountId, banned: parsed.data.banned })
  } catch (error) {
    console.error('Admin account status could not be updated:', error)
    return NextResponse.json({ error: 'The account status could not be updated. Please try again.' }, { status: 500 })
  }
}

export async function GET() {
  const { authenticated, account } = await getCurrentAccount()
  if (!authenticated) return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  if (!canAccessAdmin(account)) return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })

  try {
    const [accounts, portfolioRows] = await Promise.all([
      db
        .select({
          id: authUsers.id,
          name: authUsers.name,
          email: authUsers.email,
          role: authUsers.role,
          banned: authUsers.banned,
          banExpires: authUsers.banExpires,
          createdAt: authUsers.createdAt,
          phoneNumber: userProfiles.phoneNumber,
        })
        .from(authUsers)
        .leftJoin(userProfiles, eq(authUsers.id, userProfiles.userId))
        .orderBy(desc(authUsers.createdAt)),
      db
        .select({
          id: portfolios.id,
          slug: portfolios.slug,
          name: portfolios.name,
          title: portfolios.title,
          portfolioTemplate: portfolios.portfolioTemplate,
          location: portfolios.location,
          published: portfolios.published,
          createdAt: portfolios.createdAt,
          ownerUserId: portfolios.ownerUserId,
          ownerName: authUsers.name,
          ownerEmail: authUsers.email,
        })
        .from(portfolios)
        .leftJoin(authUsers, eq(portfolios.ownerUserId, authUsers.id))
        .orderBy(desc(portfolios.createdAt)),
    ])

    return NextResponse.json({ accounts, portfolios: portfolioRows })
  } catch (error) {
    console.error('Admin overview could not be loaded:', error)
    return NextResponse.json({ error: 'The admin records could not be loaded. Please try again.' }, { status: 500 })
  }
}
