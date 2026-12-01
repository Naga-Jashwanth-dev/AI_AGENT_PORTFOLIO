import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/admin'
import { getMembershipDashboard } from '@/lib/membership'

export const dynamic = 'force-dynamic'

export async function GET() {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to view your membership.' }, { status: 401 })
  }

  try {
    const membership = await getMembershipDashboard(current.account)
    return NextResponse.json(membership, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Membership details could not be loaded:', error)
    return NextResponse.json({ error: 'Membership details could not be loaded. Please try again.' }, { status: 500 })
  }
}
