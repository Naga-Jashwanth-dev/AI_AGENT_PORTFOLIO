export type ResumePortfolioProfile = {
  name: string
  title: string
  location: string
  summary: string
  contactLinks: Array<{ label: string; value: string }>
  experience: Array<{ role: string; company: string; dates: string; description: string }>
  skills: string[]
  education: Array<{ degree: string; school: string; dates: string }>
  highlights: Array<{ title: string; evidence: string }>
  additionalSections: Array<{ title: string; entries: string[] }>
}

type SectionKind = 'summary' | 'experience' | 'skills' | 'education' | 'additional'
type ResumeSection = { title: string; kind: SectionKind; lines: string[] }

const sectionAliases: Record<string, { title: string; kind: SectionKind }> = {
  summary: { title: 'Summary', kind: 'summary' },
  profile: { title: 'Profile', kind: 'summary' },
  'professional summary': { title: 'Professional Summary', kind: 'summary' },
  'career summary': { title: 'Career Summary', kind: 'summary' },
  objective: { title: 'Objective', kind: 'summary' },
  'career objective': { title: 'Career Objective', kind: 'summary' },
  experience: { title: 'Experience', kind: 'experience' },
  'work experience': { title: 'Work Experience', kind: 'experience' },
  'professional experience': { title: 'Professional Experience', kind: 'experience' },
  'employment history': { title: 'Employment History', kind: 'experience' },
  skills: { title: 'Skills', kind: 'skills' },
  'technical skills': { title: 'Technical Skills', kind: 'skills' },
  'core competencies': { title: 'Core Competencies', kind: 'skills' },
  education: { title: 'Education', kind: 'education' },
  'academic background': { title: 'Academic Background', kind: 'education' },
  projects: { title: 'Projects', kind: 'additional' },
  'selected projects': { title: 'Selected Projects', kind: 'additional' },
  certifications: { title: 'Certifications', kind: 'additional' },
  licenses: { title: 'Licenses', kind: 'additional' },
  awards: { title: 'Awards', kind: 'additional' },
  publications: { title: 'Publications', kind: 'additional' },
  languages: { title: 'Languages', kind: 'additional' },
  volunteering: { title: 'Volunteering', kind: 'additional' },
  'volunteer experience': { title: 'Volunteer Experience', kind: 'additional' },
  'additional information': { title: 'Additional Information', kind: 'additional' },
}

function normalizeHeading(value: string) {
  return value
    .trim()
    .replace(/^#+\s*/, '')
    .replace(/:$/, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .replace(/\s+/g, ' ')
}

function isContactLine(value: string) {
  return /(?:\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|https?:\/\/|www\.)/i.test(value)
}

function getContactLinks(text: string) {
  const contacts: ResumePortfolioProfile['contactLinks'] = []
  const seen = new Set<string>()
  const add = (label: string, value: string) => {
    const cleanValue = value.trim().replace(/[),.;]+$/, '')
    const key = cleanValue.toLowerCase()
    if (cleanValue && !seen.has(key)) {
      contacts.push({ label, value: cleanValue })
      seen.add(key)
    }
  }

  for (const match of text.matchAll(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi)) {
    add('Email', match[0])
  }
  for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+/gi)) {
    add('Website', match[0])
  }
  for (const line of text.split(/\r?\n/)) {
    const phoneMatches = line.match(/(?:\+?\d[\d\s().-]{7,}\d)/g) ?? []
    for (const match of phoneMatches) {
      if (match.replace(/\D/g, '').length >= 10) add('Phone', match)
    }
  }

  return contacts.slice(0, 40)
}

function parseSkills(lines: string[]) {
  const skills = lines
    .flatMap((line) => line.split(/[,;|•]/))
    .map((skill) => skill.trim().replace(/^[-*]\s*/, ''))
    .filter(Boolean)
  return Array.from(new Set(skills)).slice(0, 200)
}

export function createPortfolioProfileFromResume(resumeText: string): ResumePortfolioProfile {
  const lines = resumeText
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/^[•*\-–—]+\s*/, ''))
    .filter(Boolean)

  const sections: ResumeSection[] = []
  const headerLines: string[] = []
  for (const line of lines) {
    const section = sectionAliases[normalizeHeading(line)]
    if (section) {
      sections.push({ ...section, lines: [] })
      continue
    }
    const activeSection = sections[sections.length - 1]
    if (activeSection) activeSection.lines.push(line)
    else headerLines.push(line)
  }

  const nameIndex = headerLines.findIndex((line) =>
    line.length <= 100 && !isContactLine(line) && !/\b(resume|curriculum vitae|cv)\b/i.test(line),
  )
  const name = nameIndex >= 0 ? headerLines[nameIndex] : 'Portfolio'
  const title = headerLines.find((line, index) =>
    index !== nameIndex && line.length <= 140 && !isContactLine(line),
  ) ?? 'Professional Portfolio'

  const summaryLines = sections.filter((section) => section.kind === 'summary').flatMap((section) => section.lines)
  const experienceLines = sections.filter((section) => section.kind === 'experience').flatMap((section) => section.lines)
  const educationLines = sections.filter((section) => section.kind === 'education').flatMap((section) => section.lines)
  const skills = parseSkills(sections.filter((section) => section.kind === 'skills').flatMap((section) => section.lines))
  const additionalSections = sections
    .filter((section) => section.kind === 'additional')
    .map((section) => ({ title: section.title, entries: section.lines.slice(0, 100) }))
    .filter((section) => section.entries.length > 0)
    .slice(0, 100)

  const experience = experienceLines.length > 0
    ? [{
      role: experienceLines[0].slice(0, 180),
      company: '',
      dates: '',
      description: experienceLines.slice(1).join(' ').slice(0, 1400),
    }]
    : []
  const education = educationLines.length > 0
    ? [{ degree: educationLines.join(' ').slice(0, 180), school: '', dates: '' }]
    : []

  return {
    name: name.slice(0, 100),
    title: title.slice(0, 140),
    location: '',
    summary: summaryLines.join(' ').slice(0, 900) || 'Portfolio created from the information in the uploaded resume.',
    contactLinks: getContactLinks(resumeText),
    experience,
    skills,
    education,
    highlights: [],
    additionalSections,
  }
}
