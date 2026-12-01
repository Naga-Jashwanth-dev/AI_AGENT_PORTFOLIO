import { get } from '@vercel/blob'
import PptxGenJS from 'pptxgenjs'
import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth/server'
import { db } from '@/lib/db'
import { portfolios } from '@/lib/db/schema'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const idSchema = z.string().uuid()
type RouteContext = { params: Promise<{ id: string }> }

const clean = (value: string | null | undefined) => value?.trim() || ''
const safeColor = (value: string) => /^#[\da-f]{6}$/i.test(value) ? value.slice(1).toUpperCase() : 'B85E42'

function getImageDimensions(bytes: Buffer, contentType: string) {
  if (contentType === 'image/png' && bytes.length >= 24) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
  }
  if (contentType !== 'image/jpeg') return null

  let offset = 2
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]
    const segmentLength = bytes.readUInt16BE(offset + 2)
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) }
    }
    offset += segmentLength + 2
  }
  return null
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })
  }

  const sessionResult = await auth.getSession()
  const ownerUserId = sessionResult.error ? undefined : sessionResult.data?.user?.id
  const [portfolio] = await db
    .select({
      ownerUserId: portfolios.ownerUserId,
      published: portfolios.published,
      slug: portfolios.slug,
      name: portfolios.name,
      title: portfolios.title,
      themeColor: portfolios.themeColor,
      location: portfolios.location,
      summary: portfolios.summary,
      experience: portfolios.experience,
      skills: portfolios.skills,
      education: portfolios.education,
      highlights: portfolios.highlights,
      photoPath: portfolios.photoPath,
    })
    .from(portfolios)
    .where(eq(portfolios.id, id))
    .limit(1)

  if (!portfolio || (!portfolio.published && portfolio.ownerUserId !== ownerUserId)) {
    return NextResponse.json({ error: 'Portfolio not found.' }, { status: 404 })
  }

  const accent = safeColor(portfolio.themeColor)
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.author = 'INFINITY CODERS AI'
  pptx.subject = `${portfolio.name} — candidate portfolio`
  pptx.title = `${portfolio.name} Portfolio`
  pptx.company = 'INFINITY CODERS AI'
  pptx.theme = {
    headFontFace: 'Aptos Display',
    bodyFontFace: 'Aptos',
  }

  const W = 13.333
  const H = 7.5
  const ink = '202226'
  const muted = '737780'
  const paper = 'F8F7F4'
  const line = 'E7E4DF'
  const experience = portfolio.experience.filter((item) => [item.role, item.company, item.dates, item.description].some((value) => clean(value)))
  const skills = portfolio.skills.map(clean).filter(Boolean)
  const education = portfolio.education.filter((item) => [item.degree, item.school, item.dates].some((value) => clean(value)))
  const sectionEntries = portfolio.highlights.filter((item) => item.kind === 'resume-section' && (clean(item.title) || clean(item.evidence)))
  const contactEntries = portfolio.highlights.filter((item) => item.kind === 'contact' && clean(item.title) && clean(item.evidence))
  const highlights = portfolio.highlights.filter((item) => (!item.kind || item.kind === 'highlight') && (clean(item.title) || clean(item.evidence)))

  let portraitData: string | undefined
  let portraitDimensions: { width: number; height: number } | null = null
  if (portfolio.photoPath) {
    try {
      const isPrivatePortfolioPhoto = /^candidate-portraits\/[a-zA-Z0-9._-]+$/.test(portfolio.photoPath)
      let bytes: Buffer | undefined
      let contentType: string | undefined

      if (isPrivatePortfolioPhoto) {
        const result = await get(portfolio.photoPath, { access: 'private' })
        if (result?.statusCode === 200) {
          bytes = Buffer.from(await new Response(result.stream).arrayBuffer())
          contentType = result.blob.contentType.toLowerCase()
        }
      } else {
        const photoUrl = new URL(portfolio.photoPath)
        if (photoUrl.protocol === 'https:' && photoUrl.hostname.endsWith('.public.blob.vercel-storage.com')) {
          const response = await fetch(photoUrl, { cache: 'no-store' })
          contentType = response.headers.get('content-type')?.toLowerCase()
          if (response.ok) bytes = Buffer.from(await response.arrayBuffer())
        }
      }

      if (bytes && bytes.byteLength <= 8 * 1024 * 1024 && contentType && /^image\/(jpeg|png)$/.test(contentType)) {
        portraitDimensions = getImageDimensions(bytes, contentType)
        if (portraitDimensions?.width && portraitDimensions.height) {
          portraitData = `data:${contentType};base64,${bytes.toString('base64')}`
        }
      }
    } catch {
      portraitData = undefined
    }
  }

  function addFooter(slide: PptxGenJS.Slide, page: number) {
    slide.addShape(pptx.ShapeType.line, { x: 0.65, y: 7.03, w: 12.03, h: 0, line: { color: line, width: 1 } })
    slide.addText('INFINITY CODERS  AI', { x: 0.68, y: 7.1, w: 4.3, h: 0.16, fontFace: 'Aptos', fontSize: 8, bold: true, charSpacing: 1.5, color: muted, margin: 0 })
    slide.addText(`${portfolio.name}  /  ${String(page).padStart(2, '0')}`, { x: 8.4, y: 7.1, w: 4.2, h: 0.16, fontFace: 'Aptos', fontSize: 8, color: muted, align: 'right', margin: 0 })
  }

  function addSectionHeading(slide: PptxGenJS.Slide, eyebrow: string, heading: string) {
    slide.addText(eyebrow.toUpperCase(), { x: 0.72, y: 0.53, w: 10.8, h: 0.2, fontFace: 'Aptos', fontSize: 8, bold: true, charSpacing: 2.2, color: accent, margin: 0 })
    slide.addText(heading, { x: 0.7, y: 0.92, w: 11.8, h: 0.6, fontFace: 'Aptos Display', fontSize: 29, bold: true, color: ink, breakLine: false, margin: 0, fit: 'shrink' })
    slide.addShape(pptx.ShapeType.line, { x: 0.72, y: 1.7, w: 11.9, h: 0, line: { color: line, width: 1 } })
  }

  function addBase() {
    const slide = pptx.addSlide()
    slide.background = { color: paper }
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.14, h: H, line: { color: accent, transparency: 100 }, fill: { color: accent } })
    return slide
  }

  const cover = addBase()
  cover.addText('A CAREER, TOLD WITH CLARITY', { x: 0.82, y: 0.62, w: 6.8, h: 0.22, fontFace: 'Aptos', fontSize: 9, bold: true, charSpacing: 2.5, color: accent, margin: 0 })
  cover.addText(clean(portfolio.name), { x: 0.78, y: 1.2, w: portraitData ? 7.4 : 10.5, h: 1.05, fontFace: 'Aptos Display', fontSize: 40, bold: true, color: ink, breakLine: false, margin: 0, fit: 'shrink' })
  cover.addText(clean(portfolio.title), { x: 0.82, y: 2.4, w: portraitData ? 7.3 : 10.7, h: 0.42, fontFace: 'Aptos Display', fontSize: 21, color: accent, margin: 0, fit: 'shrink' })
  if (clean(portfolio.location)) cover.addText(clean(portfolio.location), { x: 0.84, y: 2.91, w: 6.7, h: 0.24, fontFace: 'Aptos', fontSize: 11, color: muted, margin: 0 })
  cover.addText(clean(portfolio.summary), { x: 0.82, y: 3.45, w: portraitData ? 7.2 : 10.8, h: 1.32, fontFace: 'Aptos', fontSize: 15, color: ink, breakLine: false, valign: 'top', margin: 0, fit: 'shrink', paraSpaceAfter: 6 })

  if (portraitData && portraitDimensions) {
    const scale = Math.min(3 / portraitDimensions.width, 3.85 / portraitDimensions.height)
    const imageWidth = portraitDimensions.width * scale
    const imageHeight = portraitDimensions.height * scale
    cover.addImage({ data: portraitData, x: 9.25 + (3 - imageWidth) / 2, y: 0.85 + (3.85 - imageHeight) / 2, w: imageWidth, h: imageHeight })
    cover.addShape(pptx.ShapeType.rect, { x: 9.25, y: 4.75, w: 3.0, h: 0.06, line: { color: accent, transparency: 100 }, fill: { color: accent } })
  }

  const stats = [
    { value: experience.length, label: 'ROLES' },
    { value: skills.length, label: 'SKILLS' },
    { value: education.length, label: 'EDUCATION' },
  ]
  stats.forEach((stat, index) => {
    const x = 0.82 + index * 2.25
    cover.addText(String(stat.value).padStart(2, '0'), { x, y: 5.28, w: 0.78, h: 0.46, fontFace: 'Aptos Display', fontSize: 25, bold: true, color: ink, margin: 0 })
    cover.addText(stat.label, { x, y: 5.83, w: 1.5, h: 0.18, fontFace: 'Aptos', fontSize: 8, bold: true, charSpacing: 1.5, color: muted, margin: 0 })
  })
  cover.addShape(pptx.ShapeType.line, { x: 0.82, y: 6.52, w: 11.7, h: 0, line: { color: line, width: 1 } })
  cover.addText('INFINITY CODERS  AI', { x: 0.82, y: 6.77, w: 4, h: 0.2, fontFace: 'Aptos', fontSize: 9, bold: true, charSpacing: 1.8, color: muted, margin: 0 })
  cover.addText('CANDIDATE PORTFOLIO', { x: 8.3, y: 6.77, w: 4.2, h: 0.2, fontFace: 'Aptos', fontSize: 8, bold: true, charSpacing: 1.7, color: accent, align: 'right', margin: 0 })

  let page = 2
  for (let start = 0; start < contactEntries.length; start += 8) {
    const slide = addBase()
    addSectionHeading(slide, 'Contact details', 'Get in touch')
    contactEntries.slice(start, start + 8).forEach((item, index) => {
      const y = 2.0 + index * 0.54
      slide.addText(clean(item.title), { x: 0.84, y, w: 2.2, h: 0.24, fontFace: 'Aptos', fontSize: 10, bold: true, color: accent, margin: 0, fit: 'shrink' })
      slide.addText(clean(item.evidence), { x: 3.1, y, w: 8.9, h: 0.34, fontFace: 'Aptos', fontSize: 11, color: ink, margin: 0, fit: 'shrink', breakLine: false })
    })
    addFooter(slide, page++)
  }

  for (let start = 0; start < experience.length; start += 3) {
    const slide = addBase()
    addSectionHeading(slide, '01 / Professional journey', 'Experience')
    const items = experience.slice(start, start + 3)
    items.forEach((item, index) => {
      const y = 2.0 + index * 1.55
      const role = clean(item.role) || clean(item.company) || clean(item.dates)
      const details = [clean(item.role) ? clean(item.company) : '', clean(item.dates)].filter(Boolean).join('  /  ')
      slide.addText(role, { x: 0.82, y, w: 7.7, h: 0.3, fontFace: 'Aptos Display', fontSize: 17, bold: true, color: ink, margin: 0, fit: 'shrink' })
      if (details) slide.addText(details, { x: 0.83, y: y + 0.39, w: 7.7, h: 0.2, fontFace: 'Aptos', fontSize: 10, bold: true, color: accent, margin: 0, fit: 'shrink' })
      if (clean(item.description)) slide.addText(clean(item.description), { x: 0.83, y: y + 0.7, w: 11.4, h: 0.58, fontFace: 'Aptos', fontSize: 11, color: muted, valign: 'top', margin: 0, fit: 'shrink', breakLine: false })
      if (index < items.length - 1) slide.addShape(pptx.ShapeType.line, { x: 0.83, y: y + 1.35, w: 11.55, h: 0, line: { color: line, width: 1 } })
    })
    addFooter(slide, page++)
  }

  for (let start = 0; start < highlights.length; start += 4) {
    const slide = addBase()
    addSectionHeading(slide, '02 / Proof of work', 'Selected highlights')
    highlights.slice(start, start + 4).forEach((item, index) => {
      const y = 2.0 + index * 1.13
      slide.addText(String(start + index + 1).padStart(2, '0'), { x: 0.84, y: y + 0.03, w: 0.42, h: 0.28, fontFace: 'Aptos Display', fontSize: 14, bold: true, color: accent, margin: 0 })
      slide.addText(clean(item.title) || 'Additional evidence', { x: 1.48, y, w: 10.7, h: 0.28, fontFace: 'Aptos Display', fontSize: 15, bold: true, color: ink, margin: 0, fit: 'shrink' })
      if (clean(item.evidence)) slide.addText(clean(item.evidence), { x: 1.5, y: y + 0.38, w: 10.65, h: 0.58, fontFace: 'Aptos', fontSize: 10, color: muted, valign: 'top', margin: 0, fit: 'shrink' })
    })
    addFooter(slide, page++)
  }

  sectionEntries.forEach((section, sectionIndex) => {
    const lines = section.evidence.split('\n').map((entry) => entry.trim()).filter(Boolean)
    for (let start = 0; start < lines.length; start += 7) {
      const slide = addBase()
      addSectionHeading(slide, `Resume section / ${String(sectionIndex + 1).padStart(2, '0')}`, clean(section.title) || 'Additional information')
      slide.addText(lines.slice(start, start + 7).map((lineText) => `•  ${lineText}`).join('\n'), { x: 0.86, y: 2.0, w: 11.1, h: 4.45, fontFace: 'Aptos', fontSize: 14, color: ink, breakLine: false, valign: 'top', margin: 0.04, paraSpaceAfter: 12, fit: 'shrink' })
      addFooter(slide, page++)
    }
  })

  for (let start = 0; start < skills.length; start += 18) {
    const slide = addBase()
    addSectionHeading(slide, '03 / Toolkit', 'Areas of focus')
    skills.slice(start, start + 18).forEach((skill, index) => {
      const column = index % 3
      const row = Math.floor(index / 3)
      const x = 0.84 + column * 3.9
      const y = 2.05 + row * 0.67
      slide.addShape(pptx.ShapeType.roundRect, { x, y, w: 3.7, h: 0.44, rectRadius: 0.06, line: { color: line, width: 1 }, fill: { color: 'FFFFFF' } })
      slide.addText(skill, { x: x + 0.15, y: y + 0.12, w: 3.4, h: 0.18, fontFace: 'Aptos', fontSize: 10, color: ink, align: 'center', margin: 0, fit: 'shrink' })
    })
    addFooter(slide, page++)
  }

  for (let start = 0; start < education.length; start += 5) {
    const slide = addBase()
    addSectionHeading(slide, '04 / Foundations', 'Education')
    education.slice(start, start + 5).forEach((item, index) => {
      const y = 2.05 + index * 0.9
      const heading = clean(item.degree) || clean(item.school) || clean(item.dates)
      const details = [clean(item.degree) ? clean(item.school) : '', clean(item.dates)].filter(Boolean).join('  /  ')
      slide.addText(heading, { x: 0.84, y, w: 10.8, h: 0.28, fontFace: 'Aptos Display', fontSize: 15, bold: true, color: ink, margin: 0, fit: 'shrink' })
      if (details) slide.addText(details, { x: 0.85, y: y + 0.37, w: 10.8, h: 0.2, fontFace: 'Aptos', fontSize: 10, color: muted, margin: 0, fit: 'shrink' })
    })
    addFooter(slide, page++)
  }

  try {
    const buffer = await pptx.write({ outputType: 'nodebuffer' }) as Buffer
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'Content-Disposition': `attachment; filename="${portfolio.slug}-portfolio.pptx"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(portfolio.published
          ? {
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Expose-Headers': 'Content-Disposition',
            }
          : {}),
      },
    })
  } catch {
    return NextResponse.json({ error: 'The PowerPoint could not be prepared. Please try again.' }, { status: 500 })
  }
}
