'use client'

import { useState, useRef, useEffect } from 'react'
import { Send, Trash2, Loader2, Copy, Check, MessageCircle } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { SC as C } from '@/lib/sc-theme'
import { MarkdownLite } from '@/components/MarkdownLite'

type ActionChip = { label: string; kind: string }
type Message = { id: string; role: 'user' | 'alfred'; content: string; actions?: ActionChip[] }

function ActionChips({ actions }: { actions: ActionChip[] }) {
  if (!actions.length) return null
  return (
    <div className="flex flex-wrap gap-1.5" style={{ marginTop: 8 }}>
      {actions.map((a, i) => (
        <span
          key={i}
          className="inline-flex items-center gap-1.5 rounded-full text-[11px] px-2.5 py-1"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
        >
          <Check size={12} />
          {a.label}
        </span>
      ))}
    </div>
  )
}

const QUICK_PROMPTS = [
  'How should I price my advisory packages?',
  'Write a cold outreach message for a new lead',
  'How do I handle a client who is behind on their goals?',
  'Script for a YouTube video on Roth IRA mistakes',
  'What should my Monday broadcast be about this week?',
  'How do I pitch the $79/month plan to a hesitant lead?',
  'Give me a LinkedIn post idea for this week',
  'How can I get more client referrals?',
]

function MessageBubble({ msg, onCopy, copied, initial }: { msg: Message; onCopy: (id: string, text: string) => void; copied: boolean; initial: string }) {
  const isUser = msg.role === 'user'
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
    >
      {!isUser && (
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 text-xs font-bold"
          style={{ background: 'rgba(201,168,76,0.15)', border: `1px solid ${C.border}`, color: C.gold }}
        >
          {initial}
        </div>
      )}
      <div className="relative group max-w-[78%]">
        <div
          className="px-4 py-3 rounded-2xl text-sm leading-relaxed"
          style={isUser ? {
            background: C.goldFaint,
            border: `1px solid ${C.border}`,
            color: C.text,
            borderBottomRightRadius: '0.375rem',
          } : {
            background: C.surface,
            border: `1px solid ${C.border}`,
            color: C.text,
            borderBottomLeftRadius: '0.375rem',
          }}
        >
          {isUser ? (
            msg.content.split('\n').map((line, i, arr) => (
              <span key={i}>{line}{i < arr.length - 1 && <br />}</span>
            ))
          ) : (
            <MarkdownLite text={msg.content} accent={C.gold} />
          )}
          {!isUser && msg.actions && <ActionChips actions={msg.actions} />}
        </div>
        {!isUser && (
          <button
            onClick={() => onCopy(msg.id, msg.content)}
            className="absolute -bottom-5 right-0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold"
            style={{ background: 'rgba(13,17,23,0.85)', border: `1px solid ${C.border}`, color: copied ? C.gold : C.textDim }}
          >
            {copied ? <Check size={8} /> : <Copy size={8} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>
    </motion.div>
  )
}

export default function AdvisorPage() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamText, setStreamText] = useState('')
  const [streamActions, setStreamActions] = useState<ActionChip[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [aiName, setAiName] = useState('Alfred')
  const [businessName, setBusinessName] = useState('')
  const [userName, setUserName] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const aiInitial = aiName.charAt(0).toUpperCase() || 'A'

  useEffect(() => {
    fetch('/api/user/config').then(r => r.ok ? r.json() : null).then(d => {
      if (d?.aiName) setAiName(d.aiName)
      if (d?.businessName) setBusinessName(d.businessName)
      if (d?.name) setUserName(d.name)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamText])

  const copyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    }).catch(() => {})
  }

  const send = async (text?: string) => {
    const content = (text ?? input).trim()
    if (!content || streaming) return
    setInput('')

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content }
    const nextMessages = [...messages, userMsg]
    setMessages(nextMessages)
    setStreaming(true)
    setStreamText('')
    setStreamActions([])

    try {
      const res = await fetch('/api/sc/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.map(m => ({ role: m.role === 'alfred' ? 'assistant' : 'user', content: m.content })),
        }),
      })

      if (!res.ok || !res.body) throw new Error('Stream failed')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let accumulated = ''
      const actions: ActionChip[] = []
      let buf = ''

      const handleLine = (line: string) => {
        if (!line.trim()) return
        try {
          const evt = JSON.parse(line) as { t: string; v: unknown }
          if (evt.t === 'text' && typeof evt.v === 'string') {
            accumulated += evt.v
            setStreamText(accumulated)
          } else if (evt.t === 'action' && evt.v && typeof evt.v === 'object') {
            actions.push(evt.v as ActionChip)
            setStreamActions([...actions])
          }
        } catch {
          // skip malformed line
        }
      }

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop()!
        for (const line of lines) handleLine(line)
      }
      if (buf.trim()) handleLine(buf)

      const alfredMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'alfred',
        content: accumulated,
        actions: actions.length ? actions : undefined,
      }
      setMessages(prev => [...prev, alfredMsg])
    } catch {
      setMessages(prev => [...prev, { id: Date.now().toString(), role: 'alfred', content: 'Something went wrong. Check the API key and try again.' }])
    } finally {
      setStreaming(false)
      setStreamText('')
      setStreamActions([])
      inputRef.current?.focus()
    }
  }

  const clearChat = () => {
    if (messages.length === 0) return
    if (!confirm('Clear this conversation?')) return
    setMessages([])
  }

  return (
    <div className="flex flex-col h-[calc(100vh-2rem)] gap-4 p-6 sc-page">
      {/* Header */}
      <div className="flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <MessageCircle size={20} style={{ color: C.gold }} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: C.text }}>{aiName}</h1>
            <p className="text-xs mt-0.5" style={{ color: C.textDim }}>Your AI business advisor{businessName ? ` for ${businessName}` : ''}</p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            onClick={clearChat}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium hover:opacity-80 transition-all"
            style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
          >
            <Trash2 size={11} />
            Clear
          </button>
        )}
      </div>

      {/* Quick prompts — only when empty */}
      {messages.length === 0 && !streaming && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex-shrink-0">
          <div className="rounded-2xl p-5 mb-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0"
                style={{ background: 'rgba(201,168,76,0.12)', border: `1px solid ${C.border}`, color: C.gold }}>
                {aiInitial}
              </div>
              <p className="text-sm leading-relaxed" style={{ color: C.textDim }}>
                Good to see you{userName ? `, ${userName}` : ''}. I'm {aiName} — ask me anything about growing {businessName || 'your business'}, handling clients, or creating content.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {QUICK_PROMPTS.map(p => (
              <button
                key={p}
                onClick={() => send(p)}
                className="text-left text-xs p-3 rounded-xl hover:opacity-80 transition-all leading-relaxed"
                style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.textDim }}
              >
                {p}
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-5 py-2 pr-1">
        <AnimatePresence initial={false}>
          {messages.map(msg => (
            <MessageBubble
              key={msg.id}
              msg={msg}
              onCopy={copyMessage}
              copied={copiedId === msg.id}
              initial={aiInitial}
            />
          ))}
        </AnimatePresence>

        {/* Streaming bubble */}
        {streaming && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
            <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 text-xs font-bold"
              style={{ background: 'rgba(201,168,76,0.15)', border: `1px solid ${C.border}`, color: C.gold }}>
              {aiInitial}
            </div>
            <div className="px-4 py-3 rounded-2xl text-sm leading-relaxed max-w-[78%]"
              style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.text, borderBottomLeftRadius: '0.375rem' }}>
              {streamText || streamActions.length ? (
                <>
                  <MarkdownLite text={streamText} accent={C.gold} />
                  {streamText && (
                    <span className="inline-block w-0.5 h-3.5 ml-0.5 align-middle animate-pulse" style={{ background: C.gold }} />
                  )}
                  <ActionChips actions={streamActions} />
                </>
              ) : (
                <div className="flex gap-1.5 items-center h-5">
                  {[0, 1, 2].map(i => (
                    <motion.span key={i} className="w-1.5 h-1.5 rounded-full"
                      style={{ background: C.goldDim }}
                      animate={{ opacity: [0.3, 1, 0.3] }}
                      transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }} />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 flex gap-3 items-end p-4 rounded-2xl"
        style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <textarea
          ref={inputRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
          placeholder={`Ask ${aiName} anything about your business…`}
          disabled={streaming}
          rows={1}
          className="flex-1 bg-transparent outline-none text-sm resize-none"
          style={{ color: C.text, maxHeight: '120px', lineHeight: '1.5' }}
        />
        <button
          onClick={() => send()}
          disabled={!input.trim() || streaming}
          className="w-9 h-9 flex items-center justify-center rounded-xl flex-shrink-0 transition-all hover:opacity-80 disabled:opacity-40"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
        >
          {streaming ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
        </button>
      </div>
    </div>
  )
}
