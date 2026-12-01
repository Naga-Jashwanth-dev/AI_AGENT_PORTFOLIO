import { eq } from 'drizzle-orm'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { auth } from '@/lib/auth/server'
import { db } from '@/lib/db'
import { authUsers } from '@/lib/db/schema'

export async function getCurrentAccount() {
  const result = await auth.getSession()
  const sessionUser = result.data?.user

  if (result.error || !sessionUser?.id) {
    return { authenticated: false as const, account: null }
  }

  const [account] = await db
    .select({
      id: authUsers.id,
      name: authUsers.name,
      email: authUsers.email,
      role: authUsers.role,
      createdAt: authUsers.createdAt,
    })
    .from(authUsers)
    .where(eq(authUsers.id, sessionUser.id))
    .limit(1)

  return { authenticated: true as const, account: account ?? null }
}

export async function getAdminAccount() {
  const current = await getCurrentAccount()
  return canAccessAdmin(current.account) ? current.account : null
}
