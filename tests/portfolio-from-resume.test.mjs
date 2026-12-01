import assert from 'node:assert/strict'
import test from 'node:test'
import { createPortfolioProfileFromResume } from '../lib/portfolio-from-resume.ts'

test('builds a resume-only portfolio without inventing unsupported details', () => {
  const profile = createPortfolioProfileFromResume(`
CHERRY JONES
Senior Product Designer
cherry@example.com
+1 (415) 555-0134

PROFESSIONAL SUMMARY
Product designer focused on accessible tools for small teams.

EXPERIENCE
Product Designer, Acme Studio, 2021–2025
Designed onboarding and collaborated with engineering.

SKILLS
Figma, Prototyping, Accessibility

EDUCATION
BFA, Design, State University

PROJECTS
Community calendar redesign
  `)

  assert.equal(profile.name, 'CHERRY JONES')
  assert.equal(profile.title, 'Senior Product Designer')
  assert.equal(profile.summary, 'Product designer focused on accessible tools for small teams.')
  assert.deepEqual(profile.contactLinks, [
    { label: 'Email', value: 'cherry@example.com' },
    { label: 'Phone', value: '+1 (415) 555-0134' },
  ])
  assert.deepEqual(profile.skills, ['Figma', 'Prototyping', 'Accessibility'])
  assert.equal(profile.experience[0].role, 'Product Designer, Acme Studio, 2021–2025')
  assert.equal(profile.experience[0].company, '')
  assert.equal(profile.experience[0].dates, '')
  assert.equal(profile.experience[0].description, 'Designed onboarding and collaborated with engineering.')
  assert.deepEqual(profile.education, [{ degree: 'BFA, Design, State University', school: '', dates: '' }])
  assert.deepEqual(profile.additionalSections, [{ title: 'Projects', entries: ['Community calendar redesign'] }])
  assert.deepEqual(profile.highlights, [])
})

test('uses neutral labels when a resume has no readable name or summary section', () => {
  const profile = createPortfolioProfileFromResume('Technical skills\nTypeScript, React')

  assert.equal(profile.name, 'Portfolio')
  assert.equal(profile.title, 'Professional Portfolio')
  assert.equal(profile.summary, 'Portfolio created from the information in the uploaded resume.')
  assert.deepEqual(profile.skills, ['TypeScript', 'React'])
})
