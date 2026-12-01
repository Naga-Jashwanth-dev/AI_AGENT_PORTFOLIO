import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { ResetPasswordForm } from '@/components/reset-password-form'
import { LegalPolicyLinks } from '@/components/legal-policy-page'

export const metadata: Metadata = {
  title: 'Reset password | INFINITY CODERS AI',
  description: 'Choose a new password for your INFINITY CODERS AI account.',
}

type ResetPasswordPageProps = {
  searchParams: Promise<{ token?: string; error?: string }>
}

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const { token, error } = await searchParams

  return (
    <main className="login-shell">
      <header className="login-header">
        <Link className="login-brand" href="/" aria-label="INFINITY CODERS AI home">
          <Image
            className="login-brand-mark"
            src="/infinity-coders-logo.png"
            alt=""
            aria-hidden="true"
            width={48}
            height={48}
          />
          <span>INFINITY CODERS <strong>AI</strong></span>
        </Link>
        <span className="login-header-label">CANDIDATE PORTFOLIO STUDIO</span>
      </header>

      <section className="login-layout" aria-labelledby="reset-password-title">
        <div className="login-intro">
          <p className="login-eyebrow">ACCOUNT SECURITY</p>
          <h1 id="reset-password-title">Choose a new password.</h1>
          <p>Set a new password to get back to your portfolio studio.</p>
        </div>

        <div className="login-card">
          <div className="login-card-heading">
            <span className="login-card-kicker">INFINITY CODERS AI</span>
            <h2>Reset your password</h2>
            <p>Choose a new password for your account.</p>
          </div>
          <ResetPasswordForm
            authBaseUrl="/api/auth"
            token={token}
            authError={error}
          />
        </div>
      </section>

      <footer className="login-footer">
        <span>A thoughtful space for your next opportunity.</span>
        <LegalPolicyLinks className="login-footer-policies" />
      </footer>
    </main>
  )
}
