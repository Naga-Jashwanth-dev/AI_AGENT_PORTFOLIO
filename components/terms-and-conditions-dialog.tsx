'use client'

import { useEffect, useRef } from 'react'

const termsSections = [
  {
    title: '1. Acceptance of Terms',
    paragraphs: ['By accessing or using INFINITY CODERS AI, you agree to comply with these Terms and Conditions. If you do not agree with any part of these terms, please discontinue using the platform.'],
  },
  {
    title: '2. Description of Services',
    paragraphs: ['INFINITY CODERS AI provides an AI-powered portfolio generation platform that helps users:'],
    items: [
      'Create professional portfolios using uploaded resumes.',
      'Upload profile photographs.',
      'Generate portfolio content using Artificial Intelligence.',
      'Showcase educational qualifications, skills, projects, and work experience.',
      'Create shareable portfolio links.',
      'Present professional information in an organized format.',
    ],
    after: 'We reserve the right to modify, improve, or discontinue any platform feature.',
  },
  {
    title: '3. User Responsibilities',
    paragraphs: ['By using this platform, you agree that:'],
    items: [
      'You will provide accurate and genuine personal information.',
      'You will upload only resumes, photographs, and documents that you own or have permission to use.',
      'You will not upload misleading, fraudulent, offensive, or illegal content.',
      'You will not impersonate another person.',
      'You will not misuse the platform or attempt to disrupt its functionality.',
      'You are responsible for reviewing your generated portfolio before publishing it.',
    ],
  },
  {
    title: '4. Resume and Photo Uploads',
    paragraphs: ['Users may upload resumes and profile photographs to generate portfolios.'],
    items: [
      'Users retain ownership of their uploaded content.',
      'Users must have the necessary rights to upload their documents and images.',
      'The platform processes uploaded information to generate portfolio content.',
      'Users are responsible for ensuring that their uploaded information is appropriate for publication.',
    ],
  },
  {
    title: '5. AI-Generated Content Disclaimer',
    paragraphs: ['INFINITY CODERS AI uses Artificial Intelligence to generate portfolio content.'],
    items: [
      'AI-generated content may contain errors or inaccurate information.',
      'Users should review and verify all generated information.',
      'The platform does not guarantee employment, job placement, interviews, or professional opportunities.',
      'AI-generated portfolios are intended for presentation purposes only.',
      'The platform does not rank candidates or make hiring decisions.',
    ],
  },
  {
    title: '6. Portfolio Privacy and Publishing',
    paragraphs: ['Users should understand the following privacy conditions:'],
    items: [
      'New portfolios are published by default and accessible to anyone with the portfolio link.',
      'Owners can make a portfolio private at any time from the signed-in workspace.',
      'The original uploaded resume file is not retained after processing.',
      'The complete extracted resume text is shown on a published public portfolio. Review it for sensitive details before sharing; owners can make a portfolio private at any time.',
      'Users are responsible for reviewing their portfolio before making it public.',
    ],
  },
  {
    title: '7. Intellectual Property Rights',
    paragraphs: [
      'All platform branding, logos, interface designs, software, and original platform content belong to INFINITY CODERS AI or their respective owners.',
      'Users retain ownership of their original resumes, photographs, and personal content.',
      'Users grant the platform permission to process their uploaded content solely as necessary to provide the requested services.',
    ],
  },
  {
    title: '8. Prohibited Activities',
    paragraphs: ['Users must not:'],
    items: [
      'Use the platform for fraudulent activities.',
      'Upload copyrighted materials without permission.',
      'Attempt unauthorized access to platform systems.',
      'Distribute harmful or misleading content.',
      'Copy, modify, or redistribute platform software without authorization.',
      'Use the platform to violate applicable laws.',
    ],
  },
  {
    title: '9. Third-Party Services',
    paragraphs: [
      'The platform may use third-party services for hosting, AI processing, storage, and other technical operations.',
      'We are not responsible for independent third-party services, their availability, or their separate terms and privacy practices.',
    ],
  },
  {
    title: '10. Limitation of Liability',
    paragraphs: ['INFINITY CODERS AI is provided on an “as available” basis.', 'We do not guarantee:'],
    items: [
      'Uninterrupted platform availability.',
      'Completely error-free AI-generated content.',
      'Employment or recruitment outcomes.',
      'Compatibility with every device or browser.',
    ],
    after: 'To the extent permitted by applicable law, the platform shall not be liable for indirect losses resulting from the use of the service.',
  },
  {
    title: '11. Account Suspension and Termination',
    paragraphs: ['We reserve the right to suspend or restrict access to the platform if users:'],
    items: [
      'Violate these Terms and Conditions.',
      'Engage in fraudulent activities.',
      'Misuse platform features.',
      'Attempt to compromise platform security.',
    ],
    after: 'Users may stop using the platform at any time.',
  },
  {
    title: "12. Children's Privacy",
    paragraphs: [
      'Users under the age of 18 should use the platform with appropriate parent or guardian involvement.',
      'Users should not publish sensitive personal information, private contact details, or other information that could compromise their safety.',
    ],
  },
  {
    title: '13. Changes to Terms and Conditions',
    paragraphs: ['We may update these Terms and Conditions periodically to reflect changes in platform functionality, applicable laws, or business practices.', 'Updated terms will be published on this page with a revised Last Updated date.'],
  },
  {
    title: '14. Governing Law',
    paragraphs: ['These Terms and Conditions shall be governed by the applicable laws of India.', 'Any disputes shall be handled in accordance with the applicable laws and jurisdiction of the competent courts.'],
  },
  {
    title: '15. Contact Information',
    paragraphs: ['For questions, concerns, or assistance regarding these Terms and Conditions, users may contact the INFINITY CODERS AI team through the official communication channels provided on the platform.'],
  },
]

type TermsAndConditionsDialogProps = {
  open: boolean
  onClose: () => void
}

export function TermsAndConditionsDialog({ open, onClose }: TermsAndConditionsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="terms-dialog"
      aria-labelledby="terms-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose()
      }}
    >
      <div className="terms-dialog-header">
        <div>
          <p className="login-card-kicker">INFINITY CODERS AI — Candidate Portfolio Studio</p>
          <h2 id="terms-dialog-title">Terms and Conditions</h2>
          <p className="terms-last-updated">Last updated: November 23, 2026</p>
        </div>
        <button className="terms-dialog-close" type="button" onClick={onClose} aria-label="Close terms and conditions">×</button>
      </div>
      <div className="terms-dialog-body">
        {termsSections.map((section) => (
          <section key={section.title} aria-labelledby={`terms-${section.title.slice(0, 2).replace('.', '')}`}>
            <h3 id={`terms-${section.title.slice(0, 2).replace('.', '')}`}>{section.title}</h3>
            {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {section.items && <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>}
            {section.after && <p>{section.after}</p>}
          </section>
        ))}
        <p className="terms-copyright">© 2026 INFINITY CODERS AI. All Rights Reserved.</p>
      </div>
    </dialog>
  )
}
