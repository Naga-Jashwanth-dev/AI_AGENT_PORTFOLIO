'use client'

import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

const loadingDuration = 3_000

const loadingMessages = [
  'Initializing AI Agent...',
  'Preparing Intelligence...',
  'Connecting AI Systems...',
  'Almost Ready...',
]

export function AppLoadingGate({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const isLegalPolicyPage = ['/terms-and-conditions', '/privacy-policy', '/refund-policy', '/cancellation-policy'].includes(pathname)
  const [isReady, setIsReady] = useState(false)
  const [messageIndex, setMessageIndex] = useState(0)
  const [hasLoadIssue, setHasLoadIssue] = useState(false)
  const hasCompletedInitialLoad = useRef(false)
  const previousPathname = useRef(pathname)
  const routeTimer = useRef<number | null>(null)

  const showRouteLoading = useCallback(() => {
    setIsReady(false)
    setHasLoadIssue(false)
    setMessageIndex(0)
    if (routeTimer.current !== null) window.clearTimeout(routeTimer.current)
    routeTimer.current = window.setTimeout(() => {
      routeTimer.current = null
      setIsReady(true)
    }, loadingDuration)
  }, [])

  useEffect(() => {
    let isFinished = false
    let resourcesLoaded = document.readyState === 'complete'
    let minimumDurationElapsed = false
    let revealFrame = 0
    let secondRevealFrame = 0

    const finishLoading = () => {
      if (isFinished) return
      isFinished = true
      hasCompletedInitialLoad.current = true
      window.clearTimeout(minimumDurationTimer)
      window.clearTimeout(fallbackTimer)
      window.clearInterval(messageTimer)
      window.removeEventListener('load', handleWindowLoad)
      window.removeEventListener('error', handleResourceError, true)
      revealFrame = window.requestAnimationFrame(() => {
        secondRevealFrame = window.requestAnimationFrame(() => setIsReady(true))
      })
    }

    const revealWhenReady = () => {
      if (resourcesLoaded && minimumDurationElapsed) finishLoading()
    }
    const handleWindowLoad = () => {
      resourcesLoaded = true
      revealWhenReady()
    }
    const handleResourceError = () => setHasLoadIssue(true)
    const minimumDurationTimer = window.setTimeout(() => {
      minimumDurationElapsed = true
      revealWhenReady()
    }, loadingDuration)
    const fallbackTimer = window.setTimeout(finishLoading, 10_000)
    const messageTimer = window.setInterval(() => {
      setMessageIndex((currentIndex) => (currentIndex + 1) % loadingMessages.length)
    }, 1_700)

    window.addEventListener('error', handleResourceError, true)
    if (!resourcesLoaded) window.addEventListener('load', handleWindowLoad, { once: true })

    return () => {
      isFinished = true
      window.clearTimeout(minimumDurationTimer)
      window.clearTimeout(fallbackTimer)
      window.clearInterval(messageTimer)
      window.removeEventListener('load', handleWindowLoad)
      window.removeEventListener('error', handleResourceError, true)
      window.cancelAnimationFrame(revealFrame)
      window.cancelAnimationFrame(secondRevealFrame)
    }
  }, [])

  useEffect(() => {
    if (previousPathname.current === pathname) return
    previousPathname.current = pathname
    if (!hasCompletedInitialLoad.current || routeTimer.current !== null) return
    showRouteLoading()
  }, [pathname, showRouteLoading])

  useEffect(() => {
    const handleInternalNavigation = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      if (!(event.target instanceof Element)) return

      const link = event.target.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return

      const destination = new URL(link.href, window.location.href)
      if (destination.origin !== window.location.origin) return
      if (destination.pathname === window.location.pathname && destination.search === window.location.search) return

      showRouteLoading()
    }

    document.addEventListener('click', handleInternalNavigation, true)
    return () => {
      document.removeEventListener('click', handleInternalNavigation, true)
      if (routeTimer.current !== null) window.clearTimeout(routeTimer.current)
    }
  }, [showRouteLoading])

  return (
    <>
      <div className={`app-loading-content${isReady || isLegalPolicyPage ? ' app-loading-content--ready' : ''}`}>
        {children}
      </div>
      <div
        className={`app-loading-screen${isReady || isLegalPolicyPage ? ' app-loading-screen--dismissed' : ''}`}
      >
        <div className="app-loading-card">
          <div className="app-loading-logo-shell">
            <Image
              className="app-loading-logo"
              src="/infinity-coders-ai-emblem.png"
              alt=""
              aria-hidden="true"
              width={240}
              height={240}
              priority
            />
          </div>
          <p className="app-loading-team">INFINITY CODERS</p>
          <h1 className="app-loading-title">INFINITY CODERS AI</h1>
          <p className="app-loading-message" role="status" aria-live="polite" aria-atomic="true">
            {hasLoadIssue ? 'Opening your workspace...' : loadingMessages[messageIndex]}
          </p>
          <div className="app-loading-indicator" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>
      </div>
    </>
  )
}
