'use client'

import { useState, useEffect, useCallback } from 'react'
import { Bell, MessageSquare, Calendar, X, Loader2, RefreshCw, Copy, Check, Mail, Trash2 } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { SC as C } from '@/lib/sc-theme'

const URGENCY_DOT: Record<string, string> = {
  red:   '#EF4444',
  amber: '#F59E0B',
  green: '#22C55E',
}
const URGENCY_LABEL: Record<string, string> = {
  red:   '7+ days',
  amber: '4–6 days',
  green: '1–3 days',
}

type FollowUpRow = {
  id: string
  name: string
  email: string | null
  phone: string | null
  type: string
  status: string
  daysSince: number
  urgency: 'red' | 'amber' | 'green'
  lastSummary: string | null
  lastDate: string | null
  lastType: string | null
  nextReminder: { id: string; remindAt: string; title: string; category?: string } | null
}

type UpcomingReminder = {
  id: string
  contactId: string | null
  contactName: string | null
  remindAt: string
  title: string
  note: string | null
  category: string
  overdue: boolean
}

type FollowUpTab = 'normal' | 'post_pitch'

// Tab placement is the advisor's EXPLICIT choice (reminder category set in the
// Remind modal) — never auto-classified from interaction history.
function isPostPitch(row: FollowUpRow): boolean {
  return row.nextReminder?.category === 'post_pitch'
}

function formatRemindAt(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

// Full, human date-group heading with a Today/Tomorrow hint.
function dateGroupLabel(iso: string): string {
  const d = new Date(iso)
  const base = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
  const dayKey = (x: Date) => x.toLocaleDateString('en-CA') // yyyy-mm-dd, local
  const today = new Date()
  const tmrw = new Date(today.getTime() + 86_400_000)
  if (dayKey(d) === dayKey(today)) return `Today · ${base}`
  if (dayKey(d) === dayKey(tmrw)) return `Tomorrow · ${base}`
  return base
}

type UpcomingGroup = { key: string; label: string; overdue: boolean; items: UpcomingReminder[] }

// Pull overdue to the top as one group, then group the rest by reminder date.
function groupUpcoming(items: UpcomingReminder[]): UpcomingGroup[] {
  const byKey = (a: UpcomingReminder, b: UpcomingReminder) => a.remindAt.localeCompare(b.remindAt)
  const overdue = items.filter(r => r.overdue).sort(byKey)
  const future = items.filter(r => !r.overdue).sort(byKey)
  const groups: UpcomingGroup[] = []
  if (overdue.length) groups.push({ key: 'overdue', label: 'Overdue', overdue: true, items: overdue })
  const seen = new Map<string, UpcomingReminder[]>()
  for (const r of future) {
    const k = r.remindAt.slice(0, 10)
    if (!seen.has(k)) { const arr: UpcomingReminder[] = []; seen.set(k, arr); groups.push({ key: k, label: dateGroupLabel(r.remindAt), overdue: false, items: arr }) }
    seen.get(k)!.push(r)
  }
  return groups
}

// ── Draft modal ───────────────────────────────────────────────────────────────
function DraftModal({ row, onClose }: { row: FollowUpRow; onClose: () => void }) {
  const [draft, setDraft]     = useState('')
  const [loading, setLoading] = useState(true)
  const [copied, setCopied]   = useState(false)

  useEffect(() => {
    setLoading(true)
    fetch('/api/sc/followups/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name:        row.name,
        type:        row.type,
        daysSince:   row.daysSince,
        lastSummary: row.lastSummary,
        lastDate:    row.lastDate,
      }),
    })
      .then(r => r.json())
      .then(d => setDraft(d.draft ?? ''))
      .catch(() => setDraft('Failed to generate draft.'))
      .finally(() => setLoading(false))
  }, [row])

  const copy = () => {
    navigator.clipboard.writeText(draft)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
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
        className="w-full max-w-lg rounded-2xl p-6 space-y-4"
        style={{ background: C.panel, backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', border: `1px solid ${C.border}` }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold" style={{ color: C.text }}>Draft Message</h3>
            <p className="text-xs mt-0.5" style={{ color: C.textDim }}>{row.name} · {row.daysSince}d since last contact</p>
          </div>
          <button onClick={onClose} style={{ color: C.textDim }} className="hover:opacity-70"><X size={18} /></button>
        </div>

        <div
          className="rounded-xl p-4 min-h-[160px] text-sm leading-relaxed relative"
          style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text }}
        >
          {loading ? (
            <div className="flex items-center gap-2" style={{ color: C.textDim }}>
              <Loader2 size={14} className="animate-spin" />
              <span className="text-xs">Drafting message…</span>
            </div>
          ) : (
            <textarea
              value={draft}
              onChange={e => setDraft(e.target.value)}
              className="w-full bg-transparent outline-none resize-none text-sm leading-relaxed"
              style={{ color: C.text, minHeight: '160px' }}
            />
          )}
        </div>

        <div className="flex gap-2 justify-end flex-wrap">
          <button
            onClick={copy}
            disabled={loading}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-all disabled:opacity-40"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied!' : 'Copy'}
          </button>
          <button
            onClick={() => { setDraft(''); setLoading(true); fetch('/api/sc/followups/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: row.name, type: row.type, daysSince: row.daysSince, lastSummary: row.lastSummary, lastDate: row.lastDate }) }).then(r => r.json()).then(d => setDraft(d.draft ?? '')).finally(() => setLoading(false)) }}
            disabled={loading}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium transition-all disabled:opacity-40"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            <RefreshCw size={13} />
            Regenerate
          </button>
          {row.email && !loading && draft && (
            <a
              href={`mailto:${row.email}?subject=${encodeURIComponent(`Checking in — ${row.name}`)}&body=${encodeURIComponent(draft)}`}
              target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-all"
              style={{ background: C.gold, color: '#050810' }}
            >
              <Mail size={13} />
              Send Email
            </a>
          )}
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── Reminder modal ────────────────────────────────────────────────────────────
function ReminderModal({ row, defaultCategory, onClose, onSaved }: { row: FollowUpRow; defaultCategory: FollowUpTab; onClose: () => void; onSaved: () => void }) {
  const [date, setDate]   = useState('')
  const [category, setCategory] = useState<FollowUpTab>(defaultCategory)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (!date) return
    setSaving(true)
    await fetch('/api/sc/followups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contactId: row.id,
        remindAt:  new Date(date).toISOString(),
        title:     category === 'post_pitch' ? `Post-pitch follow up with ${row.name}` : `Follow up with ${row.name}`,
        category,
      }),
    })
    setSaving(false)
    onSaved()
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
        className="w-full max-w-sm rounded-2xl p-6 space-y-4"
        style={{ background: C.panel, backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', border: `1px solid ${C.border}` }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold" style={{ color: C.text }}>Set Reminder</h3>
          <button onClick={onClose} style={{ color: C.textDim }} className="hover:opacity-70"><X size={18} /></button>
        </div>
        <p className="text-xs" style={{ color: C.textDim }}>This will surface on the Today screen on the selected date.</p>
        <div className="flex gap-2">
          {([['normal', 'Normal'], ['post_pitch', 'After pitch']] as const).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setCategory(val)}
              className="flex-1 py-2 rounded-lg text-[11px] font-semibold transition-all"
              style={{
                background: category === val ? C.goldFaint : C.surfaceAlt,
                border: `1px solid ${C.border}`,
                color: category === val ? C.gold : C.textDim,
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          type="date"
          value={date}
          onChange={e => setDate(e.target.value)}
          min={new Date().toISOString().split('T')[0]}
          className="w-full rounded-lg px-3 py-2 text-sm outline-none"
          style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text, colorScheme: 'dark' }}
        />
        <button
          onClick={save}
          disabled={!date || saving}
          className="w-full py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all disabled:opacity-40"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
        >
          {saving ? 'Saving…' : 'Set Reminder'}
        </button>
      </motion.div>
    </motion.div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function FollowUpsPage() {
  const [rows, setRows]               = useState<FollowUpRow[]>([])
  const [upcoming, setUpcoming]       = useState<UpcomingReminder[]>([])
  const [loading, setLoading]         = useState(true)
  const [tab, setTab]                 = useState<FollowUpTab>('normal')
  const [draftRow, setDraftRow]       = useState<FollowUpRow | null>(null)
  const [reminderRow, setReminderRow] = useState<FollowUpRow | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch('/api/sc/followups')
    const data = await res.json() as { rows: FollowUpRow[]; upcoming: UpcomingReminder[] }
    setRows(data.rows ?? [])
    setUpcoming(data.upcoming ?? [])
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  // Tab filtering — both sections use the same tab
  const visibleUpcoming = upcoming.filter(r =>
    tab === 'post_pitch' ? r.category === 'post_pitch' : r.category !== 'post_pitch'
  )
  const visibleRows = rows.filter(r => tab === 'post_pitch' ? isPostPitch(r) : !isPostPitch(r))

  // Tab badge counts = upcoming matches + stale matches
  const postPitchCount = upcoming.filter(r => r.category === 'post_pitch').length + rows.filter(isPostPitch).length
  const normalCount    = upcoming.filter(r => r.category !== 'post_pitch').length + rows.filter(r => !isPostPitch(r)).length

  // ── Upcoming actions ────────────────────────────────────────────────────────
  const markDone = async (id: string) => {
    // Optimistic
    setUpcoming(prev => prev.filter(r => r.id !== id))
    const res = await fetch('/api/sc/followups', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, fired: true }),
    })
    if (!res.ok) {
      // rollback
      load()
    }
  }

  const deleteReminder = async (id: string) => {
    if (!confirm('Delete this scheduled follow-up?')) return
    // Optimistic
    setUpcoming(prev => prev.filter(r => r.id !== id))
    const res = await fetch('/api/sc/followups', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    if (!res.ok) {
      load()
    }
  }

  return (
    <div className="min-h-screen p-6 space-y-6 sc-page">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: C.text }}>Follow-ups</h1>
          <p className="text-xs mt-0.5" style={{ color: C.textDim }}>
            Scheduled reminders and clients going quiet
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Legend */}
          <div className="hidden sm:flex items-center gap-3 text-[11px]" style={{ color: C.textDim }}>
            {(['green','amber','red'] as const).map(u => (
              <span key={u} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full inline-block" style={{ background: URGENCY_DOT[u] }} />
                {URGENCY_LABEL[u]}
              </span>
            ))}
          </div>
          <button onClick={load} className="p-2 rounded-lg transition-all hover:opacity-70" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
            <RefreshCw size={14} style={{ color: C.gold }} />
          </button>
        </div>
      </div>

      {/* Tabs: Normal | After Pitch */}
      <div className="flex gap-1 p-1 rounded-xl w-fit" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        {([['normal', 'Normal Follow Up', normalCount], ['post_pitch', 'Follow Up After Pitch', postPitchCount]] as const).map(([val, label, count]) => (
          <button
            key={val}
            onClick={() => setTab(val)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all"
            style={{
              background: tab === val ? C.goldFaint : 'transparent',
              border: tab === val ? `1px solid ${C.border}` : '1px solid transparent',
              color: tab === val ? C.gold : C.textDim,
            }}
          >
            {label}
            <span className="px-1.5 py-0.5 rounded-full text-[10px] tabular-nums" style={{ background: 'rgba(255,255,255,0.06)', color: tab === val ? C.gold : C.textDim }}>
              {count}
            </span>
          </button>
        ))}
      </div>

      {/* ── Upcoming follow-ups ─────────────────────────────────────────────── */}
      <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}`, background: C.surface }}>
        {/* Section header */}
        <div className="px-5 py-4 border-b" style={{ borderColor: C.border }}>
          <h2 className="text-sm font-semibold" style={{ color: C.text }}>Upcoming follow-ups</h2>
          <p className="text-[11px] mt-0.5" style={{ color: C.textDim }}>Scheduled reminders — mark done when complete.</p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-10 gap-2" style={{ color: C.textDim }}>
            <Loader2 size={16} className="animate-spin" />
            <span className="text-sm">Loading…</span>
          </div>
        ) : visibleUpcoming.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm" style={{ color: C.textDim }}>
              No scheduled follow-ups yet — schedule one from a client profile or ask the advisor.
            </p>
          </div>
        ) : (
          <div>
            {groupUpcoming(visibleUpcoming).map(g => (
              <div key={g.key}>
                {/* Date group header */}
                <div
                  className="flex items-center gap-2 px-5 py-2.5 sticky top-0 z-10"
                  style={{ background: g.overdue ? 'rgba(239,68,68,0.07)' : 'rgba(255,255,255,0.018)', borderTop: `1px solid ${C.border}` }}
                >
                  {g.overdue && <span className="w-1.5 h-1.5 rounded-full" style={{ background: C.red, boxShadow: `0 0 6px ${C.red}66` }} />}
                  <span className="text-[11px] font-bold tracking-wider uppercase" style={{ color: g.overdue ? C.red : C.goldDim }}>{g.label}</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] tabular-nums" style={{ background: 'rgba(255,255,255,0.06)', color: C.textDim }}>{g.items.length}</span>
                </div>

                {/* Reminders for this date */}
                {g.items.map(r => (
                  <div
                    key={r.id}
                    className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-white/[0.02]"
                    style={{ borderTop: `1px solid ${C.borderDim}`, borderLeft: `2px solid ${g.overdue ? C.red : 'transparent'}` }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold truncate" style={{ color: C.text }}>{r.contactName ?? '—'}</p>
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide flex-shrink-0"
                          style={{
                            background: r.category === 'post_pitch' ? 'rgba(96,165,250,0.12)' : C.goldFaint,
                            color: r.category === 'post_pitch' ? C.blue : C.gold,
                            border: `1px solid ${r.category === 'post_pitch' ? 'rgba(96,165,250,0.3)' : C.border}`,
                          }}
                        >
                          {r.category === 'post_pitch' ? 'After pitch' : 'Normal'}
                        </span>
                      </div>
                      <p className="text-xs truncate mt-0.5" style={{ color: C.textDim }}>
                        {r.title}{r.note ? <span style={{ color: C.textMuted }}> — {r.note}</span> : null}
                      </p>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => markDone(r.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all hover:opacity-80"
                        style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
                        title="Mark as done"
                      >
                        <Check size={12} />
                        Done
                      </button>
                      <button
                        onClick={() => deleteReminder(r.id)}
                        className="flex items-center justify-center w-7 h-7 rounded-lg transition-all hover:opacity-80"
                        style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: C.red }}
                        title="Delete reminder"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Stale contacts table ────────────────────────────────────────────── */}
      <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}`, background: C.surface }}>
        {/* Section header */}
        <div className="px-5 py-4 border-b" style={{ borderColor: C.border }}>
          <h2 className="text-sm font-semibold" style={{ color: C.text }}>Needs attention (3+ days quiet)</h2>
          <p className="text-[11px] mt-0.5" style={{ color: C.textDim }}>Clients going quiet — may overlap with scheduled follow-ups above.</p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 gap-2" style={{ color: C.textDim }}>
            <Loader2 size={16} className="animate-spin" />
            <span className="text-sm">Loading…</span>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="text-center py-16 space-y-2">
            <Bell size={28} style={{ color: C.goldDim, margin: '0 auto' }} />
            <p className="text-sm font-medium" style={{ color: C.text }}>All caught up</p>
            <p className="text-xs" style={{ color: C.textDim }}>
              {tab === 'post_pitch' ? 'No post-pitch follow-ups pending.' : 'No clients need follow-up right now.'}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: C.border }}>
            {/* Column headers */}
            <div
              className="grid grid-cols-[24px_1fr_80px_100px_1fr_180px] gap-4 px-5 py-3 text-[10px] font-semibold tracking-widest uppercase"
              style={{ color: C.textDim }}
            >
              <span />
              <span>Client</span>
              <span>Type</span>
              <span>Overdue</span>
              <span>Last contact</span>
              <span className="text-right">Actions</span>
            </div>

            {visibleRows.map(row => (
              <div
                key={row.id}
                className="grid grid-cols-[24px_1fr_80px_100px_1fr_180px] gap-4 px-5 py-4 items-center hover:opacity-90 transition-all"
                style={{ background: 'transparent' }}
              >
                {/* Urgency dot */}
                <div className="flex items-center justify-center">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ background: URGENCY_DOT[row.urgency], boxShadow: `0 0 6px ${URGENCY_DOT[row.urgency]}66` }}
                  />
                </div>

                {/* Name */}
                <div>
                  <p className="text-sm font-medium" style={{ color: C.text }}>{row.name}</p>
                  {row.nextReminder && (
                    <p className="text-[10px] mt-0.5 flex items-center gap-1" style={{ color: C.goldDim }}>
                      <Bell size={9} />
                      {new Date(row.nextReminder.remindAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </p>
                  )}
                </div>

                {/* Type */}
                <p className="text-xs" style={{ color: C.slate }}>{row.type}</p>

                {/* Days since */}
                <p className="text-sm font-semibold tabular-nums" style={{ color: URGENCY_DOT[row.urgency] }}>
                  {row.daysSince}d ago
                </p>

                {/* Last contact */}
                <p className="text-xs truncate" style={{ color: C.textDim }}>
                  {row.lastSummary
                    ? row.lastSummary.slice(0, 60) + (row.lastSummary.length > 60 ? '…' : '')
                    : 'No interaction recorded'}
                </p>

                {/* Actions */}
                <div className="flex items-center gap-2 justify-end">
                  <button
                    onClick={() => setReminderRow(row)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium transition-all hover:opacity-80"
                    style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.goldDim }}
                    title="Set reminder"
                  >
                    <Calendar size={12} />
                    Remind
                  </button>
                  <button
                    onClick={() => setDraftRow(row)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium transition-all hover:opacity-80"
                    style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
                    title="Draft message"
                  >
                    <MessageSquare size={12} />
                    Draft
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modals */}
      <AnimatePresence>
        {draftRow    && <DraftModal    row={draftRow}    onClose={() => setDraftRow(null)} />}
        {reminderRow && <ReminderModal row={reminderRow} defaultCategory={tab} onClose={() => setReminderRow(null)} onSaved={load} />}
      </AnimatePresence>
    </div>
  )
}
