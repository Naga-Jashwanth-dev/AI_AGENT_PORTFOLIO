import type { Metadata } from 'next'
import { LegalPolicyPage } from '@/components/legal-policy-page'

export const metadata: Metadata = {
  title: 'Refund Policy | INFINITY CODERS AI',
  description: 'Refund request and payment review information for INFINITY CODERS AI digital services.',
  robots: { index: true, follow: true },
}

export default function RefundPolicyPage() {
  return <LegalPolicyPage slug="refund-policy" />
}
