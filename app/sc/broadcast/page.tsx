'use client'

import { useState, useEffect, useCallback } from 'react'
import { Radio, Sparkles, CheckCircle, Check, Loader2, Clock, ChevronDown, ChevronUp, BookTemplate, Save, Trash2, Send, Users, X } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { SC as C } from '@/lib/sc-theme'
import { CLIENT_STATUSES, CLIENT_STATUS_META, type ClientStatus } from '@/lib/sc/client-status'

type Broadcast = {
  id: string
  day: 'monday' | 'friday'
  content: string
  weekOf: string
  sentAt: string | null
}

type Template = {
  id: string
  name: string
  day: 'monday' | 'friday' | 'any'
  content: string
}

const TMPL_KEY = 'sc_broadcast_templates'

// Built-in starters are brand-neutral — every client edits in their own sign-off
const DEFAULT_TEMPLATES: Template[] = [
  {
    id: 'tpl_monday_sc',
    name: 'Monday Motivator',
    day: 'monday',
    content: `📢 I can confirm it is the start of a new week!\n\nMost people have a great idea and never do anything with it. The difference between those who succeed and those who don't isn't talent — it's execution.\n\nThis week, pick ONE thing you've been putting off and get it done. That's it.\n\nLet's make this week count. 💪`,
  },
  {
    id: 'tpl_friday_sc',
    name: 'Friday Wrap-up',
    day: 'friday',
    content: `🎯 Another week done — let's reflect.\n\nBefore you switch off this weekend, ask yourself:\n✅ What did I accomplish this week?\n📌 What's the ONE thing I need to carry into next week?\n💡 What did I learn?\n\nSmall wins compound. Keep going.\n\nHave a great weekend! 🙌`,
  },
]

function getTemplates(): Template[] {
  if (typeof window === 'undefined') return DEFAULT_TEMPLATES
  try {
    const stored = localStorage.getItem(TMPL_KEY)
    const custom: Template[] = stored ? JSON.parse(stored) : []
    // Merge defaults + custom, deduplicating by id
    const allIds = new Set(custom.map(t => t.id))
    return [...custom, ...DEFAULT_TEMPLATES.filter(t => !allIds.has(t.id))]
  } catch {
    return DEFAULT_TEMPLATES
  }
}

function saveTemplate(tpl: Template) {
  try {
    const stored = localStorage.getItem(TMPL_KEY)
    const custom: Template[] = stored ? JSON.parse(stored) : []
    const updated = [tpl, ...custom.filter(t => t.id !== tpl.id)]
    localStorage.setItem(TMPL_KEY, JSON.stringify(updated))
  } catch { /* ignore */ }
}

function deleteTemplate(id: string) {
  try {
    const stored = localStorage.getItem(TMPL_KEY)
    const custom: Template[] = stored ? JSON.parse(stored) : []
    localStorage.setItem(TMPL_KEY, JSON.stringify(custom.filter(t => t.id !== id)))
  } catch { /* ignore */ }
}

function getWeekOf(date = new Date()): string {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  d.setDate(diff)
  return d.toISOString().split('T')[0]!
}

function formatWeek(weekOf: string): string {
  const d = new Date(weekOf + 'T12:00:00')
  return 'Week of ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// ── Send-to-clients modal ─────────────────────────────────────────────────────
type Client = { id: string; name: string; email: string | null; status: string }

// Default broadcast audience — the live pipeline; archived (not interested) is off.
const DEFAULT_STAGES: ClientStatus[] = ['outreach', 'follow-up', 'active']

function SendClientsModal({ content, subject, onClose, onSent }: {
  content: string; subject: string; onClose: () => void; onSent: () => void
}) {
  const [clients, setClients]     = useState<Client[]>([])
  const [selected, setSelected]   = useState<Set<string>>(new Set())
  const [stages, setStages]       = useState<Set<string>>(new Set(DEFAULT_STAGES))
  const [loading, setLoading]     = useState(true)

  useEffect(() => {
    fetch('/api/sc/clients')
      .then(r => r.json())
      .then((d: { contacts?: Client[] }) => {
        const withEmail = (d.contacts ?? []).filter(c => c.email)
        setClients(withEmail)
        setSelected(new Set(withEmail.filter(c => new Set(DEFAULT_STAGES).has(c.status as ClientStatus)).map(c => c.id)))
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  // Clients whose stage is currently included
  const pool = clients.filter(c => stages.has(c.status))
  const stageCount = (s: string) => clients.filter(c => c.status === s).length
  const allSelected = pool.length > 0 && pool.every(c => selected.has(c.id))

  // Toggling a stage re-selects everyone in the new pool
  const toggleStage = (s: string) => setStages(prev => {
    const next = new Set(prev)
    next.has(s) ? next.delete(s) : next.add(s)
    setSelected(new Set(clients.filter(c => next.has(c.status)).map(c => c.id)))
    return next
  })

  const toggle = (id: string) => setSelected(prev => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })

  const send = () => {
    const emails = pool.filter(c => selected.has(c.id) && c.email).map(c => c.email!)
    if (!emails.length) return
    const mailto = `mailto:?bcc=${emails.join(',')}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(content)}`
    window.open(mailto, '_blank')
    onSent()
    onClose()
  }

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.7)' }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
        className="w-full max-w-sm rounded-2xl p-5 space-y-4"
        style={{ background: C.panel, backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', border: `1px solid ${C.border}` }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users size={15} style={{ color: C.gold }} />
            <h3 className="font-semibold text-sm" style={{ color: C.text }}>Send to Clients</h3>
          </div>
          <button onClick={onClose} className="hover:opacity-70"><X size={15} style={{ color: C.textDim }} /></button>
        </div>

        <p className="text-xs" style={{ color: C.textDim }}>
          Opens your email client with the selected addresses in BCC. Choose which pipeline stages to include below — only clients with an email are shown.
        </p>

        {loading ? (
          <div className="flex items-center gap-2 py-3" style={{ color: C.textDim }}>
            <Loader2 size={13} className="animate-spin" />
            <span className="text-xs">Loading clients…</span>
          </div>
        ) : clients.length === 0 ? (
          <p className="text-xs py-3" style={{ color: C.textDim }}>No clients with email addresses found.</p>
        ) : (
          <>
            {/* Stage filter — which pipeline stages to include */}
            <div className="flex flex-wrap gap-1.5">
              {CLIENT_STATUSES.map(s => {
                const on = stages.has(s)
                const meta = CLIENT_STATUS_META[s]
                return (
                  <button key={s} onClick={() => toggleStage(s)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all"
                    style={{ background: on ? 'rgba(201,168,76,0.10)' : 'transparent', border: `1px solid ${on ? meta.dot : C.border}`, color: on ? meta.dot : C.textDim }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: meta.dot, opacity: on ? 1 : 0.5 }} />
                    {meta.label} <span className="tabular-nums opacity-70">{stageCount(s)}</span>
                  </button>
                )
              })}
            </div>

            {pool.length === 0 ? (
              <p className="text-xs py-3" style={{ color: C.textDim }}>No clients with email in the selected stage{stages.size === 1 ? '' : 's'}.</p>
            ) : (
              <div className="space-y-1 max-h-56 overflow-y-auto">
                <button
                  onClick={() => setSelected(allSelected ? new Set() : new Set(pool.map(c => c.id)))}
                  className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/[0.03] transition-colors"
                >
                  <div className="w-4 h-4 rounded flex items-center justify-center"
                    style={{ background: allSelected ? C.gold : 'transparent', border: `1px solid ${allSelected ? C.gold : C.border}` }}>
                    {allSelected && <Check size={10} style={{ color: '#050810' }} />}
                  </div>
                  <span className="text-xs font-semibold" style={{ color: C.text }}>Select all ({pool.length})</span>
                </button>
                <div style={{ height: 1, background: C.border, margin: '4px 0' }} />
                {pool.map(c => {
                  const meta = CLIENT_STATUS_META[c.status as ClientStatus]
                  return (
                    <button key={c.id} onClick={() => toggle(c.id)}
                      className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/[0.03] transition-colors">
                      <div className="w-4 h-4 rounded flex items-center justify-center"
                        style={{ background: selected.has(c.id) ? C.gold : 'transparent', border: `1px solid ${selected.has(c.id) ? C.gold : C.border}` }}>
                        {selected.has(c.id) && <Check size={10} style={{ color: '#050810' }} />}
                      </div>
                      <div className="flex-1 min-w-0 text-left">
                        <p className="text-xs font-medium truncate" style={{ color: C.text }}>{c.name}</p>
                        <p className="text-[10px] truncate" style={{ color: C.textDim }}>{c.email}</p>
                      </div>
                      {meta && <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: meta.dot }} title={meta.label} />}
                    </button>
                  )
                })}
              </div>
            )}

            <button
              onClick={send}
              disabled={pool.filter(c => selected.has(c.id)).length === 0}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-all hover:opacity-85 disabled:opacity-40"
              style={{ background: C.gold, color: '#050810' }}
            >
              <Send size={13} />
              Send to {pool.filter(c => selected.has(c.id)).length} client{pool.filter(c => selected.has(c.id)).length !== 1 ? 's' : ''}
            </button>
          </>
        )}
      </motion.div>
    </motion.div>
  )
}

// ── Broadcast card ────────────────────────────────────────────────────────────
function BroadcastCard({
  day, label, broadcast, weekOf, history, onSaved,
}: {
  day: 'monday' | 'friday'
  label: string
  broadcast: Broadcast | null
  weekOf: string
  history: Broadcast[]
  onSaved: () => void
}) {
  const [content, setContent]         = useState(broadcast?.content ?? '')
  const [direction, setDirection]     = useState('')
  const [generating, setGenerating]   = useState(false)
  const [refining, setRefining]       = useState(false)
  const [saving, setSaving]           = useState(false)
  const [marking, setMarking]         = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [showSend, setShowSend]       = useState(false)
  const [templates, setTemplates]     = useState<Template[]>([])
  const [newTplName, setNewTplName]   = useState('')

  useEffect(() => { setContent(broadcast?.content ?? '') }, [broadcast])
  useEffect(() => { setTemplates(getTemplates()) }, [])

  const persist = async (text: string) => {
    await fetch('/api/sc/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day, content: text, weekOf }),
    })
    onSaved()
  }

  const generate = async () => {
    setGenerating(true)
    const res = await fetch('/api/sc/broadcast', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day, weekOf, direction: direction.trim() || undefined }),
    })
    const data = await res.json() as { content: string }
    setContent(data.content ?? '')
    setGenerating(false)
    await persist(data.content ?? '')
  }

  // Refine the current draft using the direction box as the revision instruction
  const refine = async () => {
    if (!content.trim() || !direction.trim()) return
    setRefining(true)
    const res = await fetch('/api/sc/broadcast', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day, weekOf, draft: content, feedback: direction.trim() }),
    })
    const data = await res.json() as { content: string }
    const next = data.content ?? content
    setContent(next)
    setDirection('')
    setRefining(false)
    await persist(next)
  }

  const save = async () => {
    setSaving(true)
    await fetch('/api/sc/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day, content, weekOf }),
    })
    setSaving(false)
    onSaved()
  }

  const markSent = async () => {
    setMarking(true)
    await fetch('/api/sc/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day, content, weekOf, markSent: true }),
    })
    setMarking(false)
    onSaved()
  }

  const saveAsTemplate = () => {
    const name = newTplName.trim() || `${label} template`
    const tpl: Template = { id: `tpl_${Date.now()}`, name, day, content }
    saveTemplate(tpl)
    setTemplates(getTemplates())
    setNewTplName('')
  }

  const loadTemplate = (tpl: Template) => {
    setContent(tpl.content)
    setShowTemplates(false)
  }

  const removeTemplate = (id: string) => {
    deleteTemplate(id)
    setTemplates(getTemplates())
  }

  const isSent = !!broadcast?.sentAt
  const dayHistory = history.filter(h => h.day === day).slice(0, 4)
  const dayTemplates = templates.filter(t => t.day === day || t.day === 'any')

  return (
    <div
      className="rounded-2xl p-5 flex flex-col gap-4"
      style={{ background: C.surface, border: `1px solid ${C.border}` }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Radio size={16} style={{ color: C.gold }} />
          <h2 className="font-semibold text-sm" style={{ color: C.text }}>{label} Broadcast</h2>
        </div>
        {isSent && (
          <span className="flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full" style={{ background: 'rgba(34,197,94,0.1)', color: C.green, border: '1px solid rgba(34,197,94,0.2)' }}>
            <CheckCircle size={10} />
            Sent {new Date(broadcast!.sentAt!).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </span>
        )}
      </div>

      {/* Textarea */}
      <textarea
        value={content}
        onChange={e => setContent(e.target.value)}
        placeholder={`Write your ${label.toLowerCase()} broadcast message here, or click Generate…`}
        rows={7}
        className="w-full rounded-xl px-4 py-3 text-sm leading-relaxed resize-none outline-none transition-all"
        style={{
          background: C.surfaceAlt,
          border: `1px solid ${C.border}`,
          color: C.text,
        }}
      />

      {/* Direction / refine — steer a fresh draft or revise the current one */}
      <div className="flex gap-2">
        <input
          value={direction}
          onChange={e => setDirection(e.target.value)}
          placeholder="Direction — e.g. mention our Q3 webinar, warmer tone, focus on Roth deadlines…"
          className="flex-1 bg-transparent outline-none text-xs rounded-lg px-3 py-2"
          style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text }}
        />
        <button
          onClick={refine}
          disabled={refining || !content.trim() || !direction.trim()}
          className="flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          title="Revise the current draft using this instruction"
        >
          {refining ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
          {refining ? 'Refining…' : 'Refine'}
        </button>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={generate}
          disabled={generating}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          title={direction.trim() ? 'Generate a new draft focused on your direction' : 'Generate a new draft'}
        >
          {generating ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
          {generating ? 'Generating…' : 'Generate'}
        </button>

        <button
          onClick={save}
          disabled={saving || !content.trim()}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all hover:opacity-80 disabled:opacity-40"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.goldDim }}
        >
          {saving ? <Loader2 size={12} className="animate-spin" /> : null}
          {saving ? 'Saving…' : 'Save draft'}
        </button>

        <button
          onClick={() => setShowTemplates(v => !v)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all hover:opacity-80"
          style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
        >
          <BookTemplate size={12} />
          Templates {dayTemplates.length > 0 && `(${dayTemplates.length})`}
        </button>

        {isSent ? (
          <span className="flex items-center gap-1 ml-auto text-[11px] font-semibold px-3 py-2 rounded-lg"
            style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.2)', color: C.green }}>
            <CheckCircle size={12} />
            Sent {new Date(broadcast!.sentAt!).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </span>
        ) : (
          <button
            onClick={() => setShowSend(true)}
            disabled={!content.trim()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all hover:opacity-85 disabled:opacity-40 ml-auto"
            style={{ background: C.gold, color: '#050810' }}
          >
            <Send size={12} />
            Send to Clients
          </button>
        )}
      </div>

      {/* Templates panel */}
      <AnimatePresence>
        {showTemplates && (
          <motion.div
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-xl p-3 space-y-2" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
              <p className="text-[10px] font-semibold tracking-wider uppercase" style={{ color: C.goldDim }}>Templates</p>
              {dayTemplates.length === 0 && (
                <p className="text-xs" style={{ color: C.textDim }}>No templates yet. Save the current message as a template below.</p>
              )}
              {dayTemplates.map(tpl => (
                <div key={tpl.id} className="flex items-center gap-2 rounded-lg px-3 py-2" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                  <span className="flex-1 text-xs font-medium truncate" style={{ color: C.text }}>{tpl.name}</span>
                  <button
                    onClick={() => loadTemplate(tpl)}
                    className="text-[10px] px-2 py-1 rounded font-medium hover:opacity-70 transition-all"
                    style={{ background: C.goldFaint, color: C.gold, border: `1px solid ${C.border}` }}
                  >
                    Load
                  </button>
                  {!DEFAULT_TEMPLATES.find(d => d.id === tpl.id) && (
                    <button
                      onClick={() => removeTemplate(tpl.id)}
                      className="text-[10px] p-1 rounded hover:opacity-70 transition-all"
                      style={{ color: 'rgba(239,68,68,0.6)' }}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              ))}
              {/* Save current as template */}
              {content.trim() && (
                <div className="flex items-center gap-2 pt-1" style={{ borderTop: `1px solid ${C.border}` }}>
                  <input
                    value={newTplName}
                    onChange={e => setNewTplName(e.target.value)}
                    placeholder={`${label} template name…`}
                    className="flex-1 text-xs rounded-lg px-2 py-1.5 outline-none"
                    style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.text }}
                  />
                  <button
                    onClick={saveAsTemplate}
                    className="flex items-center gap-1 text-[10px] px-2 py-1.5 rounded-lg font-medium hover:opacity-70 transition-all"
                    style={{ background: C.goldFaint, color: C.gold, border: `1px solid ${C.border}` }}
                  >
                    <Save size={11} /> Save
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* History */}
      {dayHistory.length > 0 && (
        <div>
          <button
            onClick={() => setShowHistory(v => !v)}
            className="flex items-center gap-1 text-[10px] tracking-wider uppercase mb-2 hover:opacity-70 transition-all"
            style={{ color: C.textDim }}
          >
            <Clock size={10} />
            Past broadcasts
            {showHistory ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
          </button>
          <AnimatePresence>
            {showHistory && (
              <motion.div
                initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden space-y-2"
              >
                {dayHistory.map(h => (
                  <div key={h.id} className="rounded-lg p-3" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
                    <p className="text-[10px] mb-1" style={{ color: C.goldDim }}>{formatWeek(h.weekOf)}</p>
                    <p className="text-xs leading-relaxed line-clamp-3" style={{ color: C.textDim }}>{h.content}</p>
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Send-to-clients modal */}
      <AnimatePresence>
        {showSend && (
          <SendClientsModal
            content={content}
            subject={`${label} Broadcast`}
            onClose={() => setShowSend(false)}
            onSent={() => markSent()}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function BroadcastPage() {
  const [data, setData]     = useState<{ monday: Broadcast | null; friday: Broadcast | null; history: Broadcast[]; weekOf: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [weekOf, setWeekOf]   = useState(getWeekOf())

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/sc/broadcast?weekOf=${weekOf}`)
    const json = await res.json()
    setData(json)
    setLoading(false)
  }, [weekOf])

  useEffect(() => { load() }, [load])

  const prevWeek = () => {
    const d = new Date(weekOf)
    d.setDate(d.getDate() - 7)
    setWeekOf(d.toISOString().split('T')[0]!)
  }
  const nextWeek = () => {
    const d = new Date(weekOf)
    d.setDate(d.getDate() + 7)
    setWeekOf(d.toISOString().split('T')[0]!)
  }
  const isCurrentWeek = weekOf === getWeekOf()

  return (
    <div className="min-h-screen p-6 space-y-6 sc-page">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: C.text }}>Broadcast Planner</h1>
          <p className="text-xs mt-0.5" style={{ color: C.textDim }}>Monday &amp; Friday messages to all clients</p>
        </div>

        {/* Week nav */}
        <div className="flex items-center gap-2">
          <button onClick={prevWeek} className="px-3 py-1.5 rounded-lg text-xs transition-all hover:opacity-70" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}>← Prev</button>
          <span className="text-xs font-medium px-3 py-1.5 rounded-lg" style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
            {formatWeek(weekOf)}{isCurrentWeek ? ' (this week)' : ''}
          </span>
          <button onClick={nextWeek} disabled={isCurrentWeek} className="px-3 py-1.5 rounded-lg text-xs transition-all hover:opacity-70 disabled:opacity-30" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}>Next →</button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 gap-2" style={{ color: C.textDim }}>
          <Loader2 size={16} className="animate-spin" />
          <span className="text-sm">Loading…</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <BroadcastCard day="monday" label="Monday" broadcast={data?.monday ?? null} weekOf={weekOf} history={data?.history ?? []} onSaved={load} />
          <BroadcastCard day="friday" label="Friday" broadcast={data?.friday ?? null} weekOf={weekOf} history={data?.history ?? []} onSaved={load} />
        </div>
      )}
    </div>
  )
}
