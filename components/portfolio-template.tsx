import type { CSSProperties } from 'react'
import type { InferSelectModel } from 'drizzle-orm'
import type { portfolios } from '@/lib/db/schema'
import type { PortfolioLayout } from '@/lib/portfolio-template-types'
import { LegalPolicyLinks } from '@/components/legal-policy-page'

type Portfolio = InferSelectModel<typeof portfolios>

function getContactHref(label: string, value: string) {
  const normalizedValue = value.trim()
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedValue)) return `mailto:${normalizedValue}`

  const phoneDigits = normalizedValue.replace(/\D/g, '')
  if (/phone|mobile|telephone|tel/i.test(label) && /^\+?[\d\s().-]+$/.test(normalizedValue) && phoneDigits.length >= 7 && phoneDigits.length <= 15) {
    return `tel:${normalizedValue.replace(/[^\d+]/g, '')}`
  }

  const hasHttpScheme = /^https?:\/\//i.test(normalizedValue)
  const isBareWebsite = /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#][^\s]*)?$/i.test(normalizedValue)
  if (!hasHttpScheme && !isBareWebsite) return null

  try {
    const url = new URL(hasHttpScheme ? normalizedValue : `https://${normalizedValue}`)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

export function PortfolioTemplate({ profile, layout }: { profile: Portfolio; layout: PortfolioLayout }) {
  const entries = profile.highlights ?? []
  const contacts = entries.filter((item) => item.kind === 'contact' && item.title.trim() && item.evidence.trim())
  const experience = profile.experience.filter((item) => [item.role, item.company, item.dates, item.description].some((value) => value.trim()))
  const skills = profile.skills.map((skill) => skill.trim()).filter(Boolean)
  const education = profile.education.filter((item) => [item.degree, item.school, item.dates].some((value) => value.trim()))
  const highlights = entries.filter((item) => (!item.kind || item.kind === 'highlight') && item.evidence.trim())
  const resumeSections = entries.filter((item) => item.kind === 'resume-section' && item.evidence.trim())
  const resumeSource = entries.find((item) => item.kind === 'resume-source')?.evidence ?? ''

  const portfolioStyle = { '--portfolio-accent': profile.themeColor } as CSSProperties

  return (
    <main className="portfolio-site" data-layout={layout} style={portfolioStyle}>
      <header className="portfolio-topbar">
        <a className="portfolio-brand" href="/">INFINITY CODERS <span>AI</span></a>
        <span className="portfolio-public"><i aria-hidden="true" /> CANDIDATE PORTFOLIO</span>
      </header>

      <section className="portfolio-hero" aria-labelledby="portfolio-name">
        <div className="portfolio-hero-copy">
          <p className="portfolio-overline">A CAREER, TOLD WITH CLARITY</p>
          <h1 id="portfolio-name">{profile.name}</h1>
          <p className="portfolio-title">{profile.title}</p>
          {profile.location && <p className="portfolio-location">{profile.location}</p>}
          <p className="portfolio-summary">{profile.summary}</p>
          <div className="portfolio-stats" aria-label="Portfolio at a glance">
            <div><strong>{experience.length.toString().padStart(2, '0')}</strong><span>ROLES</span></div>
            <div><strong>{skills.length.toString().padStart(2, '0')}</strong><span>SKILLS</span></div>
            <div><strong>{education.length.toString().padStart(2, '0')}</strong><span>EDUCATION</span></div>
          </div>
        </div>
        <div className="portfolio-portrait-wrap">
          <img className="portfolio-portrait" src={`/api/portfolio-photo/${profile.slug}`} alt={`${profile.name} portrait`} />
          <span className="portfolio-portrait-tag">CANDIDATE-OWNED PROFILE</span>
        </div>
      </section>

      {contacts.length > 0 && (
        <section className="portfolio-section" id="portfolio-contact" aria-labelledby="portfolio-contact-title">
          <div className="portfolio-section-heading"><p>CONTACT / 01</p><h2 id="portfolio-contact-title">Get in touch</h2></div>
          <div className="portfolio-section-body portfolio-contact-list">
            {contacts.map((contact, index) => {
              const href = getContactHref(contact.title, contact.evidence)
              const isExternal = href?.startsWith('http://') || href?.startsWith('https://')
              return (
                <div className="portfolio-contact-item" key={`${contact.title}-${index}`}>
                  <span>{contact.title}</span>
                  {href
                    ? <a href={href} target={isExternal ? '_blank' : undefined} rel={isExternal ? 'noreferrer' : undefined}>{contact.evidence}</a>
                    : <p>{contact.evidence}</p>}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {experience.length > 0 && (
        <section className="portfolio-section" id="portfolio-experience" aria-labelledby="portfolio-experience-title">
          <div className="portfolio-section-heading"><p>01 / PROFESSIONAL JOURNEY</p><h2 id="portfolio-experience-title">Experience</h2></div>
          <div className="portfolio-section-body portfolio-experience-list">
            {experience.map((item, index) => (
              <article className="portfolio-experience" key={`${item.company}-${index}`}>
                <div className="portfolio-experience-heading"><div><h3>{item.role || item.company || item.dates}</h3>{item.role && item.company && <p>{item.company}</p>}</div>{item.dates && <span>{item.dates}</span>}</div>
                {item.description.trim() && <p className="portfolio-experience-description">{item.description}</p>}
              </article>
            ))}
          </div>
        </section>
      )}

      {highlights.length > 0 && (
        <section className="portfolio-section" aria-labelledby="portfolio-highlights-title">
          <div className="portfolio-section-heading"><p>02 / PROOF OF WORK</p><h2 id="portfolio-highlights-title">Selected highlights</h2></div>
          <div className="portfolio-section-body portfolio-highlights">
            {highlights.map((item, index) => (
              <article className="portfolio-highlight" key={`${item.title}-${index}`}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <div><h3>{item.title || 'Additional evidence'}</h3><p>{item.evidence}</p></div>
              </article>
            ))}
          </div>
        </section>
      )}

      {resumeSections.map((section, index) => (
        <section className="portfolio-section" key={`${section.title}-${index}`}>
          <div className="portfolio-section-heading"><p>RESUME SECTION / {String(index + 1).padStart(2, '0')}</p><h2>{section.title}</h2></div>
          <div className="portfolio-section-body portfolio-additional-content">
            {section.evidence.split('\n').map((entry) => entry.trim()).filter(Boolean).map((entry, entryIndex) => <p key={`${entryIndex}-${entry.slice(0, 24)}`}>{entry}</p>)}
          </div>
        </section>
      ))}

      {skills.length > 0 && (
        <section className="portfolio-section" aria-labelledby="portfolio-skills-title">
          <div className="portfolio-section-heading"><p>03 / TOOLKIT</p><h2 id="portfolio-skills-title">Areas of focus</h2></div>
          <div className="portfolio-section-body portfolio-skills">{skills.map((skill) => <span key={skill}>{skill}</span>)}</div>
        </section>
      )}

      {education.length > 0 && (
        <section className="portfolio-section" aria-labelledby="portfolio-education-title">
          <div className="portfolio-section-heading"><p>04 / FOUNDATIONS</p><h2 id="portfolio-education-title">Education</h2></div>
          <div className="portfolio-section-body">
            {education.map((item, index) => (
              <article className="portfolio-education" key={`${item.school}-${index}`}>
                <div><h3>{item.degree || item.school || item.dates}</h3>{item.degree && item.school && <p>{item.school}</p>}</div>{item.dates && <span>{item.dates}</span>}
              </article>
            ))}
          </div>
        </section>
      )}

      {resumeSource && (
        <section className="portfolio-section" aria-labelledby="portfolio-source-title">
          <div className="portfolio-section-heading"><p>05 / SOURCE MATERIAL</p><h2 id="portfolio-source-title">Complete resume</h2></div>
          <div className="portfolio-section-body">
            <details className="portfolio-source-details" open>
              <summary>Full extracted text</summary>
              <p className="portfolio-source-note">This text is displayed publicly as provided in the uploaded resume.</p>
              <pre>{resumeSource}</pre>
            </details>
          </div>
        </section>
      )}

      <footer className="portfolio-footer">
        <div className="portfolio-footer-brand">
          <span>INFINITY CODERS <b>AI</b></span>
          <span className="portfolio-footer-tagline">Built around real work. Shared by choice.</span>
        </div>
          <LegalPolicyLinks className="portfolio-footer-policies" />
          <div className="portfolio-footer-credit">
            <p>Developed by INFINITY CODERS</p>
            <ul>
              <li>MEDA NAGA JASHWANTH</li>
              <li>PUTLURU CHARITHA REDDY</li>
            </ul>
          </div>

      </footer>
    </main>
  )
}
