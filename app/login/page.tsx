import type { Metadata } from 'next'
import { LoginPage } from '@/components/login-page'

export const metadata: Metadata = {
  title: 'Sign in or register | INFINITY CODERS AI',
  description: 'Sign in or create an account for the INFINITY CODERS AI candidate portfolio studio.',
}

export default function Page() {
  return <LoginPage authBaseUrl="/api/auth" />
}
