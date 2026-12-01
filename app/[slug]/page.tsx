import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PortfolioTemplate } from '@/components/portfolio-template'
import { db } from '@/lib/db'
import { portfolioTemplates, portfolios } from '@/lib/db/schema'
import { and, eq } from 'drizzle-orm'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const [profile] = await db
    .select({ name: portfolios.name, title: portfolios.title })
    .from(portfolios)
    .where(and(eq(portfolios.slug, slug), eq(portfolios.published, true)))
    .limit(1)
  return profile ? { title: `${profile.name} — Portfolio`, description: profile.title } : { title: 'Portfolio not found' }
}

export default async function PortfolioPage({ params }: Props) {
  const { slug } = await params
  const [profile] = await db.select().from(portfolios).where(eq(portfolios.slug, slug)).limit(1)
  if (!profile?.published) notFound()

  const [template] = await db.select({ layout: portfolioTemplates.layout })
    .from(portfolioTemplates)
    .where(eq(portfolioTemplates.code, profile.portfolioTemplate))
    .limit(1)
  const publicProfile = {
    ...profile,
    highlights: profile.highlights.filter((item) => item.kind !== 'resume-source'),
  }

  return <PortfolioTemplate profile={publicProfile} layout={template?.layout ?? 'editorial'} />
}
