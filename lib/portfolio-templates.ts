import { and, asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { membershipPlanPortfolioTemplates, portfolioTemplates } from '@/lib/db/schema'

export async function getActivePortfolioTemplates() {
  return db.select({
    code: portfolioTemplates.code,
    name: portfolioTemplates.name,
    description: portfolioTemplates.description,
    layout: portfolioTemplates.layout,
    isActive: portfolioTemplates.isActive,
  })
    .from(portfolioTemplates)
    .where(eq(portfolioTemplates.isActive, true))
    .orderBy(asc(portfolioTemplates.name))
}

export async function getPortfolioTemplatesForPlan(planCode: string) {
  return db.select({
    code: portfolioTemplates.code,
    name: portfolioTemplates.name,
    description: portfolioTemplates.description,
    layout: portfolioTemplates.layout,
    isActive: portfolioTemplates.isActive,
  })
    .from(portfolioTemplates)
    .innerJoin(membershipPlanPortfolioTemplates, eq(portfolioTemplates.code, membershipPlanPortfolioTemplates.templateCode))
    .where(and(
      eq(membershipPlanPortfolioTemplates.planCode, planCode),
      eq(portfolioTemplates.isActive, true),
    ))
    .orderBy(asc(portfolioTemplates.name))
}
