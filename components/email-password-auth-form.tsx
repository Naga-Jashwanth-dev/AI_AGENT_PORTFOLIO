'use client'

import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, EyeOff } from 'lucide-react'
import { createAppAuthClient } from '@/lib/auth/client'
import { ADMIN_EMAIL, canAccessAdmin } from '@/lib/auth/admin-policy'
import type { PlanCode } from '@/lib/membership-types'
import { Button } from '@/components/ui/button'

type EmailPasswordAuthFormProps = {
  authBaseUrl?: string
  mode: 'login' | 'register'
  requireAdmin?: boolean
  requireTermsAcceptance?: boolean
  termsAccepted?: boolean
  onOpenTerms?: () => void
  onTermsAcceptedChange?: (accepted: boolean) => void
  onForgotPasswordChange?: (isForgotPassword: boolean) => void
}

export function EmailPasswordAuthForm({
  authBaseUrl,
  mode,
  requireAdmin = false,
  requireTermsAcceptance = false,
  termsAccepted = false,
  onOpenTerms,
  onTermsAcceptedChange,
  onForgotPasswordChange,
}: EmailPasswordAuthFormProps) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState(requireAdmin ? ADMIN_EMAIL : '')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [gender, setGender] = useState<'male' | 'female' | ''>('')
  const [selectedPlanCode, setSelectedPlanCode] = useState<PlanCode>('FREE')
  const [password, setPassword] = useState('')
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [accountCreated, setAccountCreated] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [isForgotPassword, setIsForgotPassword] = useState(false)
  const [resetEmailSent, setResetEmailSent] = useState(false)
  const isRegistering = mode === 'register'
  const isDesignatedAdminAddress = email.trim().toLowerCase() === ADMIN_EMAIL

  function getPostAuthPath() {
    return isRegistering && !isDesignatedAdminAddress ? `/?new_user_plan=${selectedPlanCode}` : '/'
  }

  async function saveRegisteredProfile() {
    try {
      const profileDetails = new FormData()
      profileDetails.set('phoneNumber', `+91 ${phoneNumber.trim()}`)
      profileDetails.set('gender', gender)
      const response = await fetch('/api/account/profile', {
        method: 'PUT',
        credentials: 'same-origin',
        body: profileDetails,
      })
      const payload: unknown = await response.json().catch(() => null)
      if (response.ok) return null

      const detail = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
        ? payload.error
        : 'Please check your details and try again.'
      return `Your account was created, but its profile details were not saved. ${detail}`
    } catch {
      return 'Your account was created, but its profile details were not saved. Please try again.'
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current) return
    setError(null)

    if (mode === 'login' && requireTermsAcceptance && !isForgotPassword && !termsAccepted) {
      setError('Please agree to the Terms and Conditions before signing in.')
      return
    }

    if (!authBaseUrl) {
      setError('Authentication is temporarily unavailable. Please try again later.')
      return
    }

    if (requireAdmin && email.trim().toLowerCase() !== ADMIN_EMAIL) {
      setError('This account does not have administrator access.')
      return
    }

    submittingRef.current = true
    setIsSubmitting(true)

    try {
      const auth = createAppAuthClient(authBaseUrl)

      if (isRegistering && accountCreated) {
        const profileSaveError = await saveRegisteredProfile()
        if (profileSaveError) {
          setError(profileSaveError)
          return
        }
        router.replace(getPostAuthPath())
        router.refresh()
        return
      }

      if (isForgotPassword) {
        const result = await auth.requestPasswordReset({
          email: email.trim(),
          redirectTo: 'https://infinity-coders-jashuhack123-1519.vercel.app/reset-password',
        })
        if (result.error) {
          setError(result.error.message || 'We couldn’t send a reset link. Please try again.')
          return
        }
        setResetEmailSent(true)
        return
      }

      const result = isRegistering
        ? await auth.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await auth.signIn.email({ email: email.trim(), password })

      if (result.error) {
        const message = result.error.message?.toLowerCase() ?? ''
        if (isRegistering && /already|exists|registered/.test(message)) {
          setError('An account with this email already exists. Try logging in instead.')
        } else if (/password/.test(message)) {
          setError(isRegistering ? 'Choose a stronger password and try again.' : 'Your email or password is incorrect.')
        } else {
          const detail = result.error.message?.replace(/[\r\n]+/g, ' ').trim().slice(0, 180)
          setError(
            detail ||
              (isRegistering
                ? 'We couldn’t create your account. Check your details and try again.'
                : 'We couldn’t sign you in. Check your email and password and try again.'),
          )
        }
        return
      }

      if (isRegistering) {
        setAccountCreated(true)
        const profileSaveError = await saveRegisteredProfile()
        if (profileSaveError) {
          setError(profileSaveError)
          return
        }
      }

      if (requireAdmin) {
        const session = await auth.getSession()
        const isAdmin = canAccessAdmin(session.data?.user as { email?: string; role?: string | string[] } | undefined)

        if (session.error || !isAdmin) {
          await auth.signOut()
          setError('This account does not have administrator access.')
          return
        }
      }

      router.replace(getPostAuthPath())
      router.refresh()
    } catch (caughtError) {
      const detail = caughtError instanceof Error
        ? caughtError.message.replace(/[\r\n]+/g, ' ').trim().slice(0, 180)
        : ''
      setError(
        detail ||
          (isRegistering
            ? 'We couldn’t create your account. Check your details and try again.'
            : 'We couldn’t sign you in. Check your email and password and try again.'),
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  function handleFormKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) {
      event.preventDefault()
    }
  }

  if (isForgotPassword && resetEmailSent) {
    return (
      <div className="login-auth-form" role="status">
        <p className="login-auth-hint">If an account exists for that email, a password reset link is on its way.</p>
        <button
          className="login-register-note"
          type="button"
          onClick={() => {
            setIsForgotPassword(false)
            onForgotPasswordChange?.(false)
            setResetEmailSent(false)
            setError(null)
          }}
        >
          Back to sign in
        </button>
      </div>
    )
  }

  return (
    <form className="login-auth-form" onSubmit={handleSubmit} onKeyDown={handleFormKeyDown} aria-busy={isSubmitting}>
      {isRegistering && !isForgotPassword && (
        <div className="login-auth-field">
          <label htmlFor="register-name">Full name</label>
          <input
            id="register-name"
            className="login-auth-input"
            type="text"
            name="name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>
      )}

      {isRegistering && !isForgotPassword && (
        <div className="login-auth-field">
          <label htmlFor="register-gender">Gender</label>
          <select
            id="register-gender"
            className="login-auth-input"
            name="gender"
            value={gender}
            onChange={(event) => setGender(event.target.value as 'male' | 'female' | '')}
            required
          >
            <option value="">Select gender</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>
      )}

      {isRegistering && !isForgotPassword && (
        <div className="login-auth-field">
          <label htmlFor="register-phone">Phone number</label>
          <div className="login-phone-input-wrap">
            <span className="login-phone-country-code" aria-hidden="true">+91</span>
            <input
              id="register-phone"
              className="login-auth-input"
              type="tel"
              name="tel-national"
              autoComplete="tel-national"
              inputMode="tel"
              maxLength={30}
              placeholder="98765 43210"
              value={phoneNumber}
              onChange={(event) => setPhoneNumber(event.target.value)}
              aria-describedby="register-phone-hint"
              required
            />
          </div>
          <p className="login-auth-hint" id="register-phone-hint">India country code +91 is set. Enter your number without the country code.</p>
        </div>
      )}

      <div className="login-auth-field">
        <label htmlFor={`${mode}-email`}>Email address</label>
        <input
          id={`${mode}-email`}
          className="login-auth-input"
          type="email"
          name="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          readOnly={requireAdmin}
          required
        />
      </div>

      {!isForgotPassword && (
        <div className="login-auth-field">
          <label htmlFor={`${mode}-password`}>Password</label>
          <div className="login-auth-password-wrap">
            <input
              id={`${mode}-password`}
              className="login-auth-input"
              type={isPasswordVisible ? 'text' : 'password'}
              name="password"
              autoComplete={isRegistering ? 'new-password' : 'current-password'}
              minLength={isRegistering ? 8 : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-describedby={isRegistering ? 'register-password-hint' : undefined}
              required
            />
            <button
              className="login-password-toggle"
              type="button"
              aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
              aria-pressed={isPasswordVisible}
              aria-controls={`${mode}-password`}
              onClick={() => setIsPasswordVisible((visible) => !visible)}
            >
              {isPasswordVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </div>
          {isRegistering && <p className="login-auth-hint" id="register-password-hint">Use at least 8 characters.</p>}
        </div>
      )}

      {isRegistering && !requireAdmin && !isDesignatedAdminAddress && (
        <div className="login-auth-field">
          <label htmlFor="register-membership-plan">Membership plan</label>
          <select
            id="register-membership-plan"
            className="login-auth-input"
            name="membershipPlan"
            value={selectedPlanCode}
            onChange={(event) => setSelectedPlanCode(event.target.value as PlanCode)}
            required
          >
            <option value="FREE">FREE</option>
            <option value="GO">GO</option>
            <option value="PRO">PRO</option>
            <option value="PREMIUM">PREMIUM</option>
          </select>
          <p className="login-auth-hint">Choose your starting plan. Paid plans activate only after you complete secure checkout; new accounts begin with FREE access.</p>
        </div>
      )}

      {mode === 'login' && !isForgotPassword && (
        <button
          className="login-register-note"
          type="button"
          onClick={() => {
            setError(null)
            setIsForgotPassword(true)
            onForgotPasswordChange?.(true)
            setResetEmailSent(false)
          }}
        >
          {requireAdmin ? 'Forgot admin password?' : 'Forgot password?'}
        </button>
      )}

      {requireTermsAcceptance && !isForgotPassword && (
        <div className="login-terms-consent">
          <input
            id="login-terms-accepted"
            type="checkbox"
            checked={termsAccepted}
            onChange={(event) => {
              const accepted = event.target.checked
              setError(null)
              onTermsAcceptedChange?.(accepted)
            }}
            aria-label="I agree to the Terms and Conditions"
            required
          />
          <label htmlFor="login-terms-accepted">I agree to the</label>
          <button type="button" aria-haspopup="dialog" onClick={onOpenTerms}>
            Terms and Conditions
          </button>
        </div>
      )}

      <Button
        className="login-auth-submit"
        type="submit"
        size="lg"
        disabled={isSubmitting || !authBaseUrl || (mode === 'login' && requireTermsAcceptance && !isForgotPassword && !termsAccepted)}
      >
        {isSubmitting
          ? isForgotPassword ? 'Sending reset link…' : isRegistering ? accountCreated ? 'Saving profile…' : 'Creating account…' : 'Signing in…'
          : isForgotPassword
            ? 'Send reset link'
            : isRegistering ? accountCreated ? 'Save profile details' : 'Create account' : 'Log in'}
      </Button>

      {isForgotPassword && (
        <button className="login-register-note" type="button" onClick={() => {
          setError(null)
          setIsForgotPassword(false)
          onForgotPasswordChange?.(false)
          setResetEmailSent(false)
        }}>
          Back to sign in
        </button>
      )}

      {error && <p className="login-auth-error" role="alert">{error}</p>}
    </form>
  )
}
