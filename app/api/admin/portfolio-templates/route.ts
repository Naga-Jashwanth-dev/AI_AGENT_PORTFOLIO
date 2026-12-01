import { randomUUID } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentAccount } from '@/lib/auth/admin'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { db } from '@/lib/db'
import { membershipPlanPortfolioTemplates, membershipPlans, portfolioTemplates } from '@/lib/db/schema'
import { portfolioLayouts } from '@/lib/portfolio-template-types'

export const dynamic = 'force-dynamic'

const planCodeSchema = z.enum(['FREE', 'GO', 'PRO', 'PREMIUM'])
const saveTemplateSchema = z.object({
  action: z.literal('save-template'),
  code: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/).optional(),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300),
  layout: z.enum(portfolioLayouts),
  planCodes: z.array(planCodeSchema).max(4).refine((codes) => new Set(codes).size === codes.length),
  isActive: z.boolean(),
}).strict()

export async function GET() {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  }
  if (!canAccessAdmin(current.account)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  try {
    const [templates, assignments, plans] = await Promise.all([
      db.select().from(portfolioTemplates).orderBy(asc(portfolioTemplates.name)),
      db.select().from(membershipPlanPortfolioTemplates),
      db.select({ code: membershipPlans.code, displayName: membershipPlans.displayName, allowPortfolioBuilder: membershipPlans.allowPortfolioBuilder })
        .from(membershipPlans)
        .orderBy(asc(membershipPlans.code)),
    ])
    const planCodesByTemplate = new Map<string, string[]>()
    for (const assignment of assignments) {
      const planCodes = planCodesByTemplate.get(assignment.templateCode) ?? []
      planCodes.push(assignment.planCode)
      planCodesByTemplate.set(assignment.templateCode, planCodes)
    }

    return NextResponse.json({
      templates: templates.map((template) => ({ ...template, planCodes: planCodesByTemplate.get(template.code) ?? [] })),
      totalCount: templates.length,
      plans,
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Portfolio templates could not be loaded:', error)
    return NextResponse.json({ error: 'Portfolio templates could not be loaded. Please try again.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  }
  if (!canAccessAdmin(current.account)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  }

  const body: unknown = await request.json().catch(() => null)
  const parsed = saveTemplateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Enter valid portfolio template details and plan assignments.' }, { status: 400 })

  try {
    const availablePlans = await db.select({ code: membershipPlans.code }).from(membershipPlans)
    const availableCodes = new Set(availablePlans.map((plan) => plan.code))
    if (parsed.data.planCodes.some((code) => !availableCodes.has(code))) {
      return NextResponse.json({ error: 'One or more selected membership plans are no longer available.' }, { status: 400 })
    }

    const code = parsed.data.code ?? `custom-${parsed.data.name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'template'}-${randomUUID().slice(0, 8)}`
    const template = await db.transaction(async (transaction) => {
      const [existing] = await transaction.select({ code: portfolioTemplates.code })
        .from(portfolioTemplates)
        .where(eq(portfolioTemplates.code, code))
        .limit(1)
      if (parsed.data.code && !existing) return null

      if (existing) {
        await transaction.update(portfolioTemplates)
          .set({ name: parsed.data.name, description: parsed.data.description, layout: parsed.data.layout, isActive: parsed.data.isActive, updatedAt: new Date() })
          .where(eq(portfolioTemplates.code, code))
      } else {
        await transaction.insert(portfolioTemplates).values({
          code,
          name: parsed.data.name,
          description: parsed.data.description,
          layout: parsed.data.layout,
          isActive: parsed.data.isActive,
        })
      }

      await transaction.delete(membershipPlanPortfolioTemplates)
        .where(eq(membershipPlanPortfolioTemplates.templateCode, code))
      if (parsed.data.planCodes.length) {
        await transaction.insert(membershipPlanPortfolioTemplates).values(
          parsed.data.planCodes.map((planCode) => ({ planCode, templateCode: code })),
        )
      }
      return code
    })

    if (!template) return NextResponse.json({ error: 'That portfolio template was not found.' }, { status: 404 })
    return NextResponse.json({ saved: true, code: template })
  } catch (error) {
    console.error('Portfolio template could not be saved:', error)
    return NextResponse.json({ error: 'Portfolio template could not be saved. Please try again.' }, { status: 500 })
  }
}
