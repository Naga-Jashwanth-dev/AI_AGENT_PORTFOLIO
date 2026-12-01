export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get('origin')
  if (origin) {
    try {
      const originUrl = new URL(origin)
      const requestUrl = new URL(request.url)
      const forwardedHosts = request.headers.get('x-forwarded-host')
        ?.split(',')
        .map((host) => host.trim().toLowerCase())
        .filter(Boolean) ?? []
      const expectedHosts = [
        ...forwardedHosts,
        request.headers.get('host')?.toLowerCase(),
        requestUrl.host.toLowerCase(),
      ].filter((host): host is string => Boolean(host))
      const forwardedProtocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
      const expectedProtocol = forwardedProtocol
        ? `${forwardedProtocol.toLowerCase()}:`
        : requestUrl.protocol

      if (originUrl.protocol !== 'https:' && originUrl.protocol !== 'http:') return false

      const matchesRequestOrigin =
        originUrl.protocol === expectedProtocol &&
        expectedHosts.includes(originUrl.host.toLowerCase())

      return matchesRequestOrigin || request.headers.get('sec-fetch-site') === 'same-origin'
    } catch {
      return false
    }
  }

  return request.headers.get('sec-fetch-site') !== 'cross-site'
}
