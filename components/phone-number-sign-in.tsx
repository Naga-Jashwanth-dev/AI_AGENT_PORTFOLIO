'use client'

import { useState, type FormEvent } from 'react'
import { createAppAuthClient } from '@/lib/auth/client'
import { ArrowLeft, Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'

type PhoneNumberSignInProps = {
  authBaseUrl?: string
  termsAccepted: boolean
}

type PhoneStep = 'phone' | 'code'

function hasApiError(result: unknown): boolean {
  return typeof result === 'object' && result !== null && 'error' in result && Boolean(result.error)
}

export function PhoneNumberSignIn({ authBaseUrl, termsAccepted }: PhoneNumberSignInProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [step, setStep] = useState<PhoneStep>('phone')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [code, setCode] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  async function sendCode(nationalNumber: string) {
    if (!termsAccepted) {
      setError('Please agree to the Terms and Conditions before signing in.')
      return
    }

    if (!authBaseUrl) {
      setError('Phone sign-in is temporarily unavailable. Please try again later.')
      return
    }

    setIsSubmitting(true)
    setError(null)
    setStatus(null)

    try {
      const auth = createAppAuthClient(authBaseUrl)
      const result = await auth.$fetch('/phone-number/send-otp', {
        method: 'POST',
        body: { phoneNumber: `+91${nationalNumber}` },
      })

      if (hasApiError(result)) {
        setError('We couldn’t send a sign-in code right now. Please try again shortly.')
        return
      }

      setStep('code')
      setStatus('If this number is linked to an account, a sign-in code will arrive shortly.')
    } catch {
      setError('We couldn’t send a sign-in code. Check the number and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handlePhoneSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const nationalNumber = phoneNumber.replace(/\D/g, '')
    if (!/^\d{10}$/.test(nationalNumber)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    await sendCode(nationalNumber)
  }

  async function handleCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!termsAccepted) {
      setError('Please agree to the Terms and Conditions before signing in.')
      return
    }

    if (!authBaseUrl || !/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code we sent to your phone.')
      return
    }

    setIsSubmitting(true)
    setError(null)
    setStatus(null)

    try {
      const auth = createAppAuthClient(authBaseUrl)
      const result = await auth.$fetch('/phone-number/verify', {
        method: 'POST',
        body: { phoneNumber: `+91${phoneNumber}`, code },
      })

      if (hasApiError(result)) {
        setError('That code couldn’t be verified. Check it and try again.')
        return
      }

      window.location.assign('/auth/callback')
    } catch {
      setError('That code couldn’t be verified. Check it and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  function returnToPhoneEntry() {
    setStep('phone')
    setCode('')
    setError(null)
    setStatus(null)
  }

  if (!isOpen) {
    return (
      <Button
        className="login-provider"
        variant="outline"
        size="lg"
        onClick={() => setIsOpen(true)}
        disabled={!authBaseUrl || !termsAccepted}
      >
        <Phone data-icon="inline-start" aria-hidden="true" />
        <span>Continue with phone number</span>
      </Button>
    )
  }

  return (
    <section className="login-phone-panel" aria-labelledby="login-phone-title">
      <div className="login-phone-heading">
        <Button
          className="login-phone-back"
          variant="ghost"
          size="sm"
          onClick={step === 'code' ? returnToPhoneEntry : () => setIsOpen(false)}
          aria-label={step === 'code' ? 'Change phone number' : 'Back to sign-in options'}
        >
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          {step === 'code' ? 'Change number' : 'Back'}
        </Button>
        <h3 id="login-phone-title">{step === 'phone' ? 'Continue with phone' : 'Enter your code'}</h3>
        <p>
          {step === 'phone'
            ? 'Enter the phone number linked to your account.'
            : `Enter the 6-digit code sent to +91 ${phoneNumber.slice(0, 5)} ${phoneNumber.slice(5)}.`}
        </p>
      </div>

      {step === 'phone' ? (
        <form className="login-phone-form" onSubmit={handlePhoneSubmit} noValidate>
          <label className="login-phone-label" htmlFor="login-phone-number">Mobile number (India)</label>
          <div className="login-phone-input-group">
            <span className="login-phone-prefix" aria-hidden="true">+91</span>
            <input
              id="login-phone-number"
              className="login-phone-input"
              type="tel"
              name="phoneNumber"
              autoComplete="tel-national"
              inputMode="numeric"
              maxLength={10}
              placeholder="98765 43210"
              value={phoneNumber}
              onChange={(event) => setPhoneNumber(event.target.value.replace(/\D/g, '').slice(0, 10))}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'login-phone-error' : 'login-phone-hint'}
              disabled={isSubmitting}
              required
            />
          </div>
          <p className="login-phone-hint" id="login-phone-hint">Enter your 10-digit Indian number. Phone sign-in is available for existing accounts with a linked number.</p>
          <Button className="login-phone-submit" type="submit" size="lg" disabled={isSubmitting || !authBaseUrl || !termsAccepted}>
            {isSubmitting ? 'Sending code…' : 'Send sign-in code'}
          </Button>
        </form>
      ) : (
        <form className="login-phone-form" onSubmit={handleCodeSubmit} noValidate>
          <label className="login-phone-label" htmlFor="login-phone-code">Verification code</label>
          <input
            id="login-phone-code"
            className="login-phone-input login-phone-code"
            type="text"
            name="one-time-code"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'login-phone-error' : undefined}
            disabled={isSubmitting}
            required
          />
          <Button className="login-phone-submit" type="submit" size="lg" disabled={isSubmitting || !authBaseUrl || !termsAccepted}>
            {isSubmitting ? 'Verifying…' : 'Verify and continue'}
          </Button>
          <Button
            className="login-phone-resend"
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => sendCode(phoneNumber)}
            disabled={isSubmitting || !termsAccepted}
          >
            Resend code
          </Button>
        </form>
      )}

      {status && <p className="login-phone-status" role="status">{status}</p>}
      {error && <p className="login-provider-error" id="login-phone-error" role="alert">{error}</p>}
    </section>
  )
}
