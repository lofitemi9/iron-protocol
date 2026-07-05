'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import RenderBlock from './RenderBlock'
import type { RenderBlock as RenderBlockT } from '@/lib/capabilities/render-blocks'

type Turn = { role: 'user' | 'assistant'; text: string; blocks?: RenderBlockT[] }
type Capability = { toolName: string; label: string; category: string; example: string; icon: string }

export default function CommandSurface() {
  const router = useRouter()
  const [input, setInput] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [busy, setBusy] = useState(false)
  const [hints, setHints] = useState<Capability[]>([])
  const scrollerRef = useRef<HTMLDivElement>(null)

  // Load a few ambient example prompts for THIS user.
  useEffect(() => {
    const ac = new AbortController()
    fetch('/api/capabilities', { signal: ac.signal })
      .then(r => (r.ok ? r.json() : { capabilities: [] }))
      .then((d: { capabilities?: Capability[] }) => setHints((d.capabilities ?? []).slice(0, 4)))
      .catch(() => {})
    return () => ac.abort()
  }, [])

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: scrollerRef.current.scrollHeight, behavior: 'smooth' })
  }, [turns])

  async function send(message: string) {
    const text = message.trim()
    if (!text || busy) return
    setInput('')
    setTurns(t => [...t, { role: 'user', text }])
    setBusy(true)
    try {
      const now = new Date()
      const res = await fetch('/api/alfred', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          localDate: now.toLocaleDateString('en-CA'),
          localHour: now.getHours(),
        }),
      })
      if (!res.ok) {
        setTurns(t => [...t, { role: 'assistant', text: 'Something went wrong. Try again.' }])
        return
      }
      const data = await res.json() as {
        response?: string
        renderBlocks?: RenderBlockT[]
        uiCommands?: { type: string; path?: string; url?: string }[]
      }
      setTurns(t => [...t, { role: 'assistant', text: data.response ?? '', blocks: data.renderBlocks ?? [] }])
      // Handle the two navigation UiCommands; ignore the rest in Phase A.
      for (const c of data.uiCommands ?? []) {
        if (c.type === 'navigate' && c.path) router.push(c.path)
        if (c.type === 'open_url' && c.url) window.open(c.url, '_blank', 'noopener')
      }
    } catch {
      setTurns(t => [...t, { role: 'assistant', text: 'Network error. Try again.' }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col">
      <div ref={scrollerRef} className="flex-1 space-y-4 overflow-y-auto py-4">
        {turns.length === 0 && (
          <div className="pt-10 text-center">
            <h1 className="text-xl font-semibold text-white/90">What do you want to get done?</h1>
            <p className="mt-1 text-sm text-white/50">Ask for anything — I’ll do it and show you the result.</p>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={t.role === 'user' ? 'text-right' : ''}>
            {t.text && (
              <div className={`inline-block max-w-full whitespace-pre-wrap rounded-2xl px-4 py-2 text-sm ${
                t.role === 'user' ? 'bg-white/10 text-white/90' : 'text-white/85'}`}>
                {t.text}
              </div>
            )}
            {t.blocks?.map((b, bi) => <RenderBlock key={bi} block={b} />)}
          </div>
        ))}
        {busy && <div className="text-sm text-white/40">Working…</div>}
      </div>

      {hints.length > 0 && turns.length === 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {hints.map(h => (
            <button key={h.toolName} onClick={() => send(h.example)}
              className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-white/70 hover:border-white/25">
              {h.example}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={e => { e.preventDefault(); send(input) }} className="mb-4 flex gap-2">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ask for anything…"
          className="flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white/90 outline-none focus:border-white/30"
        />
        <button type="submit" disabled={busy || !input.trim()}
          className="rounded-xl bg-white/90 px-4 py-3 text-sm font-medium text-black disabled:opacity-40">
          Send
        </button>
      </form>
    </div>
  )
}
