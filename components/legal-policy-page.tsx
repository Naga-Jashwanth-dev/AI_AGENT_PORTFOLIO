import Link from 'next/link'

const policyLinks = [
  { href: '/terms-and-conditions', label: 'Terms & Conditions' },
  { href: '/privacy-policy', label: 'Privacy Policy' },
  { href: '/refund-policy', label: 'Refund Policy' },
  { href: '/cancellation-policy', label: 'Cancellation Policy' },
]

type PolicySlug = 'terms-and-conditions' | 'privacy-policy' | 'refund-policy' | 'cancellation-policy'
type PolicySection = { title: string; paragraphs?: string[]; items?: string[] }

const policyContent: Record<PolicySlug, { title: string; summary: string; sections: PolicySection[] }> = {
  'terms-and-conditions': {
    title: 'Terms and Conditions',
    summary: 'These terms describe how you may use INFINITY CODERS AI, including its AI-assisted portfolio, development, and membership services.',
    sections: [
      { title: '1. About the service', paragraphs: ['INFINITY CODERS AI provides an AI-powered workspace for portfolio creation and related digital services, including tools for working with text, documents, images, and software-development tasks. Available features depend on the plan and the current product offering. The platform is operated by [LEGAL BUSINESS NAME] ("we", "us", or "our"). Replace this placeholder with the registered business or individual name before publishing.'] },
      { title: '2. Acceptance and eligibility', paragraphs: ['By accessing or using the service, you agree to these terms and the policies linked on this page. If you do not agree, do not use the service. You must be legally capable of entering into this agreement. If you are under 18, use the service only with appropriate parent or guardian involvement.'] },
      { title: '3. Accounts and customer responsibilities', items: ['Provide accurate account and billing information and keep your sign-in credentials secure.', 'Use only files, photographs, prompts, code, and other materials that you own or are authorized to provide.', 'Review AI-generated output for accuracy, suitability, privacy, and third-party rights before relying on it or publishing it.', 'Do not use the service for unlawful, deceptive, harmful, infringing, or abusive activity, or to interfere with the security or operation of the platform.', 'You are responsible for activity carried out through your account and for maintaining copies of important source materials.'] },
      { title: '4. Portfolios and AI-generated output', paragraphs: ['You retain rights in materials you submit. You give us permission to process those materials only as needed to provide the features you request, operate and secure the service, and meet legal obligations. Portfolio pages may be publicly accessible when published; review the page and its visibility settings before sharing its link. Uploaded resumes, extracted text, chat content, and generated work may be processed or stored as described in the Privacy Policy.', 'AI output can be incomplete, inaccurate, or unsuitable for a particular purpose. It is provided as assistance, not professional, legal, financial, or employment advice. We do not promise a job, interview, business result, or particular output.'] },
      { title: '5. Plans, payments, and service delivery', paragraphs: ['Paid membership features, prices, billing intervals, and currency are shown in the product or at checkout before you confirm payment. Paid plans use recurring billing where that is stated at checkout. Payments are processed by Razorpay or the payment method presented at checkout; the payment provider may apply its own terms. We do not store full card credentials.', 'After payment authorization and provider confirmation, eligible plan access is made available to the account in accordance with the selected plan. Digital services are delivered through the online workspace; no physical goods are shipped. Features and usage limits are those displayed for the selected plan at the time of purchase. Renewal, cancellation, and refund handling are described in the separate policies linked above.'] },
      { title: '6. Intellectual property', paragraphs: ['The platform software, branding, logos, interface, and original platform materials belong to [LEGAL BUSINESS NAME] or their respective rights holders. Except for the limited right to use the service under these terms, no ownership is transferred to you. You retain ownership of your original submitted content and are responsible for ensuring that you have the rights needed to use it.'] },
      { title: '7. Third-party services and availability', paragraphs: ['The service relies on third parties for hosting, storage, AI processing, authentication, analytics, and payment processing. Their services may be subject to separate terms and availability. We take reasonable steps to operate the platform but do not guarantee uninterrupted or error-free access. We may update, suspend, or discontinue features where reasonably necessary.'] },
      { title: '8. Suspension and termination', paragraphs: ['We may restrict or suspend access where reasonably necessary to protect users, comply with law, address suspected fraud or security risks, or respond to a material breach of these terms. You may stop using the service and cancel a paid membership under the Cancellation Policy. Any accrued payment obligations and terms that by their nature should continue will survive termination.'] },
      { title: '9. Disclaimers and limitation of liability', paragraphs: ['To the extent permitted by applicable law, the service is provided on an "as available" basis. We do not warrant that AI output will be accurate, complete, unique, or fit for a specific purpose. Nothing in these terms excludes a right or liability that cannot lawfully be excluded. To the extent permitted by law, [LEGAL BUSINESS NAME] will not be liable for indirect or consequential loss arising from use of the service. Any applicable limitation for direct loss must be completed and reviewed by the business before publication: [INSERT LEGALLY REVIEWED LIABILITY LIMIT, IF ANY].'] },
      { title: '10. Changes to these terms', paragraphs: ['We may revise these terms to reflect service, business, or legal changes. The revised version will be posted here with an updated date. Where required by law, we will provide notice or obtain consent before a material change takes effect.'] },
      { title: '11. Governing law and disputes', paragraphs: ['These terms are governed by the laws of India, subject to mandatory consumer protections and other applicable law. The parties will try to resolve concerns through the contact procedure below. Courts with jurisdiction at [CITY, STATE, INDIA] will have jurisdiction, subject to applicable law and the customer\'s statutory rights. Insert the correct jurisdiction after legal review.'] },
      { title: '12. Contact', paragraphs: ['For questions or complaints about these terms, contact [CUSTOMER SUPPORT EMAIL] or write to [LEGAL BUSINESS NAME, POSTAL ADDRESS]. Replace these placeholders with monitored, accurate contact details before launch.'] },
    ],
  },
  'privacy-policy': {
    title: 'Privacy Policy',
    summary: 'This policy explains what information the portfolio and AI workspace processes, why it is used, and how to contact us about your privacy.',
    sections: [
      { title: '1. Who is responsible', paragraphs: ['[LEGAL BUSINESS NAME] ("we", "us", or "our") operates INFINITY CODERS AI and is responsible for personal information handled through the service, subject to applicable law. Replace this placeholder with the correct legal entity or individual and contact details.'] },
      { title: '2. Information we handle', items: ['Account and contact details, such as your name, email address, and sign-in information.', 'Membership and transaction references, selected plan, billing interval, subscription status, and payment confirmation. Razorpay processes payment credentials; we do not ask you to send card numbers or security codes to us.', 'Files and content you choose to submit, such as resumes, profile photographs, portfolio details, prompts, chat messages, documents, code, and generated outputs.', 'Technical and usage information needed to operate and secure the service, such as device/browser details, diagnostic events, and access logs.', 'Support messages and information you choose to provide when contacting us.'] },
      { title: '3. How information is used', items: ['Create and manage your account, portfolio, and requested AI-assisted outputs.', 'Provide membership features, process checkout and cancellations, and reconcile payment status with Razorpay.', 'Store and display portfolio content according to the visibility settings you choose. Published portfolio information may be accessible to anyone with its link.', 'Maintain, troubleshoot, protect, and improve the reliability and security of the service.', 'Respond to support requests, comply with legal obligations, and establish or defend legal claims where necessary.'] },
      { title: '4. AI processing and portfolio visibility', paragraphs: ['Content you submit may be sent to AI service providers to generate the output you request. We use such processing to provide the feature; the provider and its retention or training practices may vary by feature and are subject to its applicable terms. Confirm the providers and data settings used by this service here before publication: [LIST CURRENT AI PROCESSORS AND THEIR DATA-RETENTION / TRAINING SETTINGS].', 'Published portfolios can be viewed publicly. You control whether a portfolio is published through the workspace. Review public content carefully and avoid including sensitive personal information. The original uploaded resume file is not retained after processing; the complete extracted resume text is displayed on a published portfolio. Make the portfolio private to restrict public access.'] },
      { title: '5. Storage, sharing, and retention', paragraphs: ['We use service providers for hosting, database, file storage, authentication, AI processing, analytics, and payments. Providers process information on our behalf or under their own terms, as applicable. We do not sell personal information. We may disclose information when needed to provide the service, protect rights and safety, comply with law, or respond to valid legal process.', 'Information is retained while needed to provide the service and for legitimate operational, security, accounting, or legal purposes. The precise retention periods depend on data type and applicable obligations. Confirm and publish the business retention schedule here: [INSERT RETENTION PERIODS FOR ACCOUNT, PORTFOLIO, CHAT, SUPPORT, AND BILLING RECORDS]. You may request account deletion using the contact details below, subject to lawful retention requirements.'] },
      { title: '6. Security', paragraphs: ['We use reasonable technical and organizational measures designed to protect information. No online service can guarantee absolute security. Please use a strong, unique password, protect your account, and contact us promptly if you suspect unauthorized access.'] },
      { title: '7. Your choices and rights', paragraphs: ['Depending on applicable law, you may have rights to request access to, correction of, or erasure of personal information, withdraw consent where processing is based on consent, and raise a grievance. You may also control whether your portfolio is public through the workspace. We will handle requests in accordance with applicable law and may need to verify your identity.'] },
      { title: '8. Indian data protection', paragraphs: ['We intend to handle personal data in accordance with applicable Indian law, including the Digital Personal Data Protection Act, 2023 and rules in force, and other applicable privacy and information-technology requirements. The rights, duties, and procedures available to you depend on the law in force and the circumstances of processing. This policy is not a substitute for legal advice.'] },
      { title: '9. Children', paragraphs: ['The service is not directed to children under 18. If you are under 18, use it only with appropriate parent or guardian involvement. If you believe a child has provided personal information without appropriate authorization, contact us so we can review the request.'] },
      { title: '10. Policy changes and contact', paragraphs: ['We may update this policy and will post the current version here with its updated date. For privacy requests or complaints, contact [PRIVACY / GRIEVANCE CONTACT NAME OR ROLE] at [PRIVACY SUPPORT EMAIL] or [POSTAL ADDRESS]. Add the required grievance contact and response procedure after confirming the applicable legal requirements.'] },
    ],
  },
  'refund-policy': {
    title: 'Refund Policy',
    summary: 'This policy explains how to ask us to review a payment or refund request for INFINITY CODERS AI digital memberships and services.',
    sections: [
      { title: '1. Digital services and payment review', paragraphs: ['INFINITY CODERS AI provides access to online portfolio and AI workspace features. There is no physical shipment. A payment confirmation or subscription record does not, by itself, determine refund eligibility; requests are reviewed under the terms shown at purchase, this policy, and applicable law.'] },
      { title: '2. Eligibility', paragraphs: ['If you believe you were charged incorrectly, charged more than once, could not access a paid feature after a confirmed payment, or otherwise qualify for a refund under applicable law or the terms shown at checkout, contact us with the details below. We will review the payment and service record and communicate the decision.'], items: ['Refund eligibility for an unused or partially used billing period: [INSERT THE BUSINESS\'S ACTUAL REFUND RULE].', 'Non-refundable fees or services, if any: [IDENTIFY THE ACTUAL NON-REFUNDABLE ITEMS OR STATE THAT NONE APPLY].', 'Nothing in this policy limits a consumer right that cannot lawfully be limited.'] },
      { title: '3. How to request a refund', paragraphs: ['Email [CUSTOMER SUPPORT EMAIL] with the account email, Razorpay payment or subscription reference, transaction date, amount and currency, and a short explanation. Do not email full card details, passwords, or one-time passcodes. If you cannot access email, use [ALTERNATE SUPPORT CHANNEL]. We may ask for reasonable information to locate and verify the transaction.'] },
      { title: '4. Review and processing', paragraphs: ['We will acknowledge and review a complete request within [INSERT ACTUAL REVIEW / RESPONSE PERIOD]. If approved, we will initiate the refund through Razorpay or the original payment method where supported. The time for funds to appear depends on the payment method, bank, and payment provider; confirm the business\'s actual expected range before publishing: [INSERT VERIFIED PROCESSING RANGE, OR REMOVE THIS PLACEHOLDER]. We do not promise a timeline that the payment provider or bank does not control.'] },
      { title: '5. Subscription cancellation is separate', paragraphs: ['Canceling a recurring membership stops future renewals according to the Cancellation Policy; cancellation does not automatically issue a refund for a completed or current billing period. Submit a separate refund request if you believe one is due. Your statutory rights remain unaffected.'] },
      { title: '6. Contact', paragraphs: ['Refund questions: [CUSTOMER SUPPORT EMAIL], [BUSINESS NAME], [POSTAL ADDRESS]. Replace these placeholders and the eligibility and timeline fields above with the business\'s actual terms before enabling live payments.'] },
    ],
  },
  'cancellation-policy': {
    title: 'Cancellation Policy',
    summary: 'This policy describes how to stop a recurring INFINITY CODERS AI membership and what happens to access and billing afterward.',
    sections: [
      { title: '1. Cancel through your account', paragraphs: ['If your account has an active Razorpay membership, sign in and use the membership billing controls to request cancellation. The account page shows the membership status and, when available, the date through which access continues. If the cancellation control is unavailable or you cannot sign in, contact [CUSTOMER SUPPORT EMAIL] from your account email and include your Razorpay subscription reference.'] },
      { title: '2. When cancellation takes effect', paragraphs: ['The current membership flow schedules cancellation at the end of the paid billing period. Access remains available through the displayed end date, subject to the plan terms. The cancellation request does not immediately erase your account or portfolio; manage those separately in the workspace or contact support for help.'] },
      { title: '3. Renewal and request timing', paragraphs: ['To avoid a future renewal, submit the cancellation request before the next billing date shown in your account or Razorpay records. Any additional notice requirement, if applicable, must be stated here after business confirmation: [INSERT CANCELLATION DEADLINE / NOTICE PERIOD, OR CONFIRM THAT NONE APPLIES]. A request made after a renewal may not stop that already-processed charge, but you may ask us to review it under the Refund Policy and applicable law.'] },
      { title: '4. Refunds', paragraphs: ['Cancellation stops future recurring billing when it takes effect; it does not automatically refund a current or completed billing period. Refunds are handled separately under the Refund Policy and applicable law.'] },
      { title: '5. Confirmation and support', paragraphs: ['After you submit cancellation through the account controls, check the membership status for confirmation. If you do not see the expected update, contact [CUSTOMER SUPPORT EMAIL] with your account email and Razorpay subscription reference. Do not include card details or passwords.'] },
    ],
  },
}

export function LegalPolicyLinks({ className = '' }: { className?: string }) {
  return (
    <nav className={`legal-policy-links ${className}`.trim()} aria-label="Legal and policies">
      <p>Legal &amp; Policies</p>
      <ul>
        {policyLinks.map((link) => <li key={link.href}><Link href={link.href}>{link.label}</Link></li>)}
      </ul>
    </nav>
  )
}

export function LegalPolicyPage({ slug }: { slug: PolicySlug }) {
  const policy = policyContent[slug]
  return (
    <main className="legal-policy-page">
      <div className="legal-policy-shell">
        <header className="legal-policy-header">
          <Link className="legal-policy-brand" href="/">INFINITY CODERS <span>AI</span></Link>
          <Link className="legal-policy-home" href="/">Back to home</Link>
        </header>
        <nav className="legal-policy-index" aria-label="All policies">
          {policyLinks.map((link) => <Link key={link.href} href={link.href} aria-current={link.href === `/${slug}` ? 'page' : undefined}>{link.label}</Link>)}
        </nav>
        <article className="legal-policy-document">
          <p className="legal-policy-kicker">INFINITY CODERS AI · POLICIES</p>
          <h1>{policy.title}</h1>
          <p className="legal-policy-summary">{policy.summary}</p>
          <p className="legal-policy-updated">Last updated: November 27, 2026</p>
          <div className="legal-policy-sections">
            {policy.sections.map((section) => (
              <section key={section.title}>
                <h2>{section.title}</h2>
                {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                {section.items && <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>}
              </section>
            ))}
          </div>
          <p className="legal-policy-placeholder-note">Items shown in square brackets need your verified business details or policy decision before production use.</p>
        </article>
        <footer className="legal-policy-footer">
          <Link href="/">Back to home</Link>
          <LegalPolicyLinks />
        </footer>
      </div>
    </main>
  )
}
