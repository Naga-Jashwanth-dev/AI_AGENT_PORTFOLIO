'use client'

import { useState, type FormEvent, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { createAppAuthClient } from '@/lib/auth/client'
import { Button } from '@/components/ui/button'

type ResetPasswordFormProps = {
  authBaseUrl?: string
  token?: string
  authError?: string
}

export function ResetPasswordForm({ authBaseUrl, token, authError }: ResetPasswordFormProps) {
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isComplete, setIsComplete] = useState(false)
  const [error, setError] = useState(
    authError || (!token ? 'This password reset link is invalid or has expired. Request a new one to continue.' : null),
  )

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!token || !authBaseUrl) {
      setError('This password reset link is invalid or has expired. Request a new one to continue.')
      return
    }

    setIsSubmitting(true)
    try {
      const auth = createAppAuthClient(authBaseUrl)
      const result = await auth.resetPassword({ newPassword: password, token })
      if (result.error) {
        setError(result.error.message || 'We couldn’t reset your password. Request a new link and try again.')
        return
      }
      setIsComplete(true)
    } catch (caughtError) {
      const detail = caughtError instanceof Error
        ? caughtError.message.replace(/[\r\n]+/g, ' ').trim().slice(0, 180)
        : ''
      setError(detail || 'We couldn’t reset your password. Request a new link and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) {
      event.preventDefault()
    }
  }

  if (isComplete) {
    return (
      <div className="login-auth-form" role="status">
        <p className="login-auth-hint">Your password has been reset. You can now sign in with your new password.</p>
        <Link className="login-register-note" href="/login">Back to sign in</Link>
      </div>
    )
  }

  return (
    <form className="login-auth-form" onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
      <div className="login-auth-field">
        <label htmlFor="reset-password">New password</label>
        <input
          id="reset-password"
          className="login-auth-input"
          type="password"
          name="new-password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          disabled={!token || !authBaseUrl}
        />
        <p className="login-auth-hint">Use at least 8 characters.</p>
      </div>
      <Button className="login-auth-submit" type="submit" size="lg" disabled={isSubmitting || !token || !authBaseUrl}>
        {isSubmitting ? 'Please wait…' : 'Reset password'}
      </Button>
      {error && <p className="login-auth-error" role="alert">{error}</p>}
      <Link className="login-register-note" href="/login">Back to sign in</Link>
    </form>
  )
}
