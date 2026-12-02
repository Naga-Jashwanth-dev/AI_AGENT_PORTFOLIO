'use client'

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Activity as ActivityIcon, ArrowUp, Camera, Check, Copy, Download, FileText, Files, Image as ImageIcon, LoaderCircle, Mic, Paperclip, Pencil, Plus, RotateCcw, Share, Volume2, X } from 'lucide-react'
import useSWR from 'swr'
import { AdministratorRoster } from '@/components/administrator-roster'
import { ChatbotMarkdown } from '@/components/chatbot-markdown'
import { parsePendingActionsMarker, type PendingChatAction } from '@/lib/chat-action-approval'
import { getDocumentGenerationFormat } from '@/lib/chat-document-intent'
import type { MembershipSummary } from '@/lib/membership-types'

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  attachmentName?: string
  attachmentKind?: 'image' | 'file'
}

type ChatConversation = { id: string; title: string; createdAt: string; updatedAt: string; isPinned: boolean }
type ChatHistoryResponse = { conversations: ChatConversation[] }
type ChatDetailResponse = { conversation: ChatConversation; messages: Array<ChatMessage & { createdAt: string }> }
type AgentActivity = {
  id: string
  conversationId: string | null
  messageId: string | null
  eventType: string
  status: string
  summary: string
  details: Record<string, unknown>
  createdAt: string
}
type AgentActivityResponse = { activities: AgentActivity[] }
export type ChatbotDashboardRequest = {
  action: 'new-chat' | 'images' | 'conversation'
  token: number
  conversationId?: string
}

async function fetchChatHistory(url: string) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || 'Chat history could not be loaded.')
  return payload as ChatHistoryResponse
}

async function fetchAgentActivity(url: string) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || 'Agent activity could not be loaded.')
  return payload as AgentActivityResponse
}

function formatActivityType(eventType: string) {
  return eventType.split('_').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')
}

type SpeechRecognitionResultItem = { 0: { transcript: string } }
type SpeechRecognitionEvent = { results: ArrayLike<SpeechRecognitionResultItem> }
type SpeechRecognitionErrorEvent = { error: string }
type BrowserSpeechRecognition = {
  lang: string
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => BrowserSpeechRecognition
  webkitSpeechRecognition?: new () => BrowserSpeechRecognition
}

const starters = [
  'Design a multi-agent workflow with human approval and error recovery',
  'Create a polished PDF report about a new product launch',
  'Create an Excel workbook for tracking a monthly budget',
  'Summarize this PDF and extract its key details',
]
const maxAttachmentCharacters = 8_000
const maxImageBytes = 4 * 1024 * 1024
const maxDocumentBytes = 3 * 1024 * 1024
const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp']
const acceptedDocumentExtensions = ['pdf', 'docx', 'pptx', 'xlsx', 'odt', 'ods', 'odp', 'epub', 'rtf', 'txt', 'md', 'csv', 'json', 'html']

function isImageGenerationPrompt(value: string) {
  return /\b(?:generate|create|make|draw|paint|illustrate|render)\b/i.test(value)
    && /\b(?:image|picture|photo|artwork|illustration|wallpaper|poster|logo|icon|graphic)\b/i.test(value)
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('File could not be read.'))
    reader.onerror = () => reject(new Error('File could not be read.'))
    reader.readAsDataURL(file)
  })
}

function findVoiceForGender(voices: SpeechSynthesisVoice[], gender: 'male' | 'female') {
  const voiceNamePatterns = {
    female: /\b(?:female|woman|samantha|victoria|karen|zira|aria|jenny|susan|hazel|heera|veena|kendra|sara|natasha|eva|joanna|kimberly|tessa|moira|fiona|serena|ava|allison|salli)\b/i,
    male: /\b(?:male|man|david|mark|daniel|james|guy|ryan|george|fred|tom|aaron|liam|christopher|matthew|rishi|ravi|aditya|hemant|sanjay|john|arthur|oliver|brian|eric)\b/i,
  }
  const pattern = voiceNamePatterns[gender]
  return voices.find((voice) => pattern.test(voice.name))
    ?? voices.find((voice) => pattern.test(voice.voiceURI))
}

export function ChatbotAgent({
  isSignedIn,
  userGender,
  isAdmin,
  membership,
  onManageMembership,
  onMembershipRefresh,
  dashboardRequest,
}: {
  isSignedIn: boolean
  userGender?: 'male' | 'female' | null
  isAdmin?: boolean
  membership?: MembershipSummary | null
  onManageMembership?: () => void
  onMembershipRefresh?: () => void
  dashboardRequest: ChatbotDashboardRequest
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [prompt, setPrompt] = useState('')
  const [attachment, setAttachment] = useState<{ name: string; imageDataUrl?: string; fileDataUrl?: string; kind: 'image' | 'file' } | null>(null)
  const [showAttachmentOptions, setShowAttachmentOptions] = useState(false)
  const [isCameraOpen, setIsCameraOpen] = useState(false)
  const [isThinking, setIsThinking] = useState(false)
  const [isStreaming, setIsStreaming] = useState(false)
  const [workingActionId, setWorkingActionId] = useState<string | null>(null)
  const [isListening, setIsListening] = useState(false)
  const [error, setError] = useState('')
  const [microphonePreviewUrl, setMicrophonePreviewUrl] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [speakingReplyId, setSpeakingReplyId] = useState<string | null>(null)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [shareUrl, setShareUrl] = useState('')
  const [shareStatus, setShareStatus] = useState('')
  const [isShareActionPending, setIsShareActionPending] = useState(false)
  const [showActivity, setShowActivity] = useState(false)
  const { mutate: refreshHistory } = useSWR<ChatHistoryResponse>(isSignedIn ? '/api/chat' : null, fetchChatHistory)
  const {
    data: activityData,
    error: activityError,
    isLoading: isLoadingActivity,
    mutate: refreshActivity,
  } = useSWR<AgentActivityResponse>(isSignedIn && showActivity ? '/api/agent/activity?limit=100' : null, fetchAgentActivity)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const cameraDialogRef = useRef<HTMLDialogElement>(null)
  const shareDialogRef = useRef<HTMLDialogElement>(null)
  const cameraVideoRef = useRef<HTMLVideoElement>(null)
  const cameraStreamRef = useRef<MediaStream | null>(null)
  const speakingReplyIdRef = useRef<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const handledDashboardRequestRef = useRef(0)
  const threadRef = useRef<HTMLDivElement>(null)
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null)

  useEffect(() => {
    const thread = threadRef.current
    if (thread) thread.scrollTo({ top: messages.length ? thread.scrollHeight : 0, behavior: messages.length ? 'smooth' : 'auto' })
  }, [messages, isStreaming])

  useEffect(() => {
    const dialog = cameraDialogRef.current
    if (isCameraOpen && dialog && !dialog.open) dialog.showModal()
    if (!isCameraOpen && dialog?.open) dialog.close()

    const video = cameraVideoRef.current
    if (isCameraOpen && video && cameraStreamRef.current) {
      video.srcObject = cameraStreamRef.current
      void video.play().catch(() => setError('The camera preview could not be started. Try again.'))
    }
    return () => {
      if (video) video.srcObject = null
    }
  }, [isCameraOpen])

  useEffect(() => () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
    cameraStreamRef.current = null
  }, [])

  async function sendMessage(event?: FormEvent) {
    event?.preventDefault()
    const trimmedPrompt = prompt.trim()
    if (!isSignedIn || isStreaming || (!trimmedPrompt && !attachment)) return

    const submittedEditMessageId = editingMessageId
    const editIndex = submittedEditMessageId ? messages.findIndex((message) => message.id === submittedEditMessageId) : -1
    if (submittedEditMessageId && editIndex < 0) return

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmedPrompt,
      attachmentName: attachment?.name,
      attachmentKind: attachment?.kind,
    }
    const submittedAttachment = attachment
    const assistantId = crypto.randomUUID()
    const nextMessages = editIndex >= 0
      ? [...messages.slice(0, editIndex), { ...messages[editIndex], content: trimmedPrompt, attachmentName: undefined, attachmentKind: undefined }, { id: assistantId, role: 'assistant' as const, content: '' }]
      : [...messages, userMessage, { id: assistantId, role: 'assistant' as const, content: '' }]

    setMessages(nextMessages)
    setPrompt('')
    setAttachment(null)
    setError('')
    setIsStreaming(true)
    ;[fileInputRef, photoInputRef, cameraInputRef].forEach((ref) => { if (ref.current) ref.current.value = '' })

    let isGeneratedOutputRequest = false
    try {
      const documentFormat = !submittedEditMessageId && (!submittedAttachment || submittedAttachment.kind === 'file')
        ? getDocumentGenerationFormat(trimmedPrompt)
        : null
      const generateImageRequest = !submittedEditMessageId
        && !submittedAttachment
        && !documentFormat
        && isImageGenerationPrompt(trimmedPrompt)
      const generateDocumentRequest = Boolean(documentFormat)
      isGeneratedOutputRequest = generateImageRequest || generateDocumentRequest
      const response = await fetch(
        generateImageRequest ? '/api/chat/image' : generateDocumentRequest ? '/api/chat/document' : submittedEditMessageId ? '/api/chat/edit' : '/api/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(generateImageRequest
            ? { conversationId, prompt: trimmedPrompt }
            : generateDocumentRequest
              ? {
                  conversationId,
                  format: documentFormat,
                  prompt: trimmedPrompt,
                  attachmentName: submittedAttachment?.name,
                  attachmentDataUrl: submittedAttachment?.fileDataUrl,
                }
              : {
                  conversationId,
                  editMessageId: submittedEditMessageId ?? undefined,
                  message: { content: trimmedPrompt, attachmentName: submittedAttachment?.name, attachmentKind: submittedAttachment?.kind, imageDataUrl: submittedAttachment?.imageDataUrl, attachmentDataUrl: submittedAttachment?.fileDataUrl },
                  think: isThinking,
                }),
        },
      )
      if (!response.ok) {
        const payload = await response.json().catch(() => null)
        throw new Error(payload?.error || 'The assistant could not reply. Please try again.')
      }

      if (generateImageRequest || generateDocumentRequest) {
        const payload = await response.json() as { conversationId?: string; userMessageId?: string; messageId?: string; content?: string; error?: string }
        const fallbackError = generateImageRequest ? 'The image could not be generated. Please try again.' : 'The document could not be generated. Please try again.'
        if (!payload.conversationId || !payload.userMessageId || !payload.messageId || !payload.content) throw new Error(payload.error || fallbackError)
        setConversationId(payload.conversationId)
        setMessages((current) => current.map((message) => message.id === userMessage.id
          ? { ...message, id: payload.userMessageId! }
          : message.id === assistantId
            ? { ...message, id: payload.messageId!, content: payload.content! }
            : message))
        void refreshHistory().catch(() => undefined)
        void refreshActivity().catch(() => undefined)
        return
      }
      if (!response.body) throw new Error('The assistant could not reply. Please try again.')

      const savedConversationId = response.headers.get('X-Conversation-Id')
      if (savedConversationId) setConversationId(savedConversationId)
      const savedUserMessageId = response.headers.get('X-User-Message-Id')
      if (savedUserMessageId) {
        const optimisticUserMessageId = submittedEditMessageId ?? userMessage.id
        setMessages((current) => current.map((message) => message.id === optimisticUserMessageId ? { ...message, id: savedUserMessageId } : message))
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let answer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        answer += decoder.decode(value, { stream: true })
        setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, content: answer } : message))
      }
      answer += decoder.decode()
      if (!answer.trim()) throw new Error('The assistant returned an empty reply. Please try again.')
      const actionMessage = parsePendingActionsMarker(answer)
      setMessages((current) => current.map((message) => message.id === assistantId
        ? { ...message, id: actionMessage.messageId ?? message.id, content: answer }
        : message))
      if (submittedEditMessageId) setEditingMessageId(null)
      void refreshHistory().catch(() => undefined)
      void refreshActivity().catch(() => undefined)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'The assistant could not reply. Please try again.'
      if (isGeneratedOutputRequest && !submittedEditMessageId) {
        setPrompt(trimmedPrompt)
        setAttachment(submittedAttachment)
        setError(`${message} Your prompt and attachment are back in the composer so you can edit or retry them.`)
        setMessages((current) => current.filter((item) => item.id !== userMessage.id && (item.content || item.role !== 'assistant')))
      } else if (submittedEditMessageId && message === 'This message is not available to edit.') {
        setEditingMessageId(null)
        setPrompt(trimmedPrompt)
        setError('This prompt is no longer in saved history. It is back in the composer so you can edit and send it again.')
        setMessages((current) => current.filter((item) => item.id !== submittedEditMessageId && (item.content || item.role !== 'assistant')))
      } else {
        setError(message)
        if (submittedEditMessageId) setPrompt(trimmedPrompt)
        setMessages((current) => current.filter((item) => item.content || item.role !== 'assistant'))
      }
    } finally {
      setIsStreaming(false)
      textareaRef.current?.focus()
      onMembershipRefresh?.()
    }
  }

  async function respondToAgentAction(messageId: string, action: PendingChatAction, decision: 'approve' | 'cancel') {
    if (!conversationId || workingActionId) return

    const framed = window.self !== window.top
    const authorizationWindow = framed ? window.open('about:blank', '_blank') : null
    if (authorizationWindow) authorizationWindow.opener = null
    setWorkingActionId(action.id)
    setError('')

    try {
      const response = await fetch('/api/chat/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ conversationId, messageId, actionId: action.id, decision }),
      })
      const payload = await response.json().catch(() => null) as { messageId?: string; content?: string; authorizationUrl?: string; error?: string } | null
      if (payload?.authorizationUrl) {
        if (framed) {
          if (authorizationWindow) authorizationWindow.location.href = payload.authorizationUrl
          else setError('Allow pop-ups to connect Google in a new tab, then confirm this action again.')
        } else {
          window.location.href = payload.authorizationUrl
        }
        return
      }
      authorizationWindow?.close()
      if (!response.ok || !payload?.messageId || typeof payload.content !== 'string') {
        throw new Error(payload?.error || 'The action could not be completed. Please try again.')
      }
      setMessages((current) => current.map((message) => message.id === messageId
        ? { ...message, id: payload.messageId!, content: payload.content! }
        : message))
      void refreshHistory().catch(() => undefined)
      void refreshActivity().catch(() => undefined)
    } catch (caught) {
      authorizationWindow?.close()
      setError(caught instanceof Error ? caught.message : 'The action could not be completed. Please try again.')
    } finally {
      setWorkingActionId(null)
    }
  }

  async function loadConversation(id: string) {
    if (isStreaming) return
    setError('')
    try {
      const response = await fetch(`/api/chat/${id}`, { credentials: 'same-origin', cache: 'no-store' })
      const payload: ChatDetailResponse | { error?: string } = await response.json()
      if (!response.ok || !('messages' in payload)) throw new Error('error' in payload ? payload.error : 'Conversation could not be loaded.')
      setMessages(payload.messages.map((message) => ({ id: message.id, role: message.role, content: message.content, attachmentName: message.attachmentName ?? undefined })))
      setConversationId(id)
      setShareUrl('')
      setShareStatus('')
      setEditingMessageId(null)
      setPrompt('')
      setAttachment(null)
      ;[fileInputRef, photoInputRef, cameraInputRef].forEach((ref) => { if (ref.current) ref.current.value = '' })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Conversation could not be loaded.')
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
      event.preventDefault()
      void sendMessage()
    }
  }

  function stopCameraStream() {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop())
    cameraStreamRef.current = null
  }

  function closeDeviceCamera() {
    stopCameraStream()
    setIsCameraOpen(false)
  }

  function requireFileEntitlement() {
    if (isAdmin !== false || membership?.plan.allowFileUploads) return true
    setShowAttachmentOptions(false)
    setError(`${membership?.planCode ?? 'FREE'} membership does not include chat uploads. Open Membership to request PRO or PREMIUM access.`)
    return false
  }

  async function openDeviceCamera() {
    if (!requireFileEntitlement()) return
    setShowAttachmentOptions(false)
    setError('')
    const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
      || window.matchMedia('(pointer: coarse)').matches

    if (isMobileDevice || !navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click()
      return
    }

    try {
      cameraStreamRef.current = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      })
      setIsCameraOpen(true)
    } catch {
      cameraInputRef.current?.click()
    }
  }

  async function captureCameraPhoto() {
    const video = cameraVideoRef.current
    if (!video?.videoWidth || !video.videoHeight) {
      setError('The camera is not ready yet. Please try again in a moment.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setError('The photo could not be captured. Please try again.')
      return
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)

    const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
    if (!photo || photo.size === 0) {
      setError('The photo could not be captured. Please try again.')
      return
    }
    if (photo.size > maxImageBytes) {
      setError('This photo is larger than 4 MB. Try again with a lower-resolution camera.')
      return
    }

    try {
      const imageDataUrl = await readFileAsDataUrl(new File([photo], 'camera-photo.jpg', { type: 'image/jpeg' }))
      setAttachment({ name: 'camera-photo.jpg', imageDataUrl, kind: 'image' })
      setError('')
      closeDeviceCamera()
    } catch {
      setError('The captured photo could not be read. Please try again.')
    }
  }

  async function selectAttachment(file?: File) {
    if (!file) return
    if (!requireFileEntitlement()) return
    if (acceptedImageTypes.includes(file.type)) {
      if (file.size === 0 || file.size > maxImageBytes) {
        setError('Choose a non-empty JPG, PNG, or WEBP image smaller than 4 MB.')
        return
      }
      try {
        const imageDataUrl = await readFileAsDataUrl(file)
        setAttachment({ name: file.name, imageDataUrl, kind: 'image' })
        setError('')
      } catch {
        setError('This image could not be read. Choose another photo and try again.')
      }
      return
    }

    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!extension || !acceptedDocumentExtensions.includes(extension)) {
      setError('Choose a PDF, Word, PowerPoint, Excel, OpenDocument, EPUB, RTF, CSV, HTML, Markdown, or text file.')
      return
    }
    if (file.size === 0 || file.size > maxDocumentBytes) {
      setError('Choose a non-empty document smaller than 3 MB.')
      return
    }
    try {
      const fileDataUrl = await readFileAsDataUrl(file)
      setAttachment({ name: file.name, fileDataUrl, kind: 'file' })
      setError('')
    } catch {
      setError('This file could not be read. Choose another document and try again.')
    }
  }

  function getMicrophonePermissionError() {
    if (window.self !== window.top) {
      setMicrophonePreviewUrl(window.location.href)
      return 'Microphone access can be blocked in the embedded v0 preview even when v0.app is allowed. Open the preview on its own to request permission there.'
    }
    return 'Your browser blocked microphone access. If prompted, choose “Allow this time” or “Allow while visiting this site” (wording varies by browser). If you previously chose Block, open the site controls beside the address bar, set Microphone to Allow, then try again.'
  }

  async function toggleMicrophone() {
    if (isListening) {
      recognitionRef.current?.stop()
      setIsListening(false)
      return
    }
    const voiceWindow = window as SpeechWindow
    const Recognition = voiceWindow.SpeechRecognition ?? voiceWindow.webkitSpeechRecognition
    if (!Recognition) {
      setError('Voice input is not available in this browser. You can still type your message.')
      return
    }

    setError('')
    setMicrophonePreviewUrl(null)
    let microphoneStream: MediaStream | undefined
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      }
    } catch (caught) {
      const errorName = caught instanceof DOMException ? caught.name : ''
      setError(errorName === 'NotAllowedError' || errorName === 'SecurityError'
        ? getMicrophonePermissionError()
        : errorName === 'NotFoundError'
          ? 'No microphone was found. Connect a microphone and try again.'
          : 'Microphone access could not start. Check your device and browser permissions, then try again.')
      return
    } finally {
      microphoneStream?.getTracks().forEach((track) => track.stop())
    }

    const recognition = new Recognition()
    recognition.lang = navigator.language || 'en-US'
    recognition.interimResults = false
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript
      if (transcript) setPrompt((current) => [current.trim(), transcript].filter(Boolean).join(' '))
    }
    recognition.onerror = (event) => {
      setIsListening(false)
      const messages: Record<string, string> = {
        'service-not-allowed': 'Your browser or device is blocking speech recognition. Check its microphone and speech settings.',
        'audio-capture': 'No microphone was found. Connect a microphone and try again.',
        network: 'Speech recognition could not connect. Check your internet connection and try again.',
        'no-speech': 'No speech was detected. Try again and speak closer to your microphone.',
        aborted: 'Voice input was stopped.',
      }
      setError(event.error === 'not-allowed'
        ? getMicrophonePermissionError()
        : messages[event.error] || 'Voice input stopped unexpectedly. Check your microphone and browser permissions, then try again.')
    }
    recognition.onend = () => setIsListening(false)
    recognitionRef.current = recognition
    try {
      recognition.start()
      setIsListening(true)
    } catch {
      setIsListening(false)
      setError('Voice input could not start. Check your browser microphone permissions and try again.')
    }
  }

  function stopSpokenReply() {
    window.speechSynthesis.cancel()
    speakingReplyIdRef.current = null
    setSpeakingReplyId(null)
  }

  function readReplyAloud(reply: ChatMessage) {
    if (!('speechSynthesis' in window)) {
      setError('Spoken replies are not available in this browser.')
      return
    }
    if (speakingReplyIdRef.current === reply.id) {
      stopSpokenReply()
      return
    }

    setError('')
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(parsePendingActionsMarker(reply.content).content)
    if (!isAdmin && userGender) {
      const matchedVoice = findVoiceForGender(window.speechSynthesis.getVoices(), userGender)
      if (matchedVoice) utterance.voice = matchedVoice
    }
    speakingReplyIdRef.current = reply.id
    setSpeakingReplyId(reply.id)
    utterance.onend = () => {
      if (speakingReplyIdRef.current === reply.id) {
        speakingReplyIdRef.current = null
        setSpeakingReplyId(null)
      }
    }
    utterance.onerror = () => {
      if (speakingReplyIdRef.current === reply.id) {
        speakingReplyIdRef.current = null
        setSpeakingReplyId(null)
      }
    }
    window.speechSynthesis.speak(utterance)
  }

  function readLatestReply() {
    const latestReply = [...messages].reverse().find((message) => message.role === 'assistant' && message.content.trim())
    if (!latestReply) {
      setError('Spoken replies are not available in this browser.')
      return
    }
    readReplyAloud(latestReply)
  }

  function messageTextForSharing(message: ChatMessage) {
    if (message.role !== 'assistant') {
      return [message.content, message.attachmentName ? `[Attachment: ${message.attachmentName}]` : ''].filter(Boolean).join('\n\n')
    }

    const parsedMessage = parsePendingActionsMarker(message.content)
    const actionSummaries = parsedMessage.actions.map((action) => [action.title, action.summary].filter(Boolean).join('\n')).join('\n\n')
    return [parsedMessage.content, actionSummaries, message.attachmentName ? `[Attachment: ${message.attachmentName}]` : ''].filter(Boolean).join('\n\n')
  }

  async function copyMessage(message: ChatMessage) {
    try {
      await navigator.clipboard.writeText(messageTextForSharing(message))
      setCopiedId(message.id)
      window.setTimeout(() => setCopiedId(null), 1600)
    } catch {
      setError('Clipboard access is unavailable in this browser.')
    }
  }

  async function shareMessage(message: ChatMessage) {
    const text = messageTextForSharing(message)
    setError('')
    if (!navigator.share) {
      await copyMessage(message)
      return
    }

    try {
      await navigator.share({
        title: message.role === 'assistant' ? 'AI CHATBOT reply' : 'AI CHATBOT prompt',
        text,
      })
    } catch (caught) {
      if (caught instanceof Error && caught.name === 'AbortError') return
      await copyMessage(message)
    }
  }

  async function createChatShare() {
    if (!conversationId || !isSignedIn || isStreaming) return
    setIsShareActionPending(true)
    setShareStatus('')
    setError('')
    try {
      const response = await fetch(`/api/chat/${conversationId}/share`, {
        method: 'POST',
        credentials: 'same-origin',
      })
      const payload = await response.json().catch(() => null) as { token?: string; error?: string } | null
      if (!response.ok || !payload?.token) throw new Error(payload?.error || 'A share link could not be created.')
      setShareUrl(`${window.location.origin}/share/${payload.token}`)
      setShareStatus('Anyone with this link can view this read-only snapshot.')
      const dialog = shareDialogRef.current
      if (dialog && !dialog.open) dialog.showModal()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'A share link could not be created.'
      setShareStatus(message)
      setError(message)
    } finally {
      setIsShareActionPending(false)
    }
  }

  async function copyChatShare() {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setShareStatus('Link copied to clipboard.')
    } catch {
      setShareStatus('Clipboard access is unavailable in this browser.')
    }
  }

  async function revokeChatShare() {
    if (!conversationId || !shareUrl || isShareActionPending) return
    if (!window.confirm('Revoke this link? Anyone using it will lose access to the shared conversation.')) return
    setIsShareActionPending(true)
    setShareStatus('')
    try {
      const response = await fetch(`/api/chat/${conversationId}/share`, {
        method: 'DELETE',
        credentials: 'same-origin',
      })
      const payload = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(payload?.error || 'The share link could not be revoked.')
      setShareUrl('')
      setShareStatus('Link revoked. The old URL no longer opens this conversation.')
    } catch (caught) {
      setShareStatus(caught instanceof Error ? caught.message : 'The share link could not be revoked.')
    } finally {
      setIsShareActionPending(false)
    }
  }

  function editMessage(message: ChatMessage) {
    if (message.attachmentName && !window.confirm('Editing this prompt will remove its attachment. Continue?')) return
    setPrompt(message.content)
    setEditingMessageId(message.id)
    setAttachment(null)
    setError('')
    textareaRef.current?.focus()
    textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }

  function cancelMessageEdit() {
    setEditingMessageId(null)
    setPrompt('')
  }

  function startNewChat() {
    if (isStreaming) return false
    setConversationId(null)
    setMessages([])
    setShareUrl('')
    setShareStatus('')
    setEditingMessageId(null)
    setError('')
    setPrompt('')
    setAttachment(null)
    ;[fileInputRef, photoInputRef, cameraInputRef].forEach((ref) => { if (ref.current) ref.current.value = '' })
    return true
  }

  useEffect(() => {
    if (!dashboardRequest.token || dashboardRequest.token === handledDashboardRequestRef.current) return
    handledDashboardRequestRef.current = dashboardRequest.token

    if (dashboardRequest.action === 'new-chat') {
      startNewChat()
    } else if (dashboardRequest.action === 'images') {
      if (startNewChat()) {
        setPrompt('Create an image of ')
        window.requestAnimationFrame(() => {
          const input = textareaRef.current
          input?.focus()
          input?.setSelectionRange(input.value.length, input.value.length)
        })
      }
    } else if (dashboardRequest.conversationId) {
      void loadConversation(dashboardRequest.conversationId)
    }
  }, [dashboardRequest])

  const latestAssistantReply = [...messages].reverse().find((message) => message.role === 'assistant' && message.content.trim())

  return (
    <section className="chatbot-view" aria-label="AI chatbot">
      <div className="chatbot-header">
        <div className="chatbot-title-group">
          <span className="chatbot-mark"><img src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/Gradient%20Infinity%20Code%20Emblem-5Baq6sqQ4Ct92Yw38r4tn623gqZOug.png" alt="" /></span>
          <div><p>INFINITY CODERS AI</p><h1>AI CHATBOT</h1></div>
        </div>
        <div className="chatbot-header-actions">
          <button type="button" className="chatbot-header-action" onClick={() => setShowActivity((value) => !value)} disabled={!isSignedIn} aria-expanded={showActivity} aria-controls="chatbot-activity-panel">
            <ActivityIcon aria-hidden="true" /> Activity
          </button>
          <button type="button" className="chatbot-header-action" onClick={() => void createChatShare()} disabled={!isSignedIn || !conversationId || !messages.length || isStreaming || isShareActionPending} aria-label="Share full chat" title="Share full chat">
            {isShareActionPending ? <LoaderCircle className="chatbot-spin" aria-hidden="true" /> : <Share aria-hidden="true" />} Share
          </button>
          <button type="button" className="chatbot-new-chat" onClick={startNewChat} disabled={!messages.length || isStreaming}>
            <RotateCcw aria-hidden="true" /> New chat
          </button>
        </div>
      </div>

      {isSignedIn && showActivity && (
        <aside className="chatbot-activity-panel" id="chatbot-activity-panel" aria-label="Your agent activity">
          <div className="chatbot-activity-heading">
            <div><strong>Recent agent activity</strong><span>{activityData?.activities.length ?? 0} events</span></div>
            <div className="chatbot-activity-exports" role="group" aria-label="Download activity">
              <a href="/api/agent/activity?format=pdf" download aria-label="Download activity as PDF">
                <FileText aria-hidden="true" /> PDF
              </a>
              <a href="/api/agent/activity?format=word" download aria-label="Download activity as Word document">
                <FileText aria-hidden="true" /> Word
              </a>
              <a href="/api/agent/activity?format=json" download aria-label="Download full chat and activity data as JSON">
                <Download aria-hidden="true" /> JSON
              </a>
            </div>
          </div>
          {isLoadingActivity ? <p role="status">Loading activity…</p>
            : activityError ? <p role="alert">Agent activity could not be loaded.</p>
              : activityData?.activities.length ? (
                <ul className="chatbot-activity-list">
                  {activityData.activities.map((activity) => (
                    <li key={activity.id}>
                      <article>
                        <div className="chatbot-activity-row">
                          <strong>{formatActivityType(activity.eventType)}</strong>
                          <span className="chatbot-activity-status" data-status={activity.status}>{activity.status.replaceAll('_', ' ')}</span>
                        </div>
                        <p>{activity.summary}</p>
                        <time dateTime={activity.createdAt}>{new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(activity.createdAt))}</time>
                      </article>
                    </li>
                  ))}
                </ul>
              ) : <p>{activityData ? 'Agent actions will appear here as you work.' : 'Activity is not available yet.'}</p>}
          <p className="chatbot-activity-note">PDF and Word downloads include this activity ledger. JSON also includes your saved chats.</p>
        </aside>
      )}

      <>
        <div className={`chatbot-thread ${messages.length ? 'has-messages' : ''}`} ref={threadRef} aria-live="polite" aria-label="Conversation">
            {!messages.length ? (
              <div className="chatbot-welcome">
                <span className="chatbot-welcome-mark"><img src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/Gradient%20Infinity%20Code%20Emblem-5Baq6sqQ4Ct92Yw38r4tn623gqZOug.png" alt="" /></span>
                <h2>What can I help with?</h2>
                <div className="chatbot-starters">
                  {starters.map((starter) => (
                    <button key={starter} type="button" onClick={() => { setPrompt(starter); textareaRef.current?.focus() }} disabled={!isSignedIn}>{starter}</button>
                  ))}
                </div>
                {isSignedIn ? <AdministratorRoster /> : (
                  <div className="agent-auth-required chatbot-auth-required">
                    <span>Create your account first</span>
                    <p>Sign in or register to Chat with AI CHATBOT in your account. The administrator can then manage it from the central dashboard.</p>
                    <a href="/login">Sign in or create an account</a>
                  </div>
                )}
              </div>
            ) : (
              <div className="chatbot-transcript">
                {messages.map((message) => {
                  const actionMessage = message.role === 'assistant'
                    ? parsePendingActionsMarker(message.content)
                    : { content: message.content, messageId: null, actions: [] as PendingChatAction[] }
                  const actionMessageId = actionMessage.messageId ?? message.id

                  return (
                    <article className={`chatbot-message ${message.role}`} key={message.id}>
                      {message.role === 'assistant' && <span className="chatbot-message-avatar"><img src="https://hebbkx1anhila5yf.public.blob.vercel-storage.com/Gradient%20Infinity%20Code%20Emblem-i4mbYmZ4c7AYIE0AR2bZkARF0IVHBQ.png" alt="" /></span>}
                      <div className="chatbot-message-body">
                        {message.attachmentName && <div className="chatbot-message-attachment"><FileText aria-hidden="true" />{message.attachmentName}</div>}
                        {message.content ? message.role === 'assistant' ? <div className="chatbot-reply-markdown"><ChatbotMarkdown content={actionMessage.content} conversationId={conversationId} messageId={actionMessageId} /></div> : <p>{message.content}</p> : isStreaming && message.role === 'assistant' ? <span className="chatbot-typing" role="status">Thinking<span>.</span><span>.</span><span>.</span></span> : null}
                        {message.role === 'assistant' && actionMessage.actions.map((action) => {
                          const confirmLabel = action.type === 'send-email'
                            ? 'Confirm and send'
                            : action.type === 'create-calendar-event'
                              ? 'Create event'
                              : action.published ? 'Publish' : 'Unpublish'
                          const canConfirm = action.status === 'pending' && action.expiresAt > Date.now()

                          return (
                            <section className="chatbot-approval-card" key={action.id} role="group" aria-label={`${action.title} approval`}>
                              <div className="chatbot-approval-copy">
                                <span className="chatbot-approval-label">Approval required</span>
                                <strong>{action.title}</strong>
                                <p>{action.summary}</p>
                                {action.details && <pre className="chatbot-approval-details">{action.details}</pre>}
                                <span className="chatbot-approval-note">Nothing happens until you approve this exact action.</span>
                              </div>
                              {action.status === 'processing' ? (
                                <p className="chatbot-approval-status" role="status">Processing this action. Do not retry it.</p>
                              ) : canConfirm ? (
                                <div className="chatbot-approval-actions">
                                  <button type="button" className="chatbot-approval-cancel" onClick={() => void respondToAgentAction(actionMessageId, action, 'cancel')} disabled={workingActionId !== null}>
                                    {workingActionId === action.id ? 'Working…' : 'Cancel'}
                                  </button>
                                  <button type="button" className="chatbot-approval-confirm" onClick={() => void respondToAgentAction(actionMessageId, action, 'approve')} disabled={workingActionId !== null}>
                                    {workingActionId === action.id ? 'Working…' : confirmLabel}
                                  </button>
                                </div>
                              ) : (
                                <p className="chatbot-approval-status" role="status">This approval expired. Ask the assistant to prepare it again.</p>
                              )}
                            </section>
                          )
                        })}
                        {message.role === 'user' && (
                          <div className="chatbot-message-actions chatbot-user-message-actions">
                            <button type="button" className="chatbot-copy chatbot-user-action" onClick={() => void copyMessage(message)} aria-label={copiedId === message.id ? 'Prompt copied' : 'Copy your prompt'} title={copiedId === message.id ? 'Copied' : 'Copy'}>
                              {copiedId === message.id ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                            </button>
                            <button type="button" className="chatbot-copy chatbot-user-action" onClick={() => void shareMessage(message)} aria-label="Share your prompt" title="Share">
                              <Share aria-hidden="true" />
                            </button>
                            <button type="button" className="chatbot-copy chatbot-user-action" onClick={() => editMessage(message)} disabled={isStreaming} aria-label="Edit your prompt" title="Edit">
                              <Pencil aria-hidden="true" />
                            </button>
                          </div>
                        )}
                        {message.role === 'assistant' && (actionMessage.content.trim() || actionMessage.actions.length > 0) && (
                          <div className="chatbot-message-actions">
                            <button type="button" className="chatbot-copy" onClick={() => void copyMessage(message)} aria-label="Copy assistant reply">
                              {copiedId === message.id ? <Check aria-hidden="true" /> : <FileText aria-hidden="true" />}
                              {copiedId === message.id ? 'Copied' : 'Copy'}
                            </button>
                            <button type="button" className="chatbot-copy" onClick={() => void shareMessage(message)} aria-label="Share assistant reply" title="Share">
                              <Share aria-hidden="true" /> Share
                            </button>
                            <button type="button" className="chatbot-copy chatbot-read-reply" onClick={() => readReplyAloud(message)} aria-label={speakingReplyId === message.id ? 'Stop speaking' : 'Read this reply aloud'} aria-pressed={speakingReplyId === message.id}>
                              <Volume2 aria-hidden="true" /> {speakingReplyId === message.id ? 'Stop speaking' : 'Read aloud'}
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>

          <div className="chatbot-composer-area">
            <form className="chatbot-composer" onSubmit={(event) => void sendMessage(event)}>
              {editingMessageId && (
                <div className="chatbot-editing-notice" role="status">
                  <span>Editing your message</span>
                  <button type="button" onClick={cancelMessageEdit}>Cancel</button>
                </div>
              )}
              {attachment && (
                <div className="chatbot-attached-file"><span className="chatbot-attachment-icon">{attachment.kind === 'image' ? <ImageIcon aria-hidden="true" /> : <Files aria-hidden="true" />}</span><span>{attachment.name}</span><button type="button" onClick={() => { setAttachment(null); [fileInputRef, photoInputRef, cameraInputRef].forEach((ref) => { if (ref.current) ref.current.value = '' }) }} aria-label="Remove attachment"><X aria-hidden="true" /></button></div>
              )}
              <textarea
                ref={textareaRef}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={editingMessageId ? 'Edit your message' : 'Message AI CHATBOT'}
                aria-label={editingMessageId ? 'Edit your message' : 'Message AI CHATBOT'}
                rows={1}
                disabled={!isSignedIn || isStreaming}
                maxLength={5_000}
              />
              <div className="chatbot-composer-toolbar">
                <div className="chatbot-composer-tools">
                  <div className="chatbot-attachment-picker">
                    <button type="button" className="chatbot-tool-button chatbot-add-button" onClick={() => setShowAttachmentOptions((value) => !value)} disabled={!isSignedIn || isStreaming} aria-label="Add attachment" aria-expanded={showAttachmentOptions} aria-controls="chatbot-attachment-options"><Plus aria-hidden="true" /></button>
                    {showAttachmentOptions && <div className="chatbot-attachment-options" id="chatbot-attachment-options" role="group" aria-label="Choose an attachment type">
                      <button type="button" onClick={() => void openDeviceCamera()} disabled={!isSignedIn}><Camera aria-hidden="true" /><span>Camera</span></button>
                      <button type="button" onClick={() => { if (!requireFileEntitlement()) return; setShowAttachmentOptions(false); photoInputRef.current?.click() }} disabled={!isSignedIn}><ImageIcon aria-hidden="true" /><span>Photos</span></button>
                      <button type="button" onClick={() => { if (!requireFileEntitlement()) return; setShowAttachmentOptions(false); fileInputRef.current?.click() }} disabled={!isSignedIn}><Paperclip aria-hidden="true" /><span>Files</span></button>
                    </div>}
                  </div>
                  <button type="button" className={`chatbot-tool-button chatbot-think-button ${isThinking ? 'selected' : ''}`} onClick={() => {
                    if (isAdmin === false && !membership?.plan.allowAdvancedModels) {
                      setError(`${membership?.planCode ?? 'FREE'} membership does not include Think mode or advanced models. Open Membership to request PRO or PREMIUM access.`)
                      return
                    }
                    setError('')
                    setIsThinking((value) => !value)
                  }} aria-pressed={isThinking} disabled={!isSignedIn || isStreaming} title={isAdmin === false && !membership?.plan.allowAdvancedModels ? 'Advanced models are available on PRO and PREMIUM' : undefined}><span className="chatbot-think-glyph" aria-hidden="true">◉</span>{isThinking ? 'Think on' : 'Think'}</button>
                  <button type="button" className={`chatbot-tool-button chatbot-mic-button ${isListening ? 'selected' : ''}`} onClick={toggleMicrophone} aria-label={isListening ? 'Stop voice input' : 'Start voice input'} aria-pressed={isListening} disabled={!isSignedIn || isStreaming}><Mic aria-hidden="true" /></button>
                  {latestAssistantReply && <button type="button" className="chatbot-tool-button chatbot-voice-button" onClick={readLatestReply} aria-label={speakingReplyId === latestAssistantReply.id ? 'Stop speaking' : 'Read the latest reply aloud'} title={speakingReplyId === latestAssistantReply.id ? 'Stop speaking' : 'Read the latest reply aloud'} aria-pressed={speakingReplyId === latestAssistantReply.id}><Volume2 aria-hidden="true" /></button>}
                </div>
                <button type="submit" className="chatbot-send-button" disabled={!isSignedIn || isStreaming || (!prompt.trim() && !attachment)} aria-label={isStreaming ? 'Assistant is responding' : editingMessageId ? 'Update and resend message' : 'Send message'}>
                  {isStreaming ? <LoaderCircle className="chatbot-spin" aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
                </button>
              </div>
              <input ref={cameraInputRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-label="Take a photo" disabled={!isSignedIn} onChange={(event) => void selectAttachment(event.currentTarget.files?.[0])} />
              <input ref={photoInputRef} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a photo" disabled={!isSignedIn} onChange={(event) => void selectAttachment(event.currentTarget.files?.[0])} />
              <input ref={fileInputRef} className="sr-only" type="file" accept=".pdf,.docx,.pptx,.xlsx,.odt,.ods,.odp,.epub,.rtf,.txt,.md,.csv,.json,.html,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/markdown,text/csv,application/json,text/html" aria-label="Choose a document" disabled={!isSignedIn} onChange={(event) => void selectAttachment(event.currentTarget.files?.[0])} />
            </form>
            {error && !isCameraOpen && <p className="chatbot-error" role="alert">{error}{microphonePreviewUrl && <> <a href={microphonePreviewUrl} target="_blank" rel="noreferrer">Open preview in a new tab</a></>}</p>}
            {isSignedIn && isAdmin === false && membership && (!membership.plan.allowFileUploads || !membership.plan.allowAdvancedModels) && (
              <p className="chatbot-membership-note">Some AI tools require PRO or PREMIUM. <button type="button" onClick={onManageMembership}>View membership</button></p>
            )}
            <p className="chatbot-disclaimer">AI CHATBOT can make mistakes. Messages and attached files are saved to chat history and sent to the AI service. Email sends, calendar events, and portfolio changes require your confirmation. Generated images may use public links; generated documents require your account to download.</p>
          </div>
          <dialog
            ref={shareDialogRef}
            className="chatbot-share-dialog"
            aria-labelledby="chatbot-share-title"
            onClose={() => setShareStatus('')}
          >
            <div className="chatbot-share-panel">
              <div className="chatbot-camera-header">
                <div><p>AI CHATBOT</p><h2 id="chatbot-share-title">Share this chat</h2></div>
                <button type="button" onClick={() => shareDialogRef.current?.close()} aria-label="Close share dialog"><X aria-hidden="true" /></button>
              </div>
              <p className="chatbot-share-warning">Anyone with the link can read this conversation, including attachment names. Avoid sharing private or sensitive information.</p>
              {shareUrl ? (
                <div className="chatbot-share-link-row">
                  <input aria-label="Chat share link" readOnly value={shareUrl} onFocus={(event) => event.currentTarget.select()} />
                  <button type="button" onClick={() => void copyChatShare()} disabled={isShareActionPending}><Copy aria-hidden="true" /> Copy link</button>
                </div>
              ) : <p className="chatbot-share-revoked">{shareStatus || 'There is no active share link.'}</p>}
              {shareUrl && <p className="chatbot-share-status" role="status">{shareStatus}</p>}
              <div className="chatbot-share-actions">
                {shareUrl ? (
                  <button type="button" className="chatbot-share-revoke" onClick={() => void revokeChatShare()} disabled={isShareActionPending}>{isShareActionPending ? 'Working…' : 'Revoke link'}</button>
                ) : (
                  <button type="button" className="chatbot-share-create" onClick={() => void createChatShare()} disabled={isShareActionPending || isStreaming}>
                    {isShareActionPending ? <><LoaderCircle className="chatbot-spin" aria-hidden="true" /> Creating link…</> : 'Create new link'}
                  </button>
                )}
                <button type="button" className="chatbot-share-close" onClick={() => shareDialogRef.current?.close()}>Close</button>
              </div>
              <p className="chatbot-share-snapshot-note">The link opens a read-only snapshot. Sharing again refreshes it with the current messages; you can revoke access anytime.</p>
            </div>
          </dialog>
          <dialog
            ref={cameraDialogRef}
            className="chatbot-camera-dialog"
            aria-labelledby="chatbot-camera-title"
            onCancel={(event) => { event.preventDefault(); closeDeviceCamera() }}
          >
            <div className="chatbot-camera-panel">
              <div className="chatbot-camera-header">
                <div><p>AI CHATBOT</p><h2 id="chatbot-camera-title">Take a photo</h2></div>
                <button type="button" onClick={closeDeviceCamera} aria-label="Close camera"><X aria-hidden="true" /></button>
              </div>
              <div className="chatbot-camera-preview"><video ref={cameraVideoRef} autoPlay playsInline muted aria-label="Live camera preview" /></div>
              {error && <p className="chatbot-camera-error" role="alert">{error}</p>}
              <div className="chatbot-camera-actions">
                <button type="button" className="chatbot-camera-cancel" onClick={closeDeviceCamera}>Cancel</button>
                <button type="button" className="chatbot-camera-capture" onClick={() => void captureCameraPhoto()}>Capture photo</button>
              </div>
            </div>
          </dialog>
      </>
    </section>
  )
}
