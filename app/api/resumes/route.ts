import { and, desc, eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { getCurrentAccount } from '@/lib/auth/admin'
import { isSameOriginRequest } from '@/lib/membership-billing'
import { db } from '@/lib/db'
import { authUsers, resumes } from '@/lib/db/schema'
import { calculateKeywordCoverage, resumeContentSchema } from '@/lib/resume-builder'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const saveSchema = z.object({
  ownerUserId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(160),
  content: resumeContentSchema,
  jobDescription: z.string().max(12000).nullable().optional(),
}).strict()

const updateSchema = saveSchema.extend({ id: z.string().uuid() }).strict()
const deleteSchema = z.object({ id: z.string().uuid() }).strict()

export async function GET() {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) return NextResponse.json({ error: 'Sign in to access saved resumes.' }, { status: 401 })
  const isAdmin = canAccessAdmin(current.account)

  try {
    const [records, accounts] = await Promise.all([
      db.select({
        id: resumes.id,
        ownerUserId: resumes.ownerUserId,
        createdByUserId: resumes.createdByUserId,
        title: resumes.title,
        content: resumes.content,
        jobDescription: resumes.jobDescription,
        atsScore: resumes.atsScore,
        createdAt: resumes.createdAt,
        updatedAt: resumes.updatedAt,
        ownerName: authUsers.name,
        ownerEmail: authUsers.email,
      })
        .from(resumes)
        .leftJoin(authUsers, eq(resumes.ownerUserId, authUsers.id))
        .where(isAdmin ? undefined : eq(resumes.ownerUserId, current.account.id))
        .orderBy(desc(resumes.updatedAt)),
      isAdmin
        ? db.select({ id: authUsers.id, name: authUsers.name, email: authUsers.email }).from(authUsers).orderBy(authUsers.name)
        : Promise.resolve([]),
    ])

    return NextResponse.json({ resumes: records, accounts })
  } catch (error) {
    console.error('Saved resumes could not be loaded:', error)
    return NextResponse.json({ error: 'Saved resumes could not be loaded.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) return NextResponse.json({ error: 'Sign in before saving a resume.' }, { status: 401 })
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  const body = await request.json().catch(() => null)
  const parsed = saveSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Check the resume fields and try again.' }, { status: 400 })

  const isAdmin = canAccessAdmin(current.account)
  const ownerUserId = isAdmin ? parsed.data.ownerUserId ?? current.account.id : current.account.id
  try {
    const [saved] = await db.insert(resumes).values({
      ownerUserId,
      createdByUserId: current.account.id,
      title: parsed.data.title,
      content: parsed.data.content,
      jobDescription: parsed.data.jobDescription ?? null,
      atsScore: calculateKeywordCoverage(parsed.data.jobDescription ?? '', parsed.data.content),
    }).returning()
    return NextResponse.json({ resume: saved }, { status: 201 })
  } catch (error) {
    console.error('Resume could not be saved:', error)
    return NextResponse.json({ error: 'Resume could not be saved. Please try again.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) return NextResponse.json({ error: 'Sign in before updating a resume.' }, { status: 401 })
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  const body = await request.json().catch(() => null)
  const parsed = updateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Check the resume fields and try again.' }, { status: 400 })

  const isAdmin = canAccessAdmin(current.account)
  const filters = isAdmin
    ? eq(resumes.id, parsed.data.id)
    : and(eq(resumes.id, parsed.data.id), eq(resumes.ownerUserId, current.account.id))

  try {
    const [updated] = await db.update(resumes).set({
      title: parsed.data.title,
      content: parsed.data.content,
      jobDescription: parsed.data.jobDescription ?? null,
      atsScore: calculateKeywordCoverage(parsed.data.jobDescription ?? '', parsed.data.content),
      updatedAt: new Date(),
    }).where(filters).returning()
    if (!updated) return NextResponse.json({ error: 'Resume not found.' }, { status: 404 })
    return NextResponse.json({ resume: updated })
  } catch (error) {
    console.error('Resume could not be updated:', error)
    return NextResponse.json({ error: 'Resume could not be updated. Please try again.' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) return NextResponse.json({ error: 'Sign in before deleting a resume.' }, { status: 401 })
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403 })

  const body = await request.json().catch(() => null)
  const parsed = deleteSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid resume.' }, { status: 400 })

  const filters = canAccessAdmin(current.account)
    ? eq(resumes.id, parsed.data.id)
    : and(eq(resumes.id, parsed.data.id), eq(resumes.ownerUserId, current.account.id))

  try {
    const [deleted] = await db.delete(resumes).where(filters).returning({ id: resumes.id })
    if (!deleted) return NextResponse.json({ error: 'Resume not found.' }, { status: 404 })
    return NextResponse.json({ deleted: true })
  } catch (error) {
    console.error('Resume could not be deleted:', error)
    return NextResponse.json({ error: 'Resume could not be deleted. Please try again.' }, { status: 500 })
  }
}
