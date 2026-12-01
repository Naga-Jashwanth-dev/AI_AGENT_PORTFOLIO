'use client'

import Image from 'next/image'
import { BadgeCheck, Clock3, FileText, Image as ImageIcon, Library, Pin, SquarePen, Trash2, UserRound, X } from 'lucide-react'
import { useState } from 'react'
import useSWR from 'swr'
import type { MembershipSummary } from '@/lib/membership-types'

export type DashboardOption = 'new-chat' | 'images' | 'scheduled' | 'library' | 'plugins' | 'explore' | 'resume-builder' | 'portfolio' | 'membership'

type PinnedConversation = { id: string; title: string; isPinned: boolean }
type ChatHistoryResponse = { conversations: PinnedConversation[] }

async function fetchChatHistory(url: string): Promise<ChatHistoryResponse> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || 'Chat history could not be loaded.')
  return payload as ChatHistoryResponse
}

const navigationOptions = [
  { id: 'new-chat', label: 'AI CHATBOT', icon: SquarePen },
  { id: 'images', label: 'Images', icon: ImageIcon },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'resume-builder', label: 'Resume Builder', icon: FileText },
  { id: 'portfolio', label: 'Portfolio Builder', icon: UserRound },
] as const

const membershipNavigationOption = { id: 'membership', label: 'Membership', icon: BadgeCheck } as const

export function DashboardSidebar({
  isOpen,
  isSignedIn,
  isAdmin,
  selectedOption,
  userName,
  userEmail,
  profileImageUrl,
  membership,
  onClose,
  onSelectOption,
  onOpenPinnedConversation,
}: {
  isOpen: boolean
  isSignedIn: boolean
  isAdmin?: boolean
  selectedOption: DashboardOption
  userName: string
  userEmail?: string
  profileImageUrl?: string | null
  membership?: MembershipSummary | null
  onClose: () => void
  onSelectOption: (option: DashboardOption) => void
  onOpenPinnedConversation: (conversationId: string) => void
}) {
  const { data, error, isLoading, mutate } = useSWR<ChatHistoryResponse>(isSignedIn ? '/api/chat' : null, fetchChatHistory)
  const [workingConversationId, setWorkingConversationId] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const pinnedConversations = data?.conversations.filter((conversation) => conversation.isPinned) ?? []
  const recentConversations = data?.conversations.filter((conversation) => !conversation.isPinned).slice(0, 8) ?? []
  const visibleNavigationOptions = isSignedIn && isAdmin === false
    ? [...navigationOptions, membershipNavigationOption]
    : navigationOptions

  async function updateConversation(conversation: PinnedConversation, action: 'pin' | 'delete') {
    if (workingConversationId) return
    if (action === 'delete' && !window.confirm(`Delete “${conversation.title}”? This also removes its saved messages and cannot be undone.`)) return

    setWorkingConversationId(conversation.id)
    setActionError('')
    try {
      const response = await fetch(`/api/chat/${conversation.id}`, {
        method: action === 'pin' ? 'PATCH' : 'DELETE',
        headers: action === 'pin' ? { 'Content-Type': 'application/json' } : undefined,
        credentials: 'same-origin',
        ...(action === 'pin' ? { body: JSON.stringify({ isPinned: !conversation.isPinned }) } : {}),
      })
      const payload = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(payload?.error || `Could not ${action === 'pin' ? 'update' : 'delete'} this chat.`)
      await mutate()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Could not update this chat.')
    } finally {
      setWorkingConversationId(null)
    }
  }

  function renderConversation(conversation: PinnedConversation) {
    const isWorking = workingConversationId === conversation.id
    return (
      <li className="dashboard-chat-row" key={conversation.id}>
        <button className="dashboard-chat-open" type="button" onClick={() => onOpenPinnedConversation(conversation.id)} title={conversation.title}>
          {conversation.title}
        </button>
        <div className="dashboard-chat-actions">
          <button
            className="dashboard-chat-action"
            type="button"
            onClick={() => void updateConversation(conversation, 'pin')}
            disabled={workingConversationId !== null}
            aria-label={conversation.isPinned ? `Unpin ${conversation.title}` : `Pin ${conversation.title}`}
            title={conversation.isPinned ? 'Unpin chat' : 'Pin chat'}
          >
            <Pin aria-hidden="true" size={14} />
          </button>
          <button
            className="dashboard-chat-action dashboard-chat-delete"
            type="button"
            onClick={() => void updateConversation(conversation, 'delete')}
            disabled={workingConversationId !== null}
            aria-label={`Delete ${conversation.title}`}
            title="Delete chat"
          >
            <Trash2 aria-hidden="true" size={14} />
          </button>
        </div>
        {isWorking && <span className="sr-only" role="status">Updating {conversation.title}</span>}
      </li>
    )
  }

  return (
    <>
      <aside
        id="candidate-sidebar"
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={`agent-sidebar ${isOpen ? 'agent-sidebar-open' : ''}`}
      >
        <div className="agent-sidebar-content">
          <div className="agent-brand-row">
            <a className="agent-brand" href="/" aria-label="INFINITY CODERS AI home">
              <Image className="agent-brand-mark" src="/infinity-coders-logo.png" alt="" aria-hidden="true" width={48} height={48} />
              <span>INFINITY CODERS <span className="agent-brand-ai">AI</span></span>
            </a>
            <button className="agent-icon-button agent-close-menu" type="button" aria-label="Close menu" onClick={onClose}><X size={18} /></button>
          </div>

          <nav className="dashboard-sidebar-nav" aria-label="Dashboard">
            {visibleNavigationOptions.map((option) => (
              <button
                key={option.id}
                className="dashboard-sidebar-option"
                type="button"
                onClick={() => onSelectOption(option.id)}
                aria-current={selectedOption === option.id ? 'page' : undefined}
              >
                <option.icon aria-hidden="true" size={19} strokeWidth={1.8} />
                <span>{option.label}</span>
              </button>
            ))}
          </nav>

          <section className="dashboard-sidebar-pinned" aria-labelledby="dashboard-pinned-title">
            <h2 id="dashboard-pinned-title"><Pin aria-hidden="true" size={15} /> Pinned</h2>
            {error ? <p className="dashboard-sidebar-empty" role="alert">Pinned chats could not be loaded.</p>
              : isLoading ? <p className="dashboard-sidebar-empty" role="status">Loading pinned chats…</p>
                : pinnedConversations.length ? (
                  <ul>
                    {pinnedConversations.map(renderConversation)}
                  </ul>
                ) : <p className="dashboard-sidebar-empty">{isSignedIn ? 'Pin a conversation from History to keep it here.' : 'Sign in to see your pinned chats.'}</p>}
          </section>

          <section className="dashboard-sidebar-recent" aria-labelledby="dashboard-recent-title">
            <h2 id="dashboard-recent-title"><Clock3 aria-hidden="true" size={15} /> Recent chats</h2>
            {error ? <p className="dashboard-sidebar-empty" role="alert">Recent chats could not be loaded.</p>
              : isLoading ? <p className="dashboard-sidebar-empty" role="status">Loading recent chats…</p>
                : recentConversations.length ? (
                  <ul>
                    {recentConversations.map(renderConversation)}
                  </ul>
                ) : <p className="dashboard-sidebar-empty">{isSignedIn ? 'Your recent conversations will appear here.' : 'Sign in to see your recent chats.'}</p>}
            {actionError && <p className="dashboard-sidebar-empty" role="alert">{actionError}</p>}
          </section>
        </div>

        <div className="agent-sidebar-bottom">
          <div className="agent-profile-avatar">{profileImageUrl ? <img src={profileImageUrl} alt="" /> : userName.slice(0, 1).toUpperCase()}</div>
          <div className="agent-profile-label">
            <strong>{userName}</strong>
            <span>{userEmail || 'Private until you publish'}</span>
            {isSignedIn && isAdmin === false && membership && (
              <span className="agent-profile-membership">{membership.plan.displayName} membership · {membership.status}</span>
            )}
          </div>
        </div>
      </aside>
      {isOpen && <button className="agent-mobile-scrim" type="button" aria-label="Close navigation" onClick={onClose} />}
    </>
  )
}
