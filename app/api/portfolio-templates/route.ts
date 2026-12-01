import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth/server'
import { getMembershipContext } from '@/lib/membership'
import { getActivePortfolioTemplates, getPortfolioTemplatesForPlan } from '@/lib/portfolio-templates'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth.getSession()
  if (session.error || !session.data?.user?.id) {
    return NextResponse.json({ error: 'Sign in to choose a portfolio template.' }, { status: 401 })
  }

  try {
    const membership = await getMembershipContext(session.data.user)
    if (membership.isAdmin) {
      const templates = await getActivePortfolioTemplates()
      return NextResponse.json({ templates }, { headers: { 'Cache-Control': 'private, no-store' } })
    }

    if (!membership.membership.plan.allowPortfolioBuilder) {
      return NextResponse.json({ templates: [] }, { headers: { 'Cache-Control': 'private, no-store' } })
    }

    const templates = await getPortfolioTemplatesForPlan(membership.membership.planCode)
    return NextResponse.json({ templates: templates.slice(0, 1) }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Portfolio templates could not be loaded:', error)
    return NextResponse.json({ error: 'Portfolio templates could not be loaded. Please try again.' }, { status: 500 })
  }
}
