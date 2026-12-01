import type { Metadata } from 'next'
import { LegalPolicyPage } from '@/components/legal-policy-page'

export const metadata: Metadata = {
  title: 'Privacy Policy | INFINITY CODERS AI',
  description: 'Learn how INFINITY CODERS AI handles account, portfolio, and AI workspace information.',
  robots: { index: true, follow: true },
}

export default function PrivacyPolicyPage() {
  return <LegalPolicyPage slug="privacy-policy" />
}
