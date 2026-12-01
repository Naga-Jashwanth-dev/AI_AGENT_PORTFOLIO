export function getPublicPortfolioUrl(slug: string, requestUrl: string, productionHost?: string | null) {
  try {
    const configuredHost = productionHost?.trim()
    const originCandidate = configuredHost
      ? configuredHost.startsWith('http') ? configuredHost : `https://${configuredHost}`
      : new URL(requestUrl).origin
    const url = new URL(originCandidate)
    const hostname = url.hostname.toLowerCase()
    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname.endsWith('.localhost')
    if (url.protocol !== 'https:' || isLocalhost) return null
    return new URL(`/${encodeURIComponent(slug)}`, url.origin).toString()
  } catch {
    return null
  }
}
