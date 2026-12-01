const brandedPortfolioHost = 'v0-infinity-coders-ai-portfolio.vercel.app'

export function getPublicPortfolioUrl(slug: string, requestUrl: string, productionHost?: string | null) {
  try {
    const request = new URL(requestUrl)
    const requestHostname = request.hostname.toLowerCase()
    const isLocalRequest = requestHostname === 'localhost' || requestHostname === '127.0.0.1' || requestHostname === '::1' || requestHostname.endsWith('.localhost')
    if (request.protocol !== 'https:' || isLocalRequest) return null

    const configuredHost = productionHost?.trim()
    const originCandidate = configuredHost
      ? configuredHost.startsWith('http') ? configuredHost : `https://${configuredHost}`
      : request.origin
    const productionUrl = new URL(originCandidate)
    const productionHostname = productionUrl.hostname.toLowerCase()
    const isLocalProductionHost = productionHostname === 'localhost' || productionHostname === '127.0.0.1' || productionHostname === '::1' || productionHostname.endsWith('.localhost')
    if (productionUrl.protocol !== 'https:' || isLocalProductionHost) return null

    return new URL(`/${encodeURIComponent(slug)}`, `https://${brandedPortfolioHost}`).toString()
  } catch {
    return null
  }
}
