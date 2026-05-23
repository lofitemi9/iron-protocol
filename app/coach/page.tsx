'use client'

import { useEffect, useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, Trash2, Loader2, Copy, Check } from 'lucide-react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import { MarkdownLite } from '@/components/MarkdownLite'
import type { CoachMessage } from '@/lib/types'

const QUICK_PROMPTS = [
  "How should I structure my day today?",
  "I'm struggling to stay consistent. What's your advice?",
  "Help me plan my meals for this week.",
  "I slipped up and I'm feeling down. What do I do?",
  "Give me a mental framework for dealing with urges.",
  "How do I build financial discipline?",
  "What should I focus on improving most right now?",
  "I haven't trained in a week. How do I restart?",
]

export default function CoachPage() {
  const [messages, setMessages] = useState<CoachMessage[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [streamingText, setStreamingText] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [classModeBanner, setClassModeBanner] = useState(false)
  const [aiName, setAiName] = useState('Anima')
  const [userName, setUserName] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const copyMessage = (id: string, content: string) => {
    navigator.clipboard.writeText(content).then(() => {
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    }).catch(() => {})
  }

  useEffect(() => {
    fetch('/api/coach').then(r => r.json()).then(d => setMessages(Array.isArray(d) ? d : []))
    fetch('/api/user/config').then(r => r.ok ? r.json() : null).then(d => { if (d?.aiName) setAiName(d.aiName) }).catch(() => {})
    fetch('/api/user').then(r => r.ok ? r.json() : null).then(d => { if (d?.name) setUserName(d.name) }).catch(() => {})
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streamingText])

  const sendMessage = async (text?: string) => {
    const content = (text || input).trim()
    if (!content || streaming) return
    setInput('')

    const userMsg: CoachMessage = { id: Date.now().toString(), userId: '', role: 'user', content, createdAt: new Date().toISOString() }
    setMessages(p => [...p, userMsg])
    setStreaming(true)
    setStreamingText('')

    try {
      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: content, localDate: new Date().toLocaleDateString('en-CA') }),
      })
      if (!res.ok) throw new Error('Request failed')

      const contentType = res.headers.get('Content-Type') || ''
      if (contentType.includes('application/json')) {
        const data = await res.json() as { response?: string; startClassMode?: boolean; error?: string }
        if (data.error) throw new Error(data.error)
        const reply = data.response || ''
        if (data.startClassMode) {
          window.dispatchEvent(new CustomEvent('anima:start-class'))
          setClassModeBanner(true)
        }
        const coachMsg: CoachMessage = { id: (Date.now() + 1).toString(), userId: '', role: 'coach', content: reply, createdAt: new Date().toISOString() }
        setMessages(p => [...p, coachMsg])
      } else {
        if (!res.body) throw new Error('No stream')
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let accumulated = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          const chunk = decoder.decode(value, { stream: true })
          accumulated += chunk
          setStreamingText(accumulated)
        }

        const coachMsg: CoachMessage = { id: (Date.now() + 1).toString(), userId: '', role: 'coach', content: accumulated, createdAt: new Date().toISOString() }
        setMessages(p => [...p, coachMsg])
      }
    } catch (e) {
      console.error(e)
      setMessages(p => [...p, { id: Date.now().toString(), userId: '', role: 'coach', content: 'I seem to be unavailable right now. Check your ANTHROPIC_API_KEY environment variable.', createdAt: new Date().toISOString() }])
    } finally {
      setStreaming(false)
      setStreamingText('')
      inputRef.current?.focus()
    }
  }

  const clearChat = async () => {
    if (!confirm('Clear conversation history?')) return
    await fetch('/api/coach', { method: 'DELETE' })
    setMessages([])
  }

  return (
    <div className="flex flex-col h-[calc(100vh-2rem)] gap-4">
      {classModeBanner && (
        <div
          className="flex-shrink-0 px-4 py-2.5 rounded-xl text-sm font-display"
          style={{ background: 'rgba(60,120,220,0.15)', border: '1px solid rgba(80,140,220,0.35)', color: 'rgba(160,200,255,0.95)' }}
        >
          Class recording active — blue CLASS pill on mic; tap to stop
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between flex-shrink-0">
        <div>
          <h1 className="page-title text-3xl">{aiName}</h1>
          <p className="text-espresso-muted text-sm mt-1">Your personal AI advisor. Ask anything.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={clearChat}><Trash2 size={13} /> Clear</Button>
      </div>

      {/* Quick Prompts — only if no messages */}
      {messages.length === 0 && !streaming && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex-shrink-0">
          <Card variant="espresso" className="mb-2">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-full gradient-terracotta flex items-center justify-center flex-shrink-0">
                <span className="text-white font-display font-bold">A</span>
              </div>
              <div>
                <p className="text-espresso-light leading-relaxed text-sm font-display italic">
                  {`"Good evening${userName ? `, ${userName}` : ''}. I've reviewed your data for today. Speak your mind — or select a matter below."`}
                </p>
                <p className="text-espresso-muted text-xs mt-2">— {aiName}</p>
              </div>
            </div>
          </Card>
          <div className="grid grid-cols-2 gap-2">
            {QUICK_PROMPTS.map(p => (
              <button key={p} onClick={() => sendMessage(p)}
                className="text-left text-xs p-3 card-warm hover:border-terracotta/40 hover:text-espresso-light transition-all text-espresso-muted leading-relaxed rounded-xl">
                {p}
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 py-2">
        <AnimatePresence initial={false}>
          {messages.map(msg => (
            <motion.div key={msg.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
              {msg.role === 'coach' && (
                <div className="w-8 h-8 rounded-full gradient-terracotta flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-white text-xs font-bold font-display">A</span>
                </div>
              )}
              <div className="relative group/msg">
                <div className={msg.role === 'user' ? 'coach-bubble-user' : 'coach-bubble-marco'}>
                  {msg.role === 'user' ? (
                    msg.content.split('\n').map((line, i) => (
                      <span key={i}>{line}{i < msg.content.split('\n').length - 1 && <br />}</span>
                    ))
                  ) : (
                    <MarkdownLite text={msg.content} />
                  )}
                </div>
                {msg.role === 'coach' && (
                  <button
                    onClick={() => copyMessage(msg.id, msg.content)}
                    className="absolute -bottom-5 right-0 opacity-0 group-hover/msg:opacity-100 transition-opacity flex items-center gap-1 px-1.5 py-0.5 rounded"
                    style={{ background: 'rgba(8,12,28,0.7)', border: '1px solid rgba(200,160,72,0.12)', color: copiedId === msg.id ? '#6A9A6A' : 'rgba(200,160,72,0.4)' }}
                    title="Copy response"
                  >
                    {copiedId === msg.id ? <Check size={9} /> : <Copy size={9} />}
                    <span className="text-[9px] font-semibold">{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {/* Streaming bubble */}
        {streaming && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
            <div className="w-8 h-8 rounded-full gradient-terracotta flex items-center justify-center flex-shrink-0 mt-0.5">
              <span className="text-white text-xs font-bold font-display">A</span>
            </div>
            <div className="coach-bubble-marco">
              {streamingText ? (
                <span>{streamingText}<span className="inline-block w-0.5 h-3.5 bg-terracotta ml-0.5 animate-pulse-soft align-middle" /></span>
              ) : (
                <div className="flex gap-1.5 items-center h-5">
                  {[0, 1, 2].map(i => (
                    <motion.span key={i} className="w-1.5 h-1.5 rounded-full bg-espresso-muted"
                      animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }} />
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 flex gap-3 items-center p-4 card-warm">
        <input
          ref={inputRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
          placeholder={`Speak with ${aiName}...`}
          disabled={streaming}
          className="flex-1 bg-transparent border-0 outline-none text-sm text-espresso-light placeholder:text-espresso-muted disabled:opacity-50"
        />
        <Button onClick={() => sendMessage()} disabled={!input.trim() || streaming} size="sm"
          className="flex-shrink-0 w-9 h-9 p-0 rounded-xl">
          {streaming ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
        </Button>
      </div>
    </div>
  )
}
