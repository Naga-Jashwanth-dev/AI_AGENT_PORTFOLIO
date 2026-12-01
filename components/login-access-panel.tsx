'use client'

import { useState } from 'react'
import Link from 'next/link'
import { EmailPasswordAuthForm } from '@/components/email-password-auth-form'
import { LoginProviderButtons } from '@/components/login-provider-buttons'
import { TermsAndConditionsDialog } from '@/components/terms-and-conditions-dialog'

type LoginAccessPanelProps = {
  authBaseUrl?: string
}

type AccessMode = 'login' | 'admin' | 'register'

export function LoginAccessPanel({ authBaseUrl }: LoginAccessPanelProps) {
  const [mode, setMode] = useState<AccessMode>('login')
  const [isForgotPassword, setIsForgotPassword] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [isTermsDialogOpen, setIsTermsDialogOpen] = useState(false)
  const isRegistering = mode === 'register'
  const isAdminLogin = mode === 'admin'

  function selectMode(nextMode: AccessMode) {
    setMode(nextMode)
    setIsForgotPassword(false)
    setTermsAccepted(false)
    setIsTermsDialogOpen(false)
  }

  return (
    <>
      <div className="login-mode-switch" role="group" aria-label="Account access">
        <button type="button" aria-pressed={mode === 'login'} onClick={() => selectMode('login')}>
          Log in
        </button>
        <button type="button" aria-pressed={isAdminLogin} onClick={() => selectMode('admin')}>
          Admin
        </button>
        <button type="button" aria-pressed={isRegistering} onClick={() => selectMode('register')}>
          Register
        </button>
      </div>

      <div className="login-card-heading">
        <span className="login-card-kicker">INFINITY CODERS AI</span>
        <h2>{isForgotPassword ? 'Forgot your password?' : isRegistering ? 'Create your account' : isAdminLogin ? 'Administrator sign in' : 'Sign in'}</h2>
        <p>
          {isForgotPassword
            ? 'We’ll email you a secure link to choose a new password.'
            : isRegistering
              ? 'Choose a membership plan and start building your portfolio studio.'
              : isAdminLogin
                ? 'Administrator access is restricted to the designated account.'
                : "Choose how you'd like to continue."}
        </p>
      </div>

      <EmailPasswordAuthForm
        key={mode}
        authBaseUrl={authBaseUrl}
        mode={isRegistering ? 'register' : 'login'}
        requireAdmin={isAdminLogin}
        requireTermsAcceptance={mode === 'login' && !isAdminLogin && !isForgotPassword}
        termsAccepted={termsAccepted}
        onTermsAcceptedChange={setTermsAccepted}
        onOpenTerms={() => setIsTermsDialogOpen(true)}
        onForgotPasswordChange={setIsForgotPassword}
      />

      {isRegistering ? (
        <p className="login-register-note">
          Already have an account?{' '}
          <button type="button" onClick={() => selectMode('login')}>Log in</button>
        </p>
      ) : !isForgotPassword && !isAdminLogin ? (
        <>
          <div className="login-auth-divider" aria-hidden="true"><span>or continue with</span></div>
          <LoginProviderButtons authBaseUrl={authBaseUrl} termsAccepted={termsAccepted} />
          <div className="login-provider-note" id="login-provider-note" role="note">
            <span className="login-note-dot" aria-hidden="true" />
            <span><strong>Google sign-in is ready.</strong> GitHub requires OAuth credentials; phone sign-in uses India (+91) numbers and requires SMS delivery setup plus an existing account with a linked phone number.</span>
          </div>
        </>
      ) : null}

      <Link className="login-back-link" href="/">Back to portfolio builder</Link>
      <TermsAndConditionsDialog open={isTermsDialogOpen} onClose={() => setIsTermsDialogOpen(false)} />
    </>
  )
}
