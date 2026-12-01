import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { AppLoadingGate } from '@/components/app-loading-gate'
import '../node_modules/katex/dist/katex.min.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'INFINITY CODERS AI — Portfolio & AI Workspace',
  description: 'Create a candidate-owned portfolio and get expert help with visual media, audio and video, software development, and documents.',
  generator: 'v0.app',
  icons: {
    icon: '/agent-tab-icon.png',
    apple: '/agent-tab-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#f5f5ee',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <AppLoadingGate>{children}</AppLoadingGate>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
