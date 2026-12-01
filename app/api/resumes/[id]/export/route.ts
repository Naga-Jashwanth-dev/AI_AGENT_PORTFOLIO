import { and, eq } from 'drizzle-orm'
import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import PDFDocument from 'pdfkit'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { canAccessAdmin } from '@/lib/auth/admin-policy'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { resumes } from '@/lib/db/schema'
import { resumeContentSchema, type ResumeContent } from '@/lib/resume-builder'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function createPdf(content: ResumeContent, title: string, template: 'modern' | 'classic') {
  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margins: { top: 48, bottom: 48, left: 52, right: 52 }, info: { Title: title, Author: 'INFINITY CODERS AI' } })
    const themeColor = template === 'classic' ? '#475569' : '#0f766e'
    const headerAlign = template === 'classic' ? 'center' : 'left'
    const chunks: Buffer[] = []
    pdf.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
    pdf.once('error', reject)
    pdf.once('end', () => resolve(Buffer.concat(chunks)))

    pdf.font('Helvetica-Bold').fontSize(23).fillColor('#111827').text(content.fullName || title, { align: headerAlign })
    if (content.headline) pdf.moveDown(0.2).font('Helvetica').fontSize(12).fillColor(themeColor).text(content.headline, { align: headerAlign })
    const contact = [content.email, content.phone, content.location, content.linkedin, content.github, content.portfolio].filter(Boolean).join(' · ')
    if (contact) pdf.moveDown(0.3).fontSize(9).fillColor('#475569').text(contact, { align: headerAlign })
    pdf.moveDown(0.6)

    const sections: Array<[string, string[]]> = [
    ['PROFILE', [content.objective, content.summary].filter(Boolean)],
    ['EXPERIENCE', content.experience.flatMap((item) => [`${item.role}${item.company ? ` · ${item.company}` : ''}${item.dates ? ` · ${item.dates}` : ''}`, item.description, item.achievements])],
    ['EDUCATION', content.education.map((item) => [item.degree, item.specialization, item.school, item.dates, item.graduationYear, item.score].filter(Boolean).join(' · '))],
    ['SKILLS', [...content.skills, ...content.programmingLanguages, ...content.frameworks, ...content.tools, ...content.softSkills].length ? [[...content.skills, ...content.programmingLanguages, ...content.frameworks, ...content.tools, ...content.softSkills].join(' · ')] : []],
    ['PROJECTS', content.projects.flatMap((item) => [item.name, item.description, item.technologies, item.url])],
    ['CERTIFICATIONS', content.certifications.map((item) => `${item.name}${item.issuer ? ` · ${item.issuer}` : ''}`)],
    ['ADDITIONAL INFORMATION', [...content.languages, ...content.awards, ...content.achievements, ...content.internships, ...content.volunteerExperience]],
    ]
    for (const [heading, entries] of sections) {
      if (!entries.length) continue
      pdf.font('Helvetica-Bold').fontSize(11).fillColor(themeColor).text(heading, { characterSpacing: 0.8 })
      pdf.moveDown(0.25)
      for (const entry of entries) {
        pdf.font('Helvetica').fontSize(9.5).fillColor('#1f2937').text(entry, { lineGap: 2 })
        pdf.moveDown(0.25)
      }
      pdf.moveDown(0.35)
    }
    pdf.end()
  })
}

async function createDocx(content: ResumeContent, title: string, template: 'modern' | 'classic') {
  const themeColor = template === 'classic' ? '475569' : '0F766E'
  const alignment = template === 'classic' ? AlignmentType.CENTER : AlignmentType.LEFT
  const children: Paragraph[] = [new Paragraph({ alignment, children: [new TextRun({ text: content.fullName || title, bold: true, size: 36, color: '111827' })] })]
  if (content.headline) children.push(new Paragraph({ alignment, children: [new TextRun({ text: content.headline, color: themeColor })] }))
  const contact = [content.email, content.phone, content.location, content.linkedin, content.github, content.portfolio].filter(Boolean).join(' · ')
  if (contact) children.push(new Paragraph({ alignment, children: [new TextRun({ text: contact, color: '475569' })] }))

  const sections: Array<[string, string[]]> = [
    ['Profile', [content.objective, content.summary].filter(Boolean)],
    ['Experience', content.experience.flatMap((item) => [`${item.role}${item.company ? ` · ${item.company}` : ''}${item.dates ? ` · ${item.dates}` : ''}`, item.description, item.achievements])],
    ['Education', content.education.map((item) => [item.degree, item.specialization, item.school, item.dates, item.graduationYear, item.score].filter(Boolean).join(' · '))],
    ['Skills', [...content.skills, ...content.programmingLanguages, ...content.frameworks, ...content.tools, ...content.softSkills].length ? [[...content.skills, ...content.programmingLanguages, ...content.frameworks, ...content.tools, ...content.softSkills].join(' · ')] : []],
    ['Projects', content.projects.flatMap((item) => [item.name, item.description, item.technologies, item.url])],
    ['Certifications', content.certifications.map((item) => `${item.name}${item.issuer ? ` · ${item.issuer}` : ''}`)],
    ['Additional information', [...content.languages, ...content.awards, ...content.achievements, ...content.internships, ...content.volunteerExperience]],
  ]
  for (const [heading, entries] of sections) {
    if (!entries.length) continue
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: heading, bold: true, color: themeColor })] }))
    for (const entry of entries) children.push(new Paragraph({ text: entry, spacing: { after: 100 } }))
  }
  return Packer.toBuffer(new Document({ creator: 'INFINITY CODERS AI', title, sections: [{ children }] }))
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) return NextResponse.json({ error: 'Sign in to export a resume.' }, { status: 401 })
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Resume not found.' }, { status: 404 })

  const isAdmin = canAccessAdmin(current.account)
  const filters = isAdmin ? eq(resumes.id, id) : and(eq(resumes.id, id), eq(resumes.ownerUserId, current.account.id))
  const [resume] = await db.select({ id: resumes.id, title: resumes.title, content: resumes.content }).from(resumes).where(filters).limit(1)
  if (!resume) return NextResponse.json({ error: 'Resume not found.' }, { status: 404 })

  const content = resumeContentSchema.safeParse(resume.content)
  if (!content.success) return NextResponse.json({ error: 'This saved resume cannot be exported.' }, { status: 422 })
  const searchParams = new URL(request.url).searchParams
  const format = searchParams.get('format')
  const templateParam = searchParams.get('template') ?? 'modern'
  if (format !== 'pdf' && format !== 'docx') return NextResponse.json({ error: 'Choose PDF or DOCX format.' }, { status: 400 })
  if (templateParam !== 'modern' && templateParam !== 'classic') return NextResponse.json({ error: 'Choose a valid resume template.' }, { status: 400 })
  const template = templateParam

  const safeName = (resume.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'resume')
  const file = format === 'pdf' ? await createPdf(content.data, resume.title, template) : await createDocx(content.data, resume.title, template)
  return new NextResponse(file, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="${safeName}.${format}"`,
      'Content-Type': format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  })
}
