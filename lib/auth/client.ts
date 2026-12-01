import { createAuthClient as createNeonAuthClient } from '@neon/neon-js/auth'

export function createAppAuthClient(baseUrl: string) {
  return createNeonAuthClient(new URL(baseUrl, window.location.origin).toString())
}
