'use client'

import { useState } from 'react'
import { createAppAuthClient } from '@/lib/auth/client'
import { Button } from '@/components/ui/button'
import { PhoneNumberSignIn } from '@/components/phone-number-sign-in'

type LoginProviderButtonsProps = {
  authBaseUrl?: string
  termsAccepted: boolean
}

type SocialProvider = 'google' | 'github'

export function LoginProviderButtons({ authBaseUrl, termsAccepted }: LoginProviderButtonsProps) {
  const [startingProvider, setStartingProvider] = useState<SocialProvider | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function signInWith(provider: SocialProvider) {
    const providerName = provider === 'github' ? 'GitHub' : 'Google'

    if (!termsAccepted) {
      setError('Please agree to the Terms and Conditions before signing in.')
      return
    }

    if (!authBaseUrl) {
      setError('Sign-in is temporarily unavailable. Please try again later.')
      return
    }

    setStartingProvider(provider)
    setError(null)

    try {
      const auth = createAppAuthClient(authBaseUrl)
      const result = await auth.signIn.social({
        provider,
        callbackURL: new URL('/auth/callback', window.location.origin).toString(),
      })

      if (result.error) {
        setError(`We couldn’t start ${providerName} sign-in. Please check that ${providerName} OAuth is configured and try again.`)
      }
    } catch {
      setError(`We couldn’t start ${providerName} sign-in. Please check that ${providerName} OAuth is configured and try again.`)
    } finally {
      setStartingProvider(null)
    }
  }

  return (
    <div className="login-providers" aria-describedby="login-provider-note">
      <PhoneNumberSignIn authBaseUrl={authBaseUrl} termsAccepted={termsAccepted} />
      <Button
        className="login-provider"
        variant="outline"
        size="lg"
        onClick={() => signInWith('google')}
        disabled={startingProvider !== null || !authBaseUrl || !termsAccepted}
      >
        <img src="https://thesvg.org/icons/google/default.svg" alt="" aria-hidden="true" />
        <span>{startingProvider === 'google' ? 'Connecting to Google…' : 'Sign in with Google'}</span>
      </Button>
      <Button
        className="login-provider"
        variant="outline"
        size="lg"
        onClick={() => signInWith('github')}
        disabled={startingProvider !== null || !authBaseUrl || !termsAccepted}
      >
        <img src="https://thesvg.org/icons/github/default.svg" alt="" aria-hidden="true" />
        <span>{startingProvider === 'github' ? 'Connecting to GitHub…' : 'Sign in with GitHub'}</span>
      </Button>
      {startingProvider && (
        <p className="login-provider-status" role="status">
          Redirecting to {startingProvider === 'github' ? 'GitHub' : 'Google'} sign-in…
        </p>
      )}
      {error && <p className="login-provider-error" role="alert">{error}</p>}
    </div>
  )
}
