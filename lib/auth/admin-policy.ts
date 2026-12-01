export const ADMIN_EMAIL = 'infinitycoders1@gmail.com'

export const ADMINISTRATOR_CONTACTS = [
  { name: 'MEDA NAGA JASHWANTH', email: 'nagajashwanthmeda123@gmail.com' },
  { name: 'PUTLURU CHARITHA REDDY', email: 'putlurucharithareddy@gmail.com' },
] as const

type AdminIdentity = {
  email?: string | null
  role?: string | string[] | null
} | null | undefined

export function canAccessAdmin(identity: AdminIdentity) {
  const hasAdminRole = identity?.role === 'admin' || (Array.isArray(identity?.role) && identity.role.includes('admin'))
  return hasAdminRole && identity?.email?.trim().toLowerCase() === ADMIN_EMAIL
}
