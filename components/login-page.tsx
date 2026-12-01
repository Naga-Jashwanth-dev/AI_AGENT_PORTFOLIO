import Image from 'next/image'
import Link from 'next/link'
import { LoginAccessPanel } from '@/components/login-access-panel'
import { LegalPolicyLinks } from '@/components/legal-policy-page'

export function LoginPage({ authBaseUrl }: { authBaseUrl?: string }) {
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

      <section className="login-layout" aria-labelledby="login-title">
        <div className="login-intro">
          <p className="login-eyebrow">YOUR CAREER, CLEARLY TOLD</p>
          <h1 id="login-title">Build a story that moves your career forward.</h1>
          <p>Sign in or create an account to continue to your portfolio studio.</p>
        </div>

        <div className="login-card">
          <LoginAccessPanel authBaseUrl={authBaseUrl} />
        </div>
      </section>

      <footer className="login-footer">
        <span>A thoughtful space for your next opportunity.</span>
        <LegalPolicyLinks className="login-footer-policies" />
      </footer>
    </main>
  )
}
