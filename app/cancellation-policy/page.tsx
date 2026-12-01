import type { Metadata } from 'next'
import { LegalPolicyPage } from '@/components/legal-policy-page'

export const metadata: Metadata = {
  title: 'Cancellation Policy | INFINITY CODERS AI',
  description: 'How to cancel an INFINITY CODERS AI membership and what happens to access and billing.',
  robots: { index: true, follow: true },
}

export default function CancellationPolicyPage() {
  return <LegalPolicyPage slug="cancellation-policy" />
}
