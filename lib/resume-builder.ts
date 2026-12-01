import { z } from 'zod'

export const resumeContentSchema = z.object({
  fullName: z.string().max(120).default(''),
  headline: z.string().max(180).default(''),
  email: z.string().max(200).default(''),
  phone: z.string().max(80).default(''),
  location: z.string().max(160).default(''),
  linkedin: z.string().max(300).default(''),
  github: z.string().max(300).default(''),
  portfolio: z.string().max(300).default(''),
  summary: z.string().max(2400).default(''),
  objective: z.string().max(1600).default(''),
  yearsExperience: z.string().max(80).default(''),
  experience: z.array(z.object({ role: z.string().max(180), company: z.string().max(180), dates: z.string().max(120), description: z.string().max(2400), achievements: z.string().max(1600).default('') }).strict()).max(30).default([]),
  education: z.array(z.object({ degree: z.string().max(180), school: z.string().max(180), dates: z.string().max(120), specialization: z.string().max(180).default(''), graduationYear: z.string().max(20).default(''), score: z.string().max(80).default('') }).strict()).max(20).default([]),
  skills: z.array(z.string().max(100)).max(80).default([]),
  programmingLanguages: z.array(z.string().max(100)).max(40).default([]),
  frameworks: z.array(z.string().max(100)).max(40).default([]),
  tools: z.array(z.string().max(100)).max(40).default([]),
  softSkills: z.array(z.string().max(100)).max(40).default([]),
  projects: z.array(z.object({ name: z.string().max(180), description: z.string().max(1600), technologies: z.string().max(500).default(''), url: z.string().max(300).default('') }).strict()).max(30).default([]),
  certifications: z.array(z.object({ name: z.string().max(180), issuer: z.string().max(180) }).strict()).max(30).default([]),
  languages: z.array(z.string().max(100)).max(30).default([]),
  awards: z.array(z.string().max(300)).max(30).default([]),
  achievements: z.array(z.string().max(300)).max(30).default([]),
  internships: z.array(z.string().max(500)).max(30).default([]),
  volunteerExperience: z.array(z.string().max(500)).max(30).default([]),
}).strict()

export type ResumeContent = z.infer<typeof resumeContentSchema>

const atsStopWords = new Set(['about', 'after', 'also', 'and', 'are', 'but', 'can', 'for', 'from', 'have', 'into', 'its', 'job', 'our', 'the', 'their', 'this', 'that', 'they', 'was', 'were', 'will', 'with', 'you', 'your', 'years'])

export function calculateKeywordCoverage(jobDescription: string, content: ResumeContent) {
  const terms = [...new Set((jobDescription.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? [])
    .filter((term) => term.length > 2 && !atsStopWords.has(term)))].slice(0, 100)
  if (!terms.length) return null
  const resumeText = [
    content.fullName,
    content.headline,
    content.email,
    content.phone,
    content.location,
    content.linkedin,
    content.github,
    content.portfolio,
    content.objective,
    content.summary,
    content.yearsExperience,
    ...content.experience.flatMap((item) => [item.role, item.company, item.dates, item.description, item.achievements]),
    ...content.education.flatMap((item) => [item.degree, item.specialization, item.school, item.dates, item.graduationYear, item.score]),
    ...content.skills,
    ...content.programmingLanguages,
    ...content.frameworks,
    ...content.tools,
    ...content.softSkills,
    ...content.projects.flatMap((item) => [item.name, item.description, item.technologies, item.url]),
    ...content.certifications.flatMap((item) => [item.name, item.issuer]),
    ...content.languages,
    ...content.awards,
    ...content.achievements,
    ...content.internships,
    ...content.volunteerExperience,
  ].join(' ').toLowerCase()
  const resumeTerms = new Set(resumeText.match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu) ?? [])
  const matched = terms.filter((term) => resumeTerms.has(term)).length
  return Math.round((matched / terms.length) * 100)
}

export const emptyResumeContent: ResumeContent = {
  fullName: '',
  headline: '',
  email: '',
  phone: '',
  location: '',
  linkedin: '',
  github: '',
  portfolio: '',
  summary: '',
  objective: '',
  yearsExperience: '',
  experience: [],
  education: [],
  skills: [],
  programmingLanguages: [],
  frameworks: [],
  tools: [],
  softSkills: [],
  projects: [],
  certifications: [],
  languages: [],
  awards: [],
  achievements: [],
  internships: [],
  volunteerExperience: [],
}
