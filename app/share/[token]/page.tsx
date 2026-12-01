import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { eq } from 'drizzle-orm'
import { ChatbotMarkdown } from '@/components/chatbot-markdown'
import { LegalPolicyLinks } from '@/components/legal-policy-page'
import { parsePendingActionsMarker } from '@/lib/chat-action-approval'
import { db } from '@/lib/db'
import { chatShares } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata: Metadata = {
  title: 'Shared conversation | INFINITY CODERS AI',
  description: 'A read-only conversation shared with INFINITY CODERS AI.',
  robots: { index: false, follow: false },
}

type SharedMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  attachmentName: string | null
}

export default async function SharedChatPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!/^[a-f0-9]{64}$/.test(token)) notFound()

  const [share] = await db
    .select({ title: chatShares.title, messages: chatShares.messages })
    .from(chatShares)
    .where(eq(chatShares.token, token))
    .limit(1)
  if (!share) notFound()

  const messages = (share.messages as SharedMessage[]).map((message) => ({
    ...message,
    content: message.role === 'assistant' ? parsePendingActionsMarker(message.content).content : message.content,
  }))

  return (
    <main className="shared-chat-page">
      <div className="shared-chat-shell">
        <header className="shared-chat-header">
          <div>
            <p>INFINITY CODERS AI</p>
            <h1>{share.title}</h1>
          </div>
          <span className="shared-chat-badge">Read-only shared chat</span>
        </header>
        <section className="shared-chat-transcript" aria-label="Shared conversation">
          {messages.map((message) => (
            <article className={`shared-chat-message ${message.role}`} key={message.id}>
              <span className="shared-chat-role">{message.role === 'user' ? 'You' : 'INFINITY CODERS AI'}</span>
              {message.attachmentName && <span className="shared-chat-attachment">Attachment: {message.attachmentName}</span>}
              {message.role === 'assistant'
                ? <div className="chatbot-reply-markdown"><ChatbotMarkdown content={message.content} /></div>
                : <p>{message.content || 'Attachment shared'}</p>}
            </article>
          ))}
        </section>
        <footer className="shared-chat-footer">
          <span>This is a read-only snapshot of a conversation.</span>
          <Link href="/">Explore INFINITY CODERS AI</Link>
          <LegalPolicyLinks className="shared-chat-footer-policies" />
        </footer>
      </div>
    </main>
  )
}
