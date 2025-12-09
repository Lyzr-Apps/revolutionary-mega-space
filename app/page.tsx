'use client'

import { useState, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Plus, Send, MessageCircle, Paperclip, X, File } from 'lucide-react'

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
  attachments?: Attachment[]
}

interface Attachment {
  id: string
  name: string
  type: string
  size: number
  asset_id?: string
}

interface Conversation {
  id: string
  title: string
  messages: Message[]
  created_at: Date
  session_id?: string
}

const AGENT_ID = '693807981f3e985c1e365357'
const SUGGESTED_PROMPTS = [
  'What can you help me with?',
  'Tell me something interesting',
  'How can I be more productive?',
  'Explain a complex topic simply'
]

function formatTimestamp(date: Date): string {
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMs / 3600000)
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`

  return date.toLocaleDateString()
}

function getTruncatedPreview(text: string, maxLength: number = 50): string {
  return text.length > maxLength ? text.substring(0, maxLength) + '...' : text
}

function generateSessionId(): string {
  return 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9)
}

export default function HomePage() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [currentConversation, setCurrentConversation] = useState<Conversation | null>(null)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [uploadingFiles, setUploadingFiles] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Load conversations from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem('conversations')
    if (saved) {
      const parsed = JSON.parse(saved)
      const hydrated = parsed.map((conv: any) => ({
        ...conv,
        created_at: new Date(conv.created_at),
        messages: conv.messages.map((msg: any) => ({
          ...msg,
          timestamp: new Date(msg.timestamp)
        }))
      }))
      setConversations(hydrated)
      if (hydrated.length > 0) {
        setCurrentConversation(hydrated[0])
      }
    }
  }, [])

  // Save conversations to localStorage
  useEffect(() => {
    if (conversations.length > 0) {
      localStorage.setItem('conversations', JSON.stringify(conversations))
    }
  }, [conversations])

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [currentConversation?.messages])

  // Auto-expand textarea
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = 'auto'
      const newHeight = Math.min(inputRef.current.scrollHeight, 100)
      inputRef.current.style.height = newHeight + 'px'
    }
  }, [input])

  const createNewConversation = () => {
    const newConversation: Conversation = {
      id: 'conv_' + Date.now(),
      title: 'New Conversation',
      messages: [],
      created_at: new Date(),
      session_id: generateSessionId()
    }
    setConversations([newConversation, ...conversations])
    setCurrentConversation(newConversation)
    setError(null)
  }

  const switchConversation = (conv: Conversation) => {
    setCurrentConversation(conv)
    setError(null)
  }

  const deleteConversation = (id: string) => {
    const updated = conversations.filter(c => c.id !== id)
    setConversations(updated)
    if (currentConversation?.id === id) {
      setCurrentConversation(updated[0] || null)
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    setSelectedFiles([...selectedFiles, ...files])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const removeFile = (index: number) => {
    setSelectedFiles(selectedFiles.filter((_, i) => i !== index))
  }

  const uploadFiles = async (files: File[]): Promise<string[]> => {
    try {
      setUploadingFiles(true)
      const assetIds: string[] = []

      for (const file of files) {
        const formData = new FormData()
        formData.append('files', file)

        const response = await fetch('/api/upload', {
          method: 'POST',
          body: formData
        })

        if (!response.ok) {
          throw new Error(`Failed to upload ${file.name}`)
        }

        const data = await response.json()
        if (data.asset_ids && data.asset_ids.length > 0) {
          assetIds.push(...data.asset_ids)
        }
      }

      return assetIds
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed')
      return []
    } finally {
      setUploadingFiles(false)
    }
  }

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i]
  }

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if ((!input.trim() && selectedFiles.length === 0) || loading || !currentConversation) return

    // Create new conversation if this is the first message
    let conv = currentConversation
    if (conv.messages.length === 0) {
      conv = {
        ...conv,
        title: getTruncatedPreview(input || selectedFiles[0]?.name || 'New Chat', 30)
      }
    }

    // Upload files if any are selected
    let uploadedAssets: string[] = []
    let attachmentsList: Attachment[] = []

    if (selectedFiles.length > 0) {
      uploadedAssets = await uploadFiles(selectedFiles)
      attachmentsList = selectedFiles.map((file, idx) => ({
        id: 'att_' + Date.now() + '_' + idx,
        name: file.name,
        type: file.type,
        size: file.size,
        asset_id: uploadedAssets[idx]
      }))
      setSelectedFiles([])
    }

    // Add user message
    const userMessage: Message = {
      id: 'msg_' + Date.now(),
      role: 'user',
      content: input,
      timestamp: new Date(),
      attachments: attachmentsList.length > 0 ? attachmentsList : undefined
    }

    const updatedConv = {
      ...conv,
      messages: [...conv.messages, userMessage]
    }

    setCurrentConversation(updatedConv)
    setInput('')
    setLoading(true)
    setError(null)

    try {
      // Prepare conversation history for context
      const conversationHistory = updatedConv.messages.map(msg => ({
        role: msg.role,
        content: msg.content
      }))

      // Prepare the API request with file assets if available
      const requestBody: any = {
        message: input,
        agent_id: AGENT_ID,
        session_id: conv.session_id,
        conversation_history: conversationHistory
      }

      // Add uploaded assets if any files were uploaded
      if (uploadedAssets.length > 0) {
        requestBody.assets = uploadedAssets
      }

      // Call the Chat Assistant Agent via /api/agent
      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      })

      if (!response.ok) {
        throw new Error('Failed to get response from assistant')
      }

      const data = await response.json()

      if (!data.success) {
        throw new Error('Agent request failed')
      }

      // Extract the response text with fallbacks
      const responseText = data.response?.result
        ?? data.response?.response
        ?? (typeof data.response === 'string' ? data.response : null)
        ?? data.raw_response
        ?? 'I apologize, but I could not generate a response.'

      // Add assistant message
      const assistantMessage: Message = {
        id: 'msg_' + Date.now() + '_response',
        role: 'assistant',
        content: responseText,
        timestamp: new Date()
      }

      const finalConv = {
        ...updatedConv,
        messages: [...updatedConv.messages, assistantMessage]
      }

      setCurrentConversation(finalConv)
      setConversations(prevConvs =>
        prevConvs.map(c => c.id === finalConv.id ? finalConv : c)
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred')
      // Remove the user message if there was an error
      setCurrentConversation({
        ...updatedConv,
        messages: updatedConv.messages.slice(0, -1)
      })
    } finally {
      setLoading(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage(e as any)
    }
  }

  if (!currentConversation) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <MessageCircle className="w-16 h-16 text-slate-400 mx-auto mb-4" />
          <h1 className="text-3xl font-bold text-slate-900 mb-2">Knowledge Assistant</h1>
          <p className="text-slate-600 mb-8">Start a conversation to get helpful responses</p>
          <Button onClick={createNewConversation} size="lg" className="bg-slate-900 hover:bg-slate-800">
            <Plus className="w-5 h-5 mr-2" />
            Start New Chat
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-screen bg-slate-50">
      {/* Sidebar */}
      <div className="w-60 bg-white border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200">
          <div className="flex items-center gap-2 mb-4">
            <MessageCircle className="w-6 h-6 text-slate-900" />
            <h1 className="font-bold text-slate-900">Knowledge Assistant</h1>
          </div>
          <Button
            onClick={createNewConversation}
            variant="outline"
            size="sm"
            className="w-full border-slate-300 hover:bg-slate-50"
          >
            <Plus className="w-4 h-4 mr-2" />
            New Chat
          </Button>
        </div>

        {/* Conversation History */}
        <ScrollArea className="flex-1">
          <div className="p-2 space-y-2">
            {conversations.map(conv => (
              <div
                key={conv.id}
                className={`p-3 rounded-lg cursor-pointer transition-colors ${
                  currentConversation.id === conv.id
                    ? 'bg-slate-100'
                    : 'hover:bg-slate-50'
                }`}
                onClick={() => switchConversation(conv)}
              >
                <p className="text-sm font-medium text-slate-900 truncate">
                  {conv.title}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {formatTimestamp(conv.created_at)}
                </p>
                {conv.messages.length > 0 && (
                  <p className="text-xs text-slate-600 mt-2 line-clamp-2">
                    {getTruncatedPreview(conv.messages[0].content, 40)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        {/* Header */}
        <div className="bg-white border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {currentConversation.title}
          </h2>
          <p className="text-sm text-slate-500">
            {currentConversation.messages.length} messages
          </p>
        </div>

        {/* Messages Container */}
        <ScrollArea className="flex-1 px-6 py-4">
          {currentConversation.messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center">
              <MessageCircle className="w-12 h-12 text-slate-300 mb-4" />
              <h3 className="text-lg font-semibold text-slate-900 mb-2">Start a Conversation</h3>
              <p className="text-slate-600 mb-6 max-w-xs">
                Ask me anything and I'll provide helpful, contextual responses
              </p>
              <div className="grid grid-cols-2 gap-2 w-full max-w-sm">
                {SUGGESTED_PROMPTS.map((prompt, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setInput(prompt)
                    }}
                    className="p-3 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm text-slate-700 font-medium transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {currentConversation.messages.map(msg => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-2xl rounded-lg px-4 py-3 ${
                      msg.role === 'user'
                        ? 'bg-slate-900 text-white rounded-br-none'
                        : 'bg-slate-100 text-slate-900 rounded-bl-none'
                    }`}
                  >
                    {msg.content && (
                      <p className="text-sm whitespace-pre-wrap break-words">{msg.content}</p>
                    )}

                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className={`mt-3 space-y-2 ${msg.content ? 'pt-2 border-t' : ''} ${
                        msg.role === 'user' ? 'border-slate-700' : 'border-slate-300'
                      }`}>
                        {msg.attachments.map(att => (
                          <div
                            key={att.id}
                            className={`flex items-center gap-2 p-2 rounded ${
                              msg.role === 'user'
                                ? 'bg-slate-800'
                                : 'bg-slate-200'
                            }`}
                          >
                            <File className={`w-4 h-4 flex-shrink-0 ${
                              msg.role === 'user' ? 'text-slate-300' : 'text-slate-600'
                            }`} />
                            <div className="min-w-0 flex-1">
                              <p className={`text-xs font-medium truncate ${
                                msg.role === 'user' ? 'text-slate-200' : 'text-slate-800'
                              }`}>
                                {att.name}
                              </p>
                              <p className={`text-xs ${
                                msg.role === 'user' ? 'text-slate-400' : 'text-slate-600'
                              }`}>
                                {formatFileSize(att.size)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className={`text-xs mt-2 ${
                      msg.role === 'user' ? 'text-slate-400' : 'text-slate-500'
                    }`}>
                      {formatTimestamp(msg.timestamp)}
                    </p>
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex justify-start">
                  <div className="bg-slate-100 text-slate-900 rounded-lg rounded-bl-none px-4 py-3">
                    <div className="flex gap-2 items-center">
                      <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"></div>
                      <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                      <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                    </div>
                  </div>
                </div>
              )}
              {error && (
                <div className="flex justify-center">
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm max-w-md text-center">
                    <p className="font-medium mb-1">Error</p>
                    <p>{error}</p>
                    <button
                      onClick={() => setError(null)}
                      className="mt-2 text-xs underline hover:no-underline"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </ScrollArea>

        {/* Input Section */}
        <div className="bg-white border-t border-slate-200 p-4">
          <form onSubmit={handleSendMessage} className="max-w-4xl mx-auto">
            {/* File attachments preview */}
            {selectedFiles.length > 0 && (
              <div className="mb-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                <p className="text-xs font-medium text-slate-700 mb-2">Attached files:</p>
                <div className="space-y-2">
                  {selectedFiles.map((file, idx) => (
                    <div key={idx} className="flex items-center justify-between bg-white p-2 rounded border border-slate-200">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <File className="w-4 h-4 text-slate-500 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm text-slate-900 truncate">{file.name}</p>
                          <p className="text-xs text-slate-500">{formatFileSize(file.size)}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        disabled={uploadingFiles}
                        className="ml-2 text-slate-500 hover:text-slate-700 disabled:opacity-50"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Upload progress indicator */}
            {uploadingFiles && (
              <div className="mb-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                <p className="text-sm text-blue-900">Uploading files...</p>
              </div>
            )}

            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Type your message... (Shift+Enter for newline)"
                  disabled={loading || uploadingFiles}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent resize-none disabled:bg-slate-100 disabled:text-slate-500 text-slate-900"
                  rows={1}
                />
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loading || uploadingFiles}
                  className="border-slate-300 hover:bg-slate-50"
                >
                  <Paperclip className="w-5 h-5" />
                </Button>
                <Button
                  type="submit"
                  disabled={loading || uploadingFiles || (!input.trim() && selectedFiles.length === 0)}
                  className="bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 h-auto px-4 py-3"
                >
                  <Send className="w-5 h-5" />
                </Button>
              </div>
            </div>
          </form>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileSelect}
            className="hidden"
            accept=".pdf,.txt,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.gif,.webp,.svg"
          />
        </div>
      </div>
    </div>
  )
}
