'use client'

import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Check, FileText, LoaderCircle, Plus, Save, Sparkles, Target, Trash2 } from 'lucide-react'
import useSWR from 'swr'
import { calculateKeywordCoverage, emptyResumeContent, resumeContentSchema, type ResumeContent } from '@/lib/resume-builder'
import { supportedResumeExtensions } from '@/lib/resume-file-types'

type ResumeAccount = { id: string; name: string; email: string }
type SavedResume = {
  id: string
  ownerUserId: string
  title: string
  content: ResumeContent
  jobDescription: string | null
  atsScore: number | null
  createdAt: string
  updatedAt: string
  ownerName: string | null
  ownerEmail: string | null
}
type ResumeResponse = { resumes: SavedResume[]; accounts: ResumeAccount[] }
type GeneratedResume = { title: string; content: ResumeContent; atsScore: number | null; jobDescription: string | null; resumeUsage?: { used: number; limit: number } | null }

async function fetchResumes(url: string): Promise<ResumeResponse> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  const result = await response.json().catch(() => null)
  if (!response.ok) throw new Error(result?.error || 'Saved resumes could not be loaded.')
  return result as ResumeResponse
}

export function ResumeBuilder({ userId, isAdmin }: { userId?: string | null; isAdmin: boolean }) {
  const { data, error: loadError, isLoading, mutate } = useSWR<ResumeResponse>(userId ? '/api/resumes' : null, fetchResumes)
  const [ownerUserId, setOwnerUserId] = useState(userId ?? '')
  const [selectedId, setSelectedId] = useState('')
  const [title, setTitle] = useState('Untitled resume')
  const [content, setContent] = useState<ResumeContent>(emptyResumeContent)
  const [jobDescription, setJobDescription] = useState('')
  const [sourceNotes, setSourceNotes] = useState('')
  const [resumeFile, setResumeFile] = useState<File | null>(null)
  const [template, setTemplate] = useState<'modern' | 'classic' | 'fresher'>('modern')
  const [activeStep, setActiveStep] = useState(1)
  const [busy, setBusy] = useState<'generate' | 'save' | 'delete' | 'pdf' | 'docx' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (isAdmin && !ownerUserId && data?.accounts.length) setOwnerUserId(data.accounts[0].id)
    if (!isAdmin && userId && ownerUserId !== userId) setOwnerUserId(userId)
  }, [data?.accounts, isAdmin, ownerUserId, userId])

  const visibleResumes = (data?.resumes ?? []).filter((resume) => !isAdmin || resume.ownerUserId === ownerUserId)
  const liveAtsScore = calculateKeywordCoverage(jobDescription, content)
  const exportTemplate = template === 'fresher' ? 'modern' : template
  const targetRole = content.headline.trim() || content.experience.find((item) => item.role.trim())?.role.trim() || 'the target role'
  const relevantSkills = [...content.skills, ...content.programmingLanguages, ...content.frameworks, ...content.tools].filter(Boolean).slice(0, 4)
  const latestRole = content.experience.find((item) => item.role.trim())?.role.trim()
  const latestCompany = content.experience.find((item) => item.role.trim())?.company.trim()
  const keyAchievement = content.experience.find((item) => item.achievements.trim())?.achievements.trim()
  const featuredProject = content.projects.find((item) => item.name.trim())?.name.trim()
  const qualification = content.education.find((item) => item.degree.trim())
  const objectiveSuggestion = `Seeking ${content.headline.trim() ? `a ${content.headline.trim()} opportunity` : 'a role aligned with my background'}${relevantSkills.length ? ` to apply my experience in ${relevantSkills.join(', ')}` : ''}${content.yearsExperience.trim() ? ` and ${content.yearsExperience.trim()} of professional experience` : ''}. Eager to contribute to a team, solve meaningful challenges, and continue growing${qualification?.specialization ? ` in ${qualification.specialization}` : ''}.`
  const summaryDetails = [
    latestRole ? `Experienced ${latestRole}${latestCompany ? ` at ${latestCompany}` : ''}` : '',
    content.yearsExperience.trim() ? `${content.yearsExperience.trim()} of experience` : '',
    relevantSkills.length ? `skilled in ${relevantSkills.join(', ')}` : '',
    keyAchievement ? `with a track record that includes ${keyAchievement}` : '',
    featuredProject ? `and hands-on work on ${featuredProject}` : '',
    qualification ? `${qualification.degree}${qualification.specialization ? ` in ${qualification.specialization}` : ''}${qualification.school ? ` from ${qualification.school}` : ''}` : '',
  ].filter(Boolean)
  const summarySuggestion = summaryDetails.length
    ? `${summaryDetails.join(', ')}. Focused on delivering reliable results and bringing practical expertise to ${targetRole === 'the target role' ? 'a new opportunity' : `a ${targetRole} role`}.`
    : `Motivated candidate pursuing ${targetRole}. Add your experience, skills, projects, or education to create a more personalized summary based on your background.`

  function loadResume(resume: SavedResume) {
    setSelectedId(resume.id)
    setTitle(resume.title)
    setContent(resumeContentSchema.parse(resume.content))
    setJobDescription(resume.jobDescription ?? '')
    setError('')
    setNotice('')
  }

  function startNewResume(targetOwnerId = ownerUserId) {
    const account = isAdmin ? data?.accounts.find((item) => item.id === targetOwnerId) : undefined
    setSelectedId('')
    setTitle('Untitled resume')
    setContent({ ...emptyResumeContent, fullName: account?.name ?? '', email: account?.email ?? '' })
    setJobDescription('')
    setSourceNotes('')
    setResumeFile(null)
    setError('')
    setNotice('')
  }

  function updateContent<K extends keyof ResumeContent>(key: K, value: ResumeContent[K]) {
    setContent((current) => ({ ...current, [key]: value }))
  }

  async function generateResume(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy('generate')
    setError('')
    setNotice('')
    try {
      const form = new FormData()
      if (resumeFile) form.set('resume', resumeFile)
      form.set('notes', sourceNotes)
      form.set('jobDescription', jobDescription)
      if (isAdmin && ownerUserId) form.set('ownerUserId', ownerUserId)
      const response = await fetch('/api/resumes/generate', { method: 'POST', credentials: 'same-origin', body: form })
      const result = await response.json().catch(() => null) as GeneratedResume & { error?: string } | null
      if (!response.ok || !result?.content) throw new Error(result?.error || 'Resume generation failed. Try again.')
      setContent(result.content)
      setTitle(result.title || 'Professional resume')
      setSelectedId('')
      const usageNote = result.resumeUsage ? ` Monthly resume builds: ${result.resumeUsage.used} of ${result.resumeUsage.limit} used.` : ''
      setNotice(`${result.atsScore === null ? 'Draft generated. Add a job description to see keyword coverage.' : `Draft generated. Keyword coverage: ${result.atsScore}%.`}${usageNote}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Resume generation failed. Try again.')
    } finally {
      setBusy(null)
    }
  }

  async function saveResume(): Promise<string | null> {
    if (isAdmin && !ownerUserId) {
      setError('Choose an account before saving this resume.')
      return null
    }
    setBusy('save')
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/resumes', {
        method: selectedId ? 'PATCH' : 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(selectedId ? { id: selectedId } : {}),
          ...(isAdmin ? { ownerUserId } : {}),
          title,
          content,
          jobDescription: jobDescription || null,
        }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.resume) throw new Error(result?.error || 'Resume could not be saved.')
      setSelectedId(result.resume.id)
      await mutate()
      setNotice('Resume saved securely to the account.')
      return result.resume.id
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Resume could not be saved.')
      return null
    } finally {
      setBusy(null)
    }
  }

  async function deleteResume() {
    if (!selectedId || !window.confirm('Delete this saved resume? This cannot be undone.')) return
    setBusy('delete')
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/resumes', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: selectedId }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error || 'Resume could not be deleted.')
      startNewResume()
      await mutate()
      setNotice('Resume deleted.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Resume could not be deleted.')
    } finally {
      setBusy(null)
    }
  }

  async function downloadResume(format: 'pdf' | 'docx') {
    const resumeId = await saveResume()
    if (!resumeId) return
    setBusy(format)
    setError('')
    try {
      const response = await fetch(`/api/resumes/${resumeId}/export?format=${format}&template=${exportTemplate}`, { credentials: 'same-origin' })
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        throw new Error(result?.error || 'The resume export could not be prepared.')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${title.trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'resume'}.${format}`
      document.body.append(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The resume export could not be prepared.')
    } finally {
      setBusy(null)
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    setResumeFile(event.target.files?.[0] ?? null)
  }

  if (!userId) {
    return <section className="resume-builder"><h1>ATS Resume Builder</h1><p className="resume-builder-status">Sign in to create and manage resumes.</p></section>
  }

  return (
    <section className="resume-builder" aria-labelledby="resume-builder-title">
      <header className="resume-builder-header">
        <div>
          <p className="resume-builder-kicker">INFINITY CODERS AI · CAREER TOOLS</p>
          <h1 id="resume-builder-title">INFINITY CODERS – ATS Free Resume Builder</h1>
          <p>Build a professional, ATS-ready resume with a polished template and editable live preview. Your details stay in your account.</p>
          <ul className="resume-builder-benefits" aria-label="Resume builder features"><li><Check aria-hidden="true" /> ATS-friendly</li><li><Check aria-hidden="true" /> Professional templates</li><li><Check aria-hidden="true" /> PDF & Word downloads</li><li><Check aria-hidden="true" /> Free forever</li></ul>
        </div>
        <div className="resume-builder-hero-art" aria-hidden="true"><div className="resume-builder-art-sheet"><FileText /><i /><i /><i /></div><div className="resume-builder-art-spark"><Sparkles /></div></div>
        <button className="resume-builder-button resume-builder-button-secondary" type="button" onClick={() => startNewResume()}><Plus aria-hidden="true" /> New resume</button>
      </header>

      {isAdmin && (
        <label className="resume-builder-field resume-builder-account">
          <span>Manage account</span>
          <select value={ownerUserId} onChange={(event) => { setOwnerUserId(event.target.value); startNewResume(event.target.value) }}>
            <option value="">Choose a user account</option>
            {(data?.accounts ?? []).map((account) => <option value={account.id} key={account.id}>{account.name} · {account.email}</option>)}
          </select>
        </label>
      )}

      <nav className="resume-builder-steps" aria-label="Resume workflow">
        {[
          ['Your details', 'resume-editor'],
          ['Template & customization', 'resume-templates'],
          ['Preview & edit', 'resume-preview'],
          ['Download', 'resume-download'],
        ].map(([label, target], index) => (
          <button className={activeStep === index + 1 ? 'is-current' : ''} type="button" key={target} aria-current={activeStep === index + 1 ? 'step' : undefined} onClick={() => { setActiveStep(index + 1); document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}><i>{index + 1}</i><strong>{label}</strong></button>
        ))}
      </nav>

      <div className="resume-builder-layout">
        <aside className="resume-builder-library" aria-label="Saved resumes">
          <div className="resume-builder-library-heading"><h2>Saved resumes</h2><span>{visibleResumes.length}</span></div>
          {loadError ? <p className="resume-builder-status is-error" role="alert">{loadError.message}</p>
            : isLoading ? <p className="resume-builder-status" role="status">Loading saved resumes…</p>
              : visibleResumes.length ? (
                <ul>{visibleResumes.map((resume) => (
                  <li key={resume.id}>
                    <button type="button" className={`resume-builder-saved-item ${selectedId === resume.id ? 'is-selected' : ''}`} onClick={() => loadResume(resume)}>
                      <FileText aria-hidden="true" />
                      <span><strong>{resume.title}</strong><small>{isAdmin ? `${resume.ownerName || 'User'} · ` : ''}{new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(resume.updatedAt))}</small></span>
                    </button>
                  </li>
                ))}</ul>
              ) : <p className="resume-builder-status">{isAdmin && !ownerUserId ? 'Choose an account to see its saved resumes.' : 'Saved resumes for this account will appear here.'}</p>}
          {isAdmin && ownerUserId && !visibleResumes.length && data?.accounts.length === 0 && <p className="resume-builder-status">No accounts are available.</p>}
        </aside>

        <div className="resume-builder-workspace">
          <form className="resume-builder-generator" onSubmit={generateResume}>
            <div className="resume-builder-section-heading"><div><Sparkles aria-hidden="true" /><h2>Generate a first draft</h2></div><span>Free</span></div>
            <label className="resume-builder-field">
              <span>Upload an existing resume <small>(optional)</small></span>
              <input type="file" accept={supportedResumeExtensions.map((extension) => `.${extension}`).join(',')} onChange={onFileChange} />
            </label>
            {resumeFile && <p className="resume-builder-file-note">{resumeFile.name}</p>}
            <label className="resume-builder-field">
              <span>Experience notes <small>(or add a resume above)</small></span>
              <textarea value={sourceNotes} onChange={(event) => setSourceNotes(event.target.value)} maxLength={5000} rows={3} placeholder="Roles, projects, skills, achievements, or details you want included" />
            </label>
            <label className="resume-builder-field">
              <span>Target job description <small>(optional)</small></span>
              <textarea value={jobDescription} onChange={(event) => setJobDescription(event.target.value)} maxLength={12000} rows={3} placeholder="Paste the role requirements to highlight relevant verified experience" />
            </label>
            <button className="resume-builder-button" type="submit" disabled={busy !== null}>
              {busy === 'generate' ? <LoaderCircle aria-hidden="true" className="is-spinning" /> : <Sparkles aria-hidden="true" />}
              {busy === 'generate' ? 'Generating draft…' : 'Generate resume'}
            </button>
          </form>

          <div className="resume-builder-editor-preview">
            <div className="resume-builder-editor" id="resume-editor">
              <div className="resume-builder-section-heading"><div><FileText aria-hidden="true" /><h2>Edit resume</h2></div></div>
              <label className="resume-builder-field"><span>Resume title</span><input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} /></label>
              <div className="resume-builder-field-grid">
                <label className="resume-builder-field"><span>Full name</span><input autoComplete="name" value={content.fullName} onChange={(event) => updateContent('fullName', event.target.value)} maxLength={120} /></label>
                <label className="resume-builder-field"><span>Email address</span><input type="email" autoComplete="email" value={content.email} onChange={(event) => updateContent('email', event.target.value)} maxLength={200} /></label>
                <label className="resume-builder-field"><span>Phone number</span><input autoComplete="tel" value={content.phone} onChange={(event) => updateContent('phone', event.target.value)} maxLength={80} /></label>
                <label className="resume-builder-field"><span>Location</span><input autoComplete="address-level2" value={content.location} onChange={(event) => updateContent('location', event.target.value)} maxLength={160} /></label>
                <label className="resume-builder-field"><span>LinkedIn profile</span><input type="url" value={content.linkedin} onChange={(event) => updateContent('linkedin', event.target.value)} maxLength={300} placeholder="https://linkedin.com/in/…" /></label>
                <label className="resume-builder-field"><span>GitHub profile</span><input type="url" value={content.github} onChange={(event) => updateContent('github', event.target.value)} maxLength={300} placeholder="https://github.com/…" /></label>
                <label className="resume-builder-field resume-builder-field-wide"><span>Portfolio website</span><input type="url" value={content.portfolio} onChange={(event) => updateContent('portfolio', event.target.value)} maxLength={300} placeholder="https://…" /></label>
              </div>
              <details className="resume-builder-accordion" open>
                <summary>Career information <span>Job title, objective and summary</span></summary>
                <div className="resume-builder-accordion-content resume-builder-field-grid">
                  <label className="resume-builder-field"><span>Target job title</span><input value={content.headline} onChange={(event) => updateContent('headline', event.target.value)} maxLength={180} /></label>
                  <label className="resume-builder-field"><span>Years of experience</span><input value={content.yearsExperience} onChange={(event) => updateContent('yearsExperience', event.target.value)} maxLength={80} /></label>
                  <label className="resume-builder-field resume-builder-field-wide"><span>Career objective</span><textarea value={content.objective} onChange={(event) => updateContent('objective', event.target.value)} maxLength={1600} rows={3} /><span className="resume-builder-suggestion"><span><strong>Suggested for you</strong><small>Uses your target role, skills, and experience details.</small></span><button type="button" onClick={() => updateContent('objective', objectiveSuggestion)}>Use suggestion</button></span></label>
                  <label className="resume-builder-field resume-builder-field-wide"><span>Professional summary</span><textarea value={content.summary} onChange={(event) => updateContent('summary', event.target.value)} maxLength={2400} rows={4} /><span className="resume-builder-suggestion"><span><strong>Suggested for you</strong><small>Built from your work history, skills, projects, and education.</small></span><button type="button" onClick={() => updateContent('summary', summarySuggestion)}>Use suggestion</button></span></label>
                </div>
              </details>
              <details className="resume-builder-accordion">
                <summary>Education <span>{content.education.length} entries</span></summary>
                <div className="resume-builder-accordion-content">
                  {content.education.map((item, index) => <div className="resume-builder-entry-card" key={`education-${index}`}>
                    <div className="resume-builder-field-grid">
                      <label className="resume-builder-field"><span>Degree</span><input value={item.degree} onChange={(event) => updateContent('education', content.education.map((entry, i) => i === index ? { ...entry, degree: event.target.value } : entry))} maxLength={180} /></label>
                      <label className="resume-builder-field"><span>Specialization</span><input value={item.specialization} onChange={(event) => updateContent('education', content.education.map((entry, i) => i === index ? { ...entry, specialization: event.target.value } : entry))} maxLength={180} /></label>
                      <label className="resume-builder-field"><span>College / university</span><input value={item.school} onChange={(event) => updateContent('education', content.education.map((entry, i) => i === index ? { ...entry, school: event.target.value } : entry))} maxLength={180} /></label>
                      <label className="resume-builder-field"><span>Graduation year</span><input value={item.graduationYear} onChange={(event) => updateContent('education', content.education.map((entry, i) => i === index ? { ...entry, graduationYear: event.target.value } : entry))} maxLength={20} /></label>
                      <label className="resume-builder-field"><span>CGPA / percentage</span><input value={item.score} onChange={(event) => updateContent('education', content.education.map((entry, i) => i === index ? { ...entry, score: event.target.value } : entry))} maxLength={80} /></label>
                    </div>
                    <button type="button" className="resume-builder-remove" onClick={() => updateContent('education', content.education.filter((_, i) => i !== index))}>Remove education</button>
                  </div>)}
                  <button className="resume-builder-button resume-builder-button-secondary" type="button" onClick={() => updateContent('education', [...content.education, { degree: '', school: '', dates: '', specialization: '', graduationYear: '', score: '' }])}><Plus aria-hidden="true" /> Add education</button>
                </div>
              </details>
              <details className="resume-builder-accordion">
                <summary>Work experience <span>{content.experience.length} entries</span></summary>
                <div className="resume-builder-accordion-content">
                  {content.experience.map((item, index) => <div className="resume-builder-entry-card" key={`experience-${index}`}>
                    <div className="resume-builder-field-grid">
                      <label className="resume-builder-field"><span>Company name</span><input value={item.company} onChange={(event) => updateContent('experience', content.experience.map((entry, i) => i === index ? { ...entry, company: event.target.value } : entry))} maxLength={180} /></label>
                      <label className="resume-builder-field"><span>Job title</span><input value={item.role} onChange={(event) => updateContent('experience', content.experience.map((entry, i) => i === index ? { ...entry, role: event.target.value } : entry))} maxLength={180} /></label>
                      <label className="resume-builder-field resume-builder-field-wide"><span>Employment duration</span><input value={item.dates} onChange={(event) => updateContent('experience', content.experience.map((entry, i) => i === index ? { ...entry, dates: event.target.value } : entry))} maxLength={120} placeholder="Jan 2022 – Present" /></label>
                      <label className="resume-builder-field resume-builder-field-wide"><span>Responsibilities</span><textarea value={item.description} onChange={(event) => updateContent('experience', content.experience.map((entry, i) => i === index ? { ...entry, description: event.target.value } : entry))} maxLength={2400} rows={3} /></label>
                      <label className="resume-builder-field resume-builder-field-wide"><span>Achievements</span><textarea value={item.achievements} onChange={(event) => updateContent('experience', content.experience.map((entry, i) => i === index ? { ...entry, achievements: event.target.value } : entry))} maxLength={1600} rows={2} /></label>
                    </div>
                    <button type="button" className="resume-builder-remove" onClick={() => updateContent('experience', content.experience.filter((_, i) => i !== index))}>Remove experience</button>
                  </div>)}
                  <button className="resume-builder-button resume-builder-button-secondary" type="button" onClick={() => updateContent('experience', [...content.experience, { role: '', company: '', dates: '', description: '', achievements: '' }])}><Plus aria-hidden="true" /> Add experience</button>
                </div>
              </details>
              <details className="resume-builder-accordion">
                <summary>Skills <span>Build a focused skills profile</span></summary>
                <div className="resume-builder-accordion-content resume-builder-field-grid">
                  {([['skills', 'Technical skills'], ['programmingLanguages', 'Programming languages'], ['frameworks', 'Frameworks'], ['tools', 'Tools'], ['softSkills', 'Soft skills']] as const).map(([key, label]) => <label className="resume-builder-field" key={key}><span>{label}<small>Separate with commas</small></span><textarea value={content[key].join(', ')} onChange={(event) => updateContent(key, event.target.value.split(',').map((value) => value.trim()).filter(Boolean))} maxLength={4000} rows={2} /></label>)}
                </div>
              </details>
              <details className="resume-builder-accordion">
                <summary>Projects & certifications <span>{content.projects.length + content.certifications.length} entries</span></summary>
                <div className="resume-builder-accordion-content">
                  {content.projects.map((item, index) => <div className="resume-builder-entry-card" key={`project-${index}`}><div className="resume-builder-field-grid">
                    <label className="resume-builder-field"><span>Project name</span><input value={item.name} onChange={(event) => updateContent('projects', content.projects.map((entry, i) => i === index ? { ...entry, name: event.target.value } : entry))} maxLength={180} /></label>
                    <label className="resume-builder-field"><span>Technologies used</span><input value={item.technologies} onChange={(event) => updateContent('projects', content.projects.map((entry, i) => i === index ? { ...entry, technologies: event.target.value } : entry))} maxLength={500} /></label>
                    <label className="resume-builder-field resume-builder-field-wide"><span>Project description</span><textarea value={item.description} onChange={(event) => updateContent('projects', content.projects.map((entry, i) => i === index ? { ...entry, description: event.target.value } : entry))} maxLength={1600} rows={2} /></label>
                    <label className="resume-builder-field resume-builder-field-wide"><span>Project URL</span><input type="url" value={item.url} onChange={(event) => updateContent('projects', content.projects.map((entry, i) => i === index ? { ...entry, url: event.target.value } : entry))} maxLength={300} /></label>
                  </div><button type="button" className="resume-builder-remove" onClick={() => updateContent('projects', content.projects.filter((_, i) => i !== index))}>Remove project</button></div>)}
                  <button className="resume-builder-button resume-builder-button-secondary" type="button" onClick={() => updateContent('projects', [...content.projects, { name: '', description: '', technologies: '', url: '' }])}><Plus aria-hidden="true" /> Add project</button>
                  {content.certifications.map((item, index) => <div className="resume-builder-entry-card" key={`certification-${index}`}><div className="resume-builder-field-grid">
                    <label className="resume-builder-field"><span>Certification name</span><input value={item.name} onChange={(event) => updateContent('certifications', content.certifications.map((entry, i) => i === index ? { ...entry, name: event.target.value } : entry))} maxLength={180} /></label>
                    <label className="resume-builder-field"><span>Issuing organization</span><input value={item.issuer} onChange={(event) => updateContent('certifications', content.certifications.map((entry, i) => i === index ? { ...entry, issuer: event.target.value } : entry))} maxLength={180} /></label>
                  </div><button type="button" className="resume-builder-remove" onClick={() => updateContent('certifications', content.certifications.filter((_, i) => i !== index))}>Remove certification</button></div>)}
                  <button className="resume-builder-button resume-builder-button-secondary" type="button" onClick={() => updateContent('certifications', [...content.certifications, { name: '', issuer: '' }])}><Plus aria-hidden="true" /> Add certification</button>
                </div>
              </details>
              <details className="resume-builder-accordion">
                <summary>Additional information <span>Languages, awards and more</span></summary>
                <div className="resume-builder-accordion-content resume-builder-field-grid">
                  {([['languages', 'Languages'], ['awards', 'Awards'], ['achievements', 'Achievements'], ['internships', 'Internships'], ['volunteerExperience', 'Volunteer experience']] as const).map(([key, label]) => <label className="resume-builder-field" key={key}><span>{label}<small>Separate entries with commas</small></span><textarea value={content[key].join(', ')} onChange={(event) => updateContent(key, event.target.value.split(',').map((value) => value.trim()).filter(Boolean))} maxLength={4000} rows={2} /></label>)}
                </div>
              </details>

              <div className="resume-builder-actions">
                <button className="resume-builder-button" type="button" onClick={() => void saveResume()} disabled={busy !== null}>
                  {busy === 'save' ? <LoaderCircle aria-hidden="true" className="is-spinning" /> : <Save aria-hidden="true" />}{busy === 'save' ? 'Saving…' : selectedId ? 'Save changes' : 'Save resume'}
                </button>
                {selectedId && <button className="resume-builder-button resume-builder-button-secondary" type="button" onClick={() => void deleteResume()} disabled={busy !== null}>
                  {busy === 'delete' ? <LoaderCircle aria-hidden="true" className="is-spinning" /> : <Trash2 aria-hidden="true" />}{busy === 'delete' ? 'Deleting…' : 'Delete'}
                </button>}
              </div>
            </div>

            <div className="resume-builder-preview-column">
              <div className="resume-builder-preview-toolbar" id="resume-templates">
                <div className="resume-builder-section-heading"><div><Target aria-hidden="true" /><h2>Live preview</h2></div></div>
              </div>
              {liveAtsScore !== null && (
                <div className="resume-builder-score"><Target aria-hidden="true" /><span><strong>{liveAtsScore}%</strong> keyword coverage</span><small>Based on terms from the job description; not a hiring prediction.</small></div>
              )}
              <article id="resume-preview" className={`resume-preview resume-template-${template === 'fresher' ? 'modern' : template}`} aria-label="Resume preview">
                <header><h2>{content.fullName || 'Your name'}</h2><p>{content.headline || 'Professional headline'}</p><small>{[content.email, content.phone, content.location, content.linkedin, content.github, content.portfolio].filter(Boolean).join(' · ') || 'Contact information'}</small></header>
                {(content.objective || content.summary) && <section><h3>Profile</h3>{content.objective && <p>{content.objective}</p>}{content.summary && <p>{content.summary}</p>}</section>}
                {content.experience.length > 0 && <section><h3>Experience</h3>{content.experience.map((item, index) => <div className="resume-preview-entry" key={`${item.role}-${index}`}><h4>{item.role || 'Role'}{item.company ? ` · ${item.company}` : ''}</h4>{item.dates && <small>{item.dates}</small>}{item.description && <p>{item.description}</p>}{item.achievements && <p>{item.achievements}</p>}</div>)}</section>}
                {content.education.length > 0 && <section><h3>Education</h3>{content.education.map((item, index) => <div className="resume-preview-entry" key={`${item.degree}-${index}`}><h4>{item.degree}</h4><p>{[item.specialization, item.school, item.graduationYear || item.dates, item.score].filter(Boolean).join(' · ')}</p></div>)}</section>}
                {[...content.skills, ...content.programmingLanguages, ...content.frameworks, ...content.tools, ...content.softSkills].length > 0 && <section><h3>Skills</h3><p>{[...content.skills, ...content.programmingLanguages, ...content.frameworks, ...content.tools, ...content.softSkills].join(' · ')}</p></section>}
                {content.projects.length > 0 && <section><h3>Projects</h3>{content.projects.map((item, index) => <div className="resume-preview-entry" key={`${item.name}-${index}`}><h4>{item.name}</h4><p>{[item.description, item.technologies, item.url].filter(Boolean).join(' · ')}</p></div>)}</section>}
                {content.certifications.length > 0 && <section><h3>Certifications</h3>{content.certifications.map((item, index) => <div className="resume-preview-entry" key={`${item.name}-${index}`}><h4>{item.name}</h4>{item.issuer && <p>{item.issuer}</p>}</div>)}</section>}
                {[...content.languages, ...content.awards, ...content.achievements, ...content.internships, ...content.volunteerExperience].length > 0 && <section><h3>Additional</h3><p>{[...content.languages, ...content.awards, ...content.achievements, ...content.internships, ...content.volunteerExperience].join(' · ')}</p></section>}
              </article>
              <div className="resume-builder-export" id="resume-download">
                <button className="resume-builder-button resume-builder-button-secondary" type="button" onClick={() => void downloadResume('pdf')} disabled={busy !== null}>
                  {busy === 'pdf' ? <LoaderCircle aria-hidden="true" className="is-spinning" /> : <FileText aria-hidden="true" />} Download PDF
                </button>
                <button className="resume-builder-button resume-builder-button-secondary" type="button" onClick={() => void downloadResume('docx')} disabled={busy !== null}>
                  {busy === 'docx' ? <LoaderCircle aria-hidden="true" className="is-spinning" /> : <FileText aria-hidden="true" />} Download DOCX
                </button>
              </div>
              {!selectedId && <p className="resume-builder-export-note">Downloads save the current draft first.</p>}
            </div>
            <aside className="resume-builder-template-panel" id="resume-templates" aria-labelledby="resume-template-title">
              <div className="resume-builder-section-heading"><div><Target aria-hidden="true" /><h2 id="resume-template-title">Templates</h2></div></div>
              <div className="resume-template-choices" role="group" aria-label="Choose resume template">
                {[['classic', 'Classic Professional', 'Timeless, structured layout'], ['modern', 'Modern Minimal', 'Clean, contemporary style'], ['fresher', 'Fresher Professional', 'Simple format for early careers']].map(([value, name, description]) => (
                  <button type="button" key={value} className={`resume-template-choice ${template === value ? 'is-selected' : ''}`} onClick={() => setTemplate(value as 'modern' | 'classic' | 'fresher')} aria-pressed={template === value}>
                    <span className={`resume-template-mini resume-template-mini-${value}`}><b /><i /><i /><i /></span><span><strong>{name}</strong><small>{description}</small></span>{template === value && <Check aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </aside>
          </div>
          {error && <p className="resume-builder-message is-error" role="alert">{error}</p>}
          {notice && <p className="resume-builder-message" role="status">{notice}</p>}
        </div>
      </div>
    </section>
  )
}
