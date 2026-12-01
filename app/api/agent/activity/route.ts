import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import PDFDocument from 'pdfkit'
import { NextResponse } from 'next/server'
import { getCurrentAccount } from '@/lib/auth/admin'
import { db } from '@/lib/db'
import { agentActivity, chatConversations, chatMessages } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const activitySelection = {
  id: agentActivity.id,
  conversationId: agentActivity.conversationId,
  messageId: agentActivity.messageId,
  eventType: agentActivity.eventType,
  status: agentActivity.status,
  summary: agentActivity.summary,
  details: agentActivity.details,
  createdAt: agentActivity.createdAt,
}

type ActivityRecord = {
  id: string
  conversationId: string | null
  messageId: string | null
  eventType: string
  status: string
  summary: string
  details: Record<string, unknown>
  createdAt: Date
}

function activityLabel(value: string) {
  return value.replaceAll('_', ' ').replaceAll('-', ' ').replace(/\s+/g, ' ').trim()
}

function formatActivityDate(value: Date) {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(value)
}

async function createActivityWordDocument(activities: ActivityRecord[]) {
  const exportedAt = formatActivityDate(new Date())
  const children = [
    new Paragraph({ text: 'INFINITY CODERS AI', heading: HeadingLevel.TITLE }),
    new Paragraph({ text: 'Agent Activity Report', heading: HeadingLevel.HEADING_1 }),
    new Paragraph({ children: [new TextRun({ text: `Exported ${exportedAt} UTC · ${activities.length} events`, color: '64748B' })] }),
  ]

  if (!activities.length) children.push(new Paragraph({ text: 'No agent activity has been recorded.' }))
  for (const activity of activities) {
    children.push(
      new Paragraph({ text: activityLabel(activity.eventType), heading: HeadingLevel.HEADING_2 }),
      new Paragraph({ children: [new TextRun({ text: `Status: ${activityLabel(activity.status)} · ${formatActivityDate(activity.createdAt)} UTC`, color: '475569' })] }),
      new Paragraph({ text: activity.summary }),
    )
    if (Object.keys(activity.details ?? {}).length) {
      children.push(new Paragraph({ children: [new TextRun({ text: `Details: ${JSON.stringify(activity.details, null, 2)}`, font: 'Consolas', size: 18 })] }))
    }
  }

  return Packer.toBuffer(new Document({
    creator: 'INFINITY CODERS AI',
    title: 'Agent Activity Report',
    sections: [{ children }],
  }))
}

async function createActivityPdf(activities: ActivityRecord[]) {
  return new Promise<Buffer>((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margins: { top: 52, bottom: 52, left: 52, right: 52 }, info: { Title: 'Agent Activity Report', Author: 'INFINITY CODERS AI' } })
    const chunks: Buffer[] = []
    pdf.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
    pdf.once('error', reject)
    pdf.once('end', () => resolve(Buffer.concat(chunks)))

    pdf.font('Helvetica-Bold').fontSize(22).fillColor('#0F172A').text('Agent Activity Report')
    pdf.moveDown(0.4)
    pdf.font('Helvetica').fontSize(10).fillColor('#475569').text(`INFINITY CODERS AI · Exported ${formatActivityDate(new Date())} UTC · ${activities.length} events`)
    pdf.moveDown(1)

    if (!activities.length) pdf.font('Helvetica').fontSize(11).fillColor('#1E293B').text('No agent activity has been recorded.')
    for (const activity of activities) {
      pdf.font('Helvetica-Bold').fontSize(13).fillColor('#0F766E').text(activityLabel(activity.eventType))
      pdf.moveDown(0.2)
      pdf.font('Helvetica').fontSize(9).fillColor('#64748B').text(`Status: ${activityLabel(activity.status)} · ${formatActivityDate(activity.createdAt)} UTC`)
      pdf.moveDown(0.25)
      pdf.font('Helvetica').fontSize(10).fillColor('#1E293B').text(activity.summary, { lineGap: 3 })
      if (Object.keys(activity.details ?? {}).length) {
        pdf.moveDown(0.2)
        pdf.font('Courier').fontSize(8).fillColor('#475569').text(`Details: ${JSON.stringify(activity.details, null, 2)}`, { lineGap: 2 })
      }
      pdf.moveDown(0.8)
    }
    pdf.end()
  })
}

export async function GET(request: Request) {
  const current = await getCurrentAccount()
  if (!current.authenticated || !current.account?.id) {
    return NextResponse.json({ error: 'Sign in to view your agent activity.' }, { status: 401 })
  }

  const userId = current.account.id
  const activityQuery = db
    .select(activitySelection)
    .from(agentActivity)
    .where(eq(agentActivity.userId, userId))
    .orderBy(desc(agentActivity.createdAt))

  const url = new URL(request.url)
  const format = url.searchParams.get('format')
  if (format === 'json') {
    const records = await activityQuery
    const conversations = await db
      .select({
        id: chatConversations.id,
        title: chatConversations.title,
        createdAt: chatConversations.createdAt,
        updatedAt: chatConversations.updatedAt,
      })
      .from(chatConversations)
      .where(eq(chatConversations.userId, userId))
      .orderBy(asc(chatConversations.createdAt))
    const messages = conversations.length ? await db
      .select({
        id: chatMessages.id,
        conversationId: chatMessages.conversationId,
        role: chatMessages.role,
        content: chatMessages.content,
        attachmentName: chatMessages.attachmentName,
        createdAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .where(and(eq(chatMessages.userId, userId), inArray(chatMessages.conversationId, conversations.map((conversation) => conversation.id))))
      .orderBy(asc(chatMessages.createdAt)) : []

    return new NextResponse(JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), activities: records, conversations, messages }), {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'attachment; filename="infinity-coders-agent-activity.json"',
        'Content-Type': 'application/json; charset=utf-8',
      },
    })
  }

  if (format === 'pdf' || format === 'word') {
    const activities = await activityQuery
    const isPdf = format === 'pdf'
    const file = isPdf ? await createActivityPdf(activities) : await createActivityWordDocument(activities)
    const filename = `infinity-coders-agent-activity.${isPdf ? 'pdf' : 'docx'}`
    return new NextResponse(file, {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Type': isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    })
  }

  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 100, 1), 200)
  const activities = await activityQuery.limit(limit)
  return NextResponse.json({ activities }, { headers: { 'Cache-Control': 'private, no-store' } })
}
