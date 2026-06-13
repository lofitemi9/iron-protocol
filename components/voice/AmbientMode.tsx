'use client'

/**
 * Command Mode — the fullscreen ambient HUD ("light it up").
 * A cinematic overlay available from any page: the orb center-stage, live
 * data tiles on the flanks, the assistant's last line as a floating caption.
 * Tiles are template-aware (fetched per the user's modules) and voice-
 * arranged via `ambient:show-tile` / `ambient:hide-tile` window events
 * dispatched from VoiceLogger's uiCommand handler.
 */

import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, TrendingUp, Bell, CheckSquare, HeartPulse, Repeat, Wallet, Activity, Mail, Newspaper, Search, Zap } from 'lucide-react'
import JarvisOrb, { type OrbStatus, type OrbMode } from './JarvisOrb'
import type { AmbientTileId } from '@/lib/anima/ui-commands'

export type LiveEvent = { type: 'email' | 'news' | 'research' | 'task'; content: string; actions: string[] } | null

// Typewriter hook — reveals text char-by-char at `msPerChar` speed.
function useTypewriter(text: string, msPerChar = 18) {
  const [displayed, setDisplayed] = useState('')
  useEffect(() => {
    setDisplayed('')
    if (!text) return
    let i = 0
    const t = setInterval(() => {
      i++
      setDisplayed(text.slice(0, i))
      if (i >= text.length) clearInterval(t)
    }, msPerChar)
    return () => clearInterval(t)
  }, [text, msPerChar])
  return displayed
}

// Parse a response string that may contain an email draft into header + body.
function parseEmailDraft(content: string): { to: string; subject: string; body: string } | null {
  const toMatch = content.match(/^To:\s*(.+)$/im)
  const subjectMatch = content.match(/^Subject:\s*(.+)$/im)
  if (!toMatch && !subjectMatch) return null
  const headerEnd = content.search(/\n\n|^(Hi|Hello|Dear)\b/im)
  const body = headerEnd > 0 ? content.slice(headerEnd).trim() : content
  return {
    to: toMatch?.[1]?.trim() ?? '',
    subject: subjectMatch?.[1]?.trim() ?? '',
    body,
  }
}

// Extract numbered or bulleted list items from a response string.
function parseListItems(content: string, max = 4): string[] {
  const lines = content.split('\n')
  const items: string[] = []
  for (const line of lines) {
    const m = line.match(/^[\s]*(?:\d+[.)]\s+|[-•*]\s+)(.+)/)
    if (m) items.push(m[1].trim())
    if (items.length >= max) break
  }
  return items
}

// Live panel for email drafts — shows a mock compose card with typewriter body.
function EmailPanel({ content }: { content: string }) {
  const draft = parseEmailDraft(content)
  const bodyText = draft ? draft.body : content
  const displayed = useTypewriter(bodyText.slice(0, 600))
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.97 }}
      transition={{ type: 'spring', damping: 24, stiffness: 240 }}
      className="w-full max-w-md mx-auto rounded-2xl overflow-hidden text-left"
      style={{
        background: 'rgba(8,14,30,0.72)',
        border: '1px solid rgba(120,160,230,0.18)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        boxShadow: '0 0 60px rgba(60,100,200,0.12) inset, 0 8px 40px rgba(0,0,0,0.4)',
      }}
    >
      {/* Email chrome bar */}
      <div className="flex items-center gap-2 px-4 py-2.5" style={{ borderBottom: '1px solid rgba(120,160,230,0.10)', background: 'rgba(30,50,100,0.25)' }}>
        <Mail size={11} style={{ color: GOLD + 'CC' }} />
        <span className="text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: GOLD + 'A0' }}>Composing</span>
        <span className="ml-auto flex gap-1">
          {[0, 1, 2].map(i => <span key={i} className="w-2 h-2 rounded-full" style={{ background: ['#E06C6C','#C9A84C','#5ABF8A'][i] + '90' }} />)}
        </span>
      </div>
      {draft && (
        <div className="px-4 pt-2.5 pb-1 space-y-0.5" style={{ borderBottom: '1px solid rgba(120,160,230,0.07)' }}>
          {draft.to && <p className="text-[10px]" style={{ color: INK }}><span style={{ color: DIM }}>To: </span>{draft.to}</p>}
          {draft.subject && <p className="text-[10px] font-medium" style={{ color: INK }}><span style={{ color: DIM }}>Subject: </span>{draft.subject}</p>}
        </div>
      )}
      <div className="px-4 py-3 font-mono text-[11px] leading-relaxed min-h-[80px]" style={{ color: '#B8CFF0' }}>
        {displayed}<span className="animate-pulse opacity-70">|</span>
      </div>
    </motion.div>
  )
}

// Live panel for news — shows animated headline cards appearing one by one.
function NewsPanel({ content }: { content: string }) {
  const items = parseListItems(content, 4)
  const displayItems = items.length > 0 ? items : [content.slice(0, 120)]
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="w-full max-w-md mx-auto space-y-2 text-left"
    >
      <div className="flex items-center gap-1.5 mb-1">
        <Newspaper size={10} style={{ color: GOLD + 'CC' }} />
        <span className="text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: GOLD + 'A0' }}>Live Headlines</span>
      </div>
      {displayItems.map((item, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.18, type: 'spring', damping: 22, stiffness: 200 }}
          className="rounded-xl px-3.5 py-2.5"
          style={{
            background: 'rgba(8,14,30,0.55)',
            border: '1px solid rgba(120,160,230,0.12)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          }}
        >
          <p className="text-[11px] leading-snug" style={{ color: '#C8D8F0' }}>{item}</p>
        </motion.div>
      ))}
    </motion.div>
  )
}

// Live panel for research / web results — shows pulsing search bar + result rows.
function ResearchPanel({ content, actions }: { content: string; actions: string[] }) {
  const items = parseListItems(content, 3)
  const summary = content.replace(/^\d+[.)]\s+.+$/gm, '').trim().slice(0, 150)
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      className="w-full max-w-md mx-auto text-left space-y-2"
    >
      <div className="flex items-center gap-2 rounded-full px-3.5 py-2" style={{ background: 'rgba(8,14,30,0.55)', border: '1px solid rgba(120,160,230,0.16)' }}>
        <Search size={11} style={{ color: GOLD }} />
        <span className="text-[10px]" style={{ color: INK }}>{actions[0] ?? 'Searching…'}</span>
        <span className="ml-auto flex gap-0.5">{[0,1,2].map(i => <span key={i} className="w-1 h-1 rounded-full animate-bounce" style={{ background: GOLD, animationDelay: `${i*0.15}s` }} />)}</span>
      </div>
      {items.map((item, i) => (
        <motion.div key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.15 }}
          className="flex items-start gap-2 rounded-xl px-3 py-2" style={{ background: 'rgba(8,14,30,0.45)', border: '1px solid rgba(120,160,230,0.09)' }}>
          <span className="text-[9px] mt-0.5 font-bold" style={{ color: GOLD + '80' }}>{i + 1}</span>
          <p className="text-[11px] leading-snug flex-1" style={{ color: '#B8CFF0' }}>{item}</p>
        </motion.div>
      ))}
      {items.length === 0 && summary && (
        <p className="text-[11px] leading-relaxed" style={{ color: INK }}>{summary}</p>
      )}
    </motion.div>
  )
}

// Live panel for task/action completions — shows animated action badges.
function TaskPanel({ actions }: { actions: string[] }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="w-full max-w-md mx-auto text-left space-y-1.5"
    >
      <div className="flex items-center gap-1.5 mb-1">
        <Zap size={10} style={{ color: GOLD + 'CC' }} />
        <span className="text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: GOLD + 'A0' }}>Actions completed</span>
      </div>
      {actions.slice(0, 4).map((action, i) => (
        <motion.div key={i} initial={{ opacity: 0, x: -10, scale: 0.96 }} animate={{ opacity: 1, x: 0, scale: 1 }} transition={{ delay: i * 0.12 }}
          className="flex items-center gap-2 rounded-lg px-3 py-1.5" style={{ background: 'rgba(90,191,138,0.08)', border: '1px solid rgba(90,191,138,0.18)' }}>
          <span className="text-[10px]" style={{ color: '#5ABF8A' }}>✓</span>
          <p className="text-[11px]" style={{ color: '#B8CFF0' }}>{action}</p>
        </motion.div>
      ))}
    </motion.div>
  )
}

type Slots = { left: AmbientTileId[]; right: AmbientTileId[] }

type TileData = {
  quotes?: { symbol: string; name: string; price: number; change: number; changePct: number }[]
  analytics?: { revenueEstimate?: number; totalClients?: number; followupUrgency?: { red: number; amber: number; green: number } }
  followups?: { contactName: string | null; remindAt: string; overdue: boolean }[]
  tasks?: { title: string; completed: boolean; priority?: string }[]
  dash?: {
    mood: number | null; sleep: number | null; hydration: number | null; streak: number | null
    tasksDone: number; tasksTotal: number; habitsDone: number; habitsTotal: number
    financeNet: string; nextEvent: string | null
  }
}

const TILE_NEEDS: Record<AmbientTileId, keyof TileData> = {
  markets: 'quotes', practice: 'analytics', followups: 'followups',
  tasks: 'tasks', vitals: 'dash', habits: 'dash', finance: 'dash',
}

const GOLD = '#C9A84C'
const INK = 'rgba(148,178,230,0.75)'
const DIM = 'rgba(148,178,230,0.45)'

function Tile({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.97 }}
      transition={{ type: 'spring', damping: 26, stiffness: 260 }}
      className="rounded-2xl p-4 w-full"
      style={{
        background: 'rgba(8,14,30,0.55)',
        border: '1px solid rgba(120,160,230,0.12)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        boxShadow: '0 0 40px rgba(0,0,0,0.35) inset',
      }}
    >
      <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] mb-2.5" style={{ color: GOLD + 'B0' }}>
        {icon} {title}
      </p>
      {children}
    </motion.div>
  )
}

function Row({ left, right, accent }: { left: string; right: string; accent?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <span className="text-xs truncate" style={{ color: INK }}>{left}</span>
      <span className="text-xs font-bold tabular-nums shrink-0" style={{ color: accent ?? '#E6EDF9' }}>{right}</span>
    </div>
  )
}

function renderTile(id: AmbientTileId, d: TileData) {
  switch (id) {
    case 'markets':
      return (
        <Tile title="Markets" icon={<Activity size={10} />}>
          {(d.quotes ?? []).map(q => (
            <Row key={q.symbol} left={q.name} right={`${q.price.toLocaleString('en-US', { maximumFractionDigits: 0 })}  ${q.changePct >= 0 ? '+' : ''}${q.changePct.toFixed(2)}%`} accent={q.changePct >= 0 ? '#5ABF8A' : '#E06C6C'} />
          ))}
          {!d.quotes?.length && <p className="text-[11px]" style={{ color: DIM }}>Loading quotes…</p>}
        </Tile>
      )
    case 'practice': {
      const a = d.analytics
      return (
        <Tile title="Practice" icon={<TrendingUp size={10} />}>
          <p className="text-2xl font-bold tabular-nums" style={{ color: GOLD }}>
            ${Math.round(a?.revenueEstimate ?? 0).toLocaleString('en-US')}<span className="text-[10px] font-semibold ml-1" style={{ color: DIM }}>est. MRR</span>
          </p>
          <Row left="Clients" right={String(a?.totalClients ?? 0)} />
          <Row left="Follow-up urgency" right={`${a?.followupUrgency?.red ?? 0} red · ${a?.followupUrgency?.amber ?? 0} amber`} accent={(a?.followupUrgency?.red ?? 0) > 0 ? '#E06C6C' : '#5ABF8A'} />
        </Tile>
      )
    }
    case 'followups': {
      const due = (d.followups ?? []).slice(0, 4)
      return (
        <Tile title="Follow-ups" icon={<Bell size={10} />}>
          {due.length === 0 && <p className="text-[11px]" style={{ color: DIM }}>Nothing scheduled.</p>}
          {due.map((f, i) => (
            <Row key={i} left={f.contactName ?? '—'} right={new Date(f.remindAt).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} accent={f.overdue ? '#E06C6C' : undefined} />
          ))}
        </Tile>
      )
    }
    case 'tasks': {
      const open = (d.tasks ?? []).filter(t => !t.completed)
      const done = (d.tasks ?? []).length - open.length
      return (
        <Tile title="Today's Tasks" icon={<CheckSquare size={10} />}>
          <p className="text-2xl font-bold tabular-nums mb-1" style={{ color: '#E6EDF9' }}>
            {done}<span className="text-xs font-semibold" style={{ color: DIM }}> / {(d.tasks ?? []).length} done</span>
          </p>
          {open.slice(0, 3).map((t, i) => <Row key={i} left={t.title} right={t.priority ?? ''} />)}
        </Tile>
      )
    }
    case 'vitals':
      return (
        <Tile title="Vitals" icon={<HeartPulse size={10} />}>
          <Row left="Mood" right={d.dash?.mood != null ? `${d.dash.mood}/10` : '—'} />
          <Row left="Sleep" right={d.dash?.sleep != null ? `${d.dash.sleep}h` : '—'} />
          <Row left="Hydration" right={d.dash?.hydration != null ? `${d.dash.hydration} glasses` : '—'} />
          {d.dash?.streak != null && <Row left="Streak" right={`${d.dash.streak}d`} accent={GOLD} />}
        </Tile>
      )
    case 'habits':
      return (
        <Tile title="Habits" icon={<Repeat size={10} />}>
          <p className="text-2xl font-bold tabular-nums" style={{ color: '#E6EDF9' }}>
            {d.dash?.habitsDone ?? 0}<span className="text-xs font-semibold" style={{ color: DIM }}> / {d.dash?.habitsTotal ?? 0} today</span>
          </p>
          <div className="h-1 rounded-full overflow-hidden mt-2" style={{ background: 'rgba(255,255,255,0.07)' }}>
            <div className="h-full rounded-full" style={{ width: `${d.dash?.habitsTotal ? ((d.dash.habitsDone / d.dash.habitsTotal) * 100) : 0}%`, background: GOLD }} />
          </div>
        </Tile>
      )
    case 'finance':
      return (
        <Tile title="Finance" icon={<Wallet size={10} />}>
          <p className="text-2xl font-bold tabular-nums" style={{ color: (d.dash?.financeNet ?? '').startsWith('+') ? '#5ABF8A' : '#E06C6C' }}>
            {d.dash?.financeNet ?? '—'}
          </p>
          <p className="text-[10px] mt-1" style={{ color: DIM }}>month to date</p>
        </Tile>
      )
  }
}

interface AmbientModeProps {
  open: boolean
  status: OrbStatus
  mode: OrbMode
  micAnalyserRef: { current: AnalyserNode | null }
  ttsAnalyserRef: { current: AnalyserNode | null }
  aiName: string
  lastLine: string
  liveEvent?: LiveEvent
  onClose: () => void
}

export default function AmbientMode({ open, status, mode, micAnalyserRef, ttsAnalyserRef, aiName, lastLine, liveEvent, onClose }: AmbientModeProps) {
  const [slots, setSlots] = useState<Slots>({ left: [], right: [] })
  const [data, setData] = useState<TileData>({})
  const [clock, setClock] = useState('')
  const modulesRef = useRef<Set<string> | null>(null)

  // Default layout from the user's modules, on first open
  useEffect(() => {
    if (!open) return
    let alive = true
    const init = async () => {
      if (!modulesRef.current) {
        try {
          const r = await fetch('/api/user/modules')
          const j = await r.json()
          const list = Array.isArray(j) ? j : (j?.modules ?? [])
          modulesRef.current = new Set(list.map((m: { moduleKey?: string } | string) => (typeof m === 'string' ? m : m.moduleKey ?? '')))
        } catch { modulesRef.current = new Set() }
      }
      if (!alive) return
      const mods = modulesRef.current
      const has = (k: string) => mods.has(k)
      const pick = (ids: AmbientTileId[], gate: Record<AmbientTileId, string>) => ids.filter(id => has(gate[id]))
      const gate: Record<AmbientTileId, string> = {
        markets: 'sc-market', practice: 'sc-today', followups: 'sc-followups',
        tasks: 'tasks', vitals: 'wellness', habits: 'tasks', finance: 'finance',
      }
      setSlots(curr => {
        if (curr.left.length || curr.right.length) return curr // user already arranged
        return has('sc-today')
          ? { left: pick(['practice', 'followups'], gate), right: pick(['markets', 'tasks'], gate) }
          : { left: pick(['vitals', 'habits'], gate), right: pick(['tasks', 'finance'], gate) }
      })
    }
    init()
    return () => { alive = false }
  }, [open])

  // Voice tile arrangement events from VoiceLogger
  useEffect(() => {
    const onShow = (e: Event) => {
      const { tile, slot } = (e as CustomEvent).detail as { tile: AmbientTileId; slot?: 'left' | 'right' }
      setSlots(curr => {
        const cleaned: Slots = {
          left: curr.left.filter(t => t !== tile),
          right: curr.right.filter(t => t !== tile),
        }
        const target = slot ?? (cleaned.left.length <= cleaned.right.length ? 'left' : 'right')
        return { ...cleaned, [target]: [...cleaned[target], tile].slice(-3) }
      })
    }
    const onHide = (e: Event) => {
      const { tile } = (e as CustomEvent).detail as { tile: AmbientTileId }
      setSlots(curr => ({ left: curr.left.filter(t => t !== tile), right: curr.right.filter(t => t !== tile) }))
    }
    window.addEventListener('ambient:show-tile', onShow)
    window.addEventListener('ambient:hide-tile', onHide)
    return () => {
      window.removeEventListener('ambient:show-tile', onShow)
      window.removeEventListener('ambient:hide-tile', onHide)
    }
  }, [])

  // Fetch only the data the visible tiles need; refresh every 60s while open
  const refresh = useCallback(async () => {
    const visible = [...slots.left, ...slots.right]
    const needs = new Set(visible.map(t => TILE_NEEDS[t]))
    const today = new Date().toISOString().split('T')[0]
    const jobs: Promise<void>[] = []
    if (needs.has('quotes')) jobs.push(
      fetch('/api/sc/market-data?type=quotes&symbols=^GSPC,^IXIC,^DJI').then(r => r.json())
        .then(j => setData(d => ({ ...d, quotes: j.quotes ?? [] }))).catch(() => {})
    )
    if (needs.has('analytics')) jobs.push(
      fetch('/api/sc/analytics').then(r => r.json())
        .then(j => setData(d => ({ ...d, analytics: j }))).catch(() => {})
    )
    if (needs.has('followups')) jobs.push(
      fetch('/api/sc/followups').then(r => r.json())
        .then(j => setData(d => ({ ...d, followups: j.upcoming ?? [] }))).catch(() => {})
    )
    if (needs.has('tasks')) jobs.push(
      fetch(`/api/tasks?date=${today}`).then(r => r.json())
        .then(j => setData(d => ({ ...d, tasks: Array.isArray(j) ? j : [] }))).catch(() => {})
    )
    if (needs.has('dash')) jobs.push(
      fetch(`/api/alfred/dash?date=${today}`).then(r => r.json())
        .then(j => setData(d => ({ ...d, dash: j }))).catch(() => {})
    )
    await Promise.allSettled(jobs)
  }, [slots])

  useEffect(() => {
    if (!open) return
    refresh()
    const t = setInterval(refresh, 60_000)
    return () => clearInterval(t)
  }, [open, refresh])

  // HUD clock
  useEffect(() => {
    if (!open) return
    const tick = () => setClock(new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }))
    tick()
    const t = setInterval(tick, 10_000)
    return () => clearInterval(t)
  }, [open])

  // Esc closes
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const statusLabel =
    status === 'listening' || status === 'recording' ? 'LISTENING'
    : status === 'thinking' || status === 'transcribing' ? 'WORKING'
    : status === 'speaking' ? 'SPEAKING'
    : 'STANDING BY'

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          className="fixed inset-0 z-40 overflow-y-auto"
          style={{
            background: 'radial-gradient(ellipse at 50% 40%, rgba(10,16,34,0.96), rgba(2,4,10,0.99))',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            backgroundImage:
              'linear-gradient(rgba(110,150,230,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(110,150,230,0.045) 1px, transparent 1px)',
            backgroundSize: '52px 52px',
          }}
        >
          {/* Top bar */}
          <div className="absolute top-0 inset-x-0 flex items-center justify-between px-6 py-4 z-10">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em]" style={{ color: GOLD + '99' }}>Command Mode</p>
            <p className="text-sm font-semibold tabular-nums" style={{ color: INK }}>{clock}</p>
            <button onClick={onClose} className="p-2 rounded-full transition-opacity hover:opacity-70" style={{ border: '1px solid rgba(120,160,230,0.18)' }} aria-label="Exit command mode">
              <X size={14} style={{ color: INK }} />
            </button>
          </div>

          {/* Layout: side columns flank the orb on large screens; stack below it on small */}
          <div className="min-h-full flex flex-col lg:grid lg:grid-cols-[minmax(260px,1fr)_auto_minmax(260px,1fr)] items-center gap-8 px-[5vw] py-24">
            {/* Center (first on mobile) */}
            <div className="order-1 lg:order-2 flex flex-col items-center text-center gap-5 max-w-xl mx-auto w-full">
              <JarvisOrb status={status} mode={mode} micAnalyserRef={micAnalyserRef} ttsAnalyserRef={ttsAnalyserRef} size={210} />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.35em] mb-1" style={{ color: GOLD }}>{aiName}</p>
                <p className="text-[9px] font-semibold uppercase tracking-[0.25em]" style={{ color: DIM }}>{statusLabel}</p>
              </div>
              <AnimatePresence mode="wait">
                {lastLine && !liveEvent && (
                  <motion.p
                    key={lastLine.slice(0, 48)}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="text-base leading-relaxed font-light"
                    style={{ color: '#DCE6F7', textShadow: '0 2px 24px rgba(0,0,0,0.6)' }}
                  >
                    {lastLine}
                  </motion.p>
                )}
              </AnimatePresence>

              {/* Live action panel — rendered below the orb when Alfred is working/speaking */}
              <AnimatePresence mode="wait">
                {liveEvent && (
                  <motion.div
                    key={`${liveEvent.type}-${liveEvent.content.slice(0, 24)}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22 }}
                    className="w-full"
                  >
                    {liveEvent.type === 'email' && <EmailPanel content={liveEvent.content} />}
                    {liveEvent.type === 'news' && <NewsPanel content={liveEvent.content} />}
                    {liveEvent.type === 'research' && <ResearchPanel content={liveEvent.content} actions={liveEvent.actions} />}
                    {liveEvent.type === 'task' && <TaskPanel actions={liveEvent.actions} />}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Left tiles */}
            <div className="order-2 lg:order-1 w-full max-w-sm mx-auto lg:mx-0 space-y-4 lg:justify-self-end">
              <AnimatePresence>
                {slots.left.map(id => <div key={id}>{renderTile(id, data)}</div>)}
              </AnimatePresence>
            </div>

            {/* Right tiles */}
            <div className="order-3 w-full max-w-sm mx-auto lg:mx-0 space-y-4 lg:justify-self-start">
              <AnimatePresence>
                {slots.right.map(id => <div key={id}>{renderTile(id, data)}</div>)}
              </AnimatePresence>
            </div>
          </div>

          {/* Bottom hint */}
          <p className="absolute bottom-4 inset-x-0 text-center text-[10px] tracking-wide" style={{ color: 'rgba(148,178,230,0.3)' }}>
            "load my portfolio on the left" · "hide the tasks panel" · "bring it down"
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
