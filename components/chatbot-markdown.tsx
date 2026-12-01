'use client'

import { Children, isValidElement, useState, type ReactNode } from 'react'
import { Check, Copy, Download, Share2 } from 'lucide-react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { MermaidDiagram } from '@/components/mermaid-diagram'

type MermaidCodeProps = {
  className?: string
  children?: ReactNode
}

function getMermaidSource(children: ReactNode) {
  const codeElement = Children.toArray(children).find((child) => isValidElement(child) && child.type === 'code')

  if (!isValidElement<MermaidCodeProps>(codeElement) || !/\blanguage-mermaid\b/.test(codeElement.props.className ?? '')) {
    return null
  }

  return String(codeElement.props.children ?? '').replace(/\n$/, '')
}

function isGeneratedImage(src: string) {
  try {
    const url = new URL(src)
    return url.protocol === 'https:'
      && url.hostname.endsWith('.blob.vercel-storage.com')
      && /^\/ai-chat-images\/[^/]+\/[^/]+\.(?:png|jpg)$/i.test(url.pathname)
  } catch {
    return false
  }
}

function ChatImage({
  src,
  alt,
  title,
  conversationId,
  messageId,
}: {
  src: string
  alt?: string
  title?: string
  conversationId?: string | null
  messageId?: string
}) {
  const [status, setStatus] = useState('')
  const [working, setWorking] = useState(false)

  if (!isGeneratedImage(src) || !conversationId || !messageId) {
    return <img src={src} alt={alt ?? 'Chat image'} title={title} loading="lazy" decoding="async" />
  }

  const imageActionUrl = `/api/chat/image/${encodeURIComponent(conversationId)}/${encodeURIComponent(messageId)}`

  function announce(message: string) {
    setStatus(message)
    window.setTimeout(() => setStatus(''), 2200)
  }

  async function copyImage() {
    setWorking(true)
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('Image clipboard is unavailable.')
      const clipboardImage = fetch(imageActionUrl).then(async (response) => {
        if (!response.ok) throw new Error('Image could not be loaded.')
        const image = await response.blob()
        if (image.type === 'image/png') return image

        const bitmap = await createImageBitmap(image)
        try {
          const canvas = document.createElement('canvas')
          canvas.width = bitmap.width
          canvas.height = bitmap.height
          const context = canvas.getContext('2d')
          if (!context) throw new Error('Image could not be prepared for copying.')
          context.drawImage(bitmap, 0, 0)
          return await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((png) => png ? resolve(png) : reject(new Error('Image conversion failed.')), 'image/png')
          })
        } finally {
          bitmap.close()
        }
      })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': clipboardImage })])
      announce('Image copied')
    } catch {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard is unavailable.')
        await navigator.clipboard.writeText(src)
        announce('Image link copied')
      } catch {
        announce('Copy unavailable')
      }
    } finally {
      setWorking(false)
    }
  }

  async function shareImage() {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'AI-generated image', url: src })
        announce('Share options opened')
        return
      }
      if (!navigator.clipboard?.writeText) throw new Error('Sharing is unavailable.')
      await navigator.clipboard.writeText(src)
      announce('Image link copied')
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard is unavailable.')
        await navigator.clipboard.writeText(src)
        announce('Image link copied')
      } catch {
        announce('Sharing unavailable')
      }
    }
  }

  return (
    <div className="chatbot-generated-image">
      <img src={src} alt={alt ?? 'AI-generated image'} title={title} loading="lazy" decoding="async" />
      <div className="chatbot-image-actions" role="group" aria-label="Generated image actions">
        <button type="button" className="chatbot-image-action" onClick={() => void copyImage()} disabled={working} aria-label="Copy image" title="Copy image">
          {status === 'Image copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span>Copy</span>
        </button>
        <button type="button" className="chatbot-image-action" onClick={() => void shareImage()} aria-label="Share image" title="Share image">
          <Share2 aria-hidden="true" />
          <span>Share</span>
        </button>
        <a className="chatbot-image-action" href={imageActionUrl} download="ai-generated-image" aria-label="Download image" title="Download image">
          <Download aria-hidden="true" />
          <span>Download</span>
        </a>
        <span className="chatbot-image-action-status" role="status" aria-live="polite">{status}</span>
      </div>
    </div>
  )
}

const markdownComponents: Components = {
  a({ href, children, ...props }) {
    const external = typeof href === 'string' && /^https?:\/\//i.test(href)
    let resolvedHref = href

    if (typeof href === 'string') {
      try {
        const url = new URL(href)
        if (url.hostname.endsWith('.blob.vercel-storage.com') && url.pathname.toLowerCase().endsWith('.pdf')) {
          url.searchParams.delete('download')
          resolvedHref = url.toString()
        }
      } catch {
        resolvedHref = href
      }
    }

    return (
      <a
        {...props}
        href={resolvedHref}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer' : undefined}
      >
        {children}
      </a>
    )
  },
  pre({ children, ...props }) {
    const mermaidSource = getMermaidSource(children)
    if (mermaidSource !== null) return <MermaidDiagram source={mermaidSource} />
    return <pre {...props}>{children}</pre>
  },
  img({ src, alt, title }) {
    if (typeof src !== 'string') return null
    return <img src={src} alt={alt ?? 'Chat image'} title={title} loading="lazy" decoding="async" />
  },
}

export function ChatbotMarkdown({ content, conversationId, messageId }: { content: string; conversationId?: string | null; messageId?: string }) {
  const components: Components = {
    ...markdownComponents,
    img({ src, alt, title }) {
      if (typeof src !== 'string') return null
      return <ChatImage src={src} alt={alt} title={title} conversationId={conversationId} messageId={messageId} />
    },
    a({ href, children, ...props }) {
      const external = typeof href === 'string' && /^https?:\/\//i.test(href)
      let resolvedHref = href

      if (typeof href === 'string') {
        try {
          const url = new URL(href)
          const isGeneratedDocument = url.hostname.endsWith('.blob.vercel-storage.com')
            && url.pathname.startsWith('/ai-chat-documents/')
          const isExcelDownload = isGeneratedDocument && url.pathname.toLowerCase().endsWith('.xlsx')

          if (isGeneratedDocument && !isExcelDownload && conversationId && messageId) {
            resolvedHref = `/api/chat/document/${conversationId}/${messageId}`
          } else if (url.hostname.endsWith('.blob.vercel-storage.com') && url.pathname.toLowerCase().endsWith('.pdf')) {
            url.searchParams.delete('download')
            resolvedHref = url.toString()
          }
        } catch {
          resolvedHref = href
        }
      }

      return (
        <a
          {...props}
          href={resolvedHref}
          target={external ? '_blank' : undefined}
          rel={external ? 'noopener noreferrer' : undefined}
        >
          {children}
        </a>
      )
    },
  }

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      components={components}
    >
      {content}
    </ReactMarkdown>
  )
}
