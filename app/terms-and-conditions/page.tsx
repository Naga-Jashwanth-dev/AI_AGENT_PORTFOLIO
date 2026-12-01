import type { Metadata } from 'next'
import { LegalPolicyPage } from '@/components/legal-policy-page'

export const metadata: Metadata = {
  title: 'Terms and Conditions | INFINITY CODERS AI',
  description: 'Terms governing use of INFINITY CODERS AI portfolio, AI workspace, and digital services.',
  robots: { index: true, follow: true },
}

export default function TermsAndConditionsPage() {
  return <LegalPolicyPage slug="terms-and-conditions" />
}
