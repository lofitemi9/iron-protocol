'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { X, Loader2, Trash2 } from 'lucide-react'

export type Goal = {
  id: string
  title: string
  description?: string | null
  horizon: string // 'mission' | 'goal' | 'milestone'
  status: string  // 'active' | 'paused' | 'done' | 'dropped'
  targetDate?: string | null
  tags?: string[]
}

const HORIZONS = ['mission', 'goal', 'milestone'] as const
const STATUSES = ['active', 'paused', 'done', 'dropped'] as const

const accent = 'var(--user-accent, #C9A84C)'
const fieldStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.10)',
  color: 'rgba(226,232,240,0.95)',
}

/**
 * Create/edit/delete a Goal. Wraps POST /api/goals, PATCH/DELETE /api/goals/[id].
 * Shared by the SC Today dashboard and the Tasks page. Dark-glass styling +
 * --user-accent so it fits both tenant themes.
 */
export default function GoalModal({
  goal,
  onClose,
  onSaved,
  onDeleted,
}: {
  goal?: Goal | null
  onClose: () => void
  onSaved: (goal: Goal) => void
  onDeleted?: (id: string) => void
}) {
  const editing = !!goal
  const [title, setTitle] = useState(goal?.title ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const [horizon, setHorizon] = useState(goal?.horizon ?? 'goal')
  const [status, setStatus] = useState(goal?.status ?? 'active')
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? '')
  const [tags, setTags] = useState((goal?.tags ?? []).join(', '))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const save = async () => {
    if (!title.trim()) { setError('Title is required.'); return }
    setSaving(true)
    setError('')
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      horizon,
      status,
      targetDate: targetDate || null,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
    }
    try {
      const res = editing
        ? await fetch(`/api/goals/${goal!.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        : await fetch('/api/goals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      if (!res.ok) { setError('Could not save — try again.'); setSaving(false); return }
      const saved = await res.json() as Goal
      onSaved(saved)
      onClose()
    } catch {
      setError('Connection error — try again.')
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!editing) return
    setSaving(true)
    try {
      await fetch(`/api/goals/${goal!.id}`, { method: 'DELETE' })
      onDeleted?.(goal!.id)
      onClose()
    } catch {
      setError('Could not delete — try again.')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }} />
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18 }}
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-md rounded-2xl p-5 space-y-4"
        style={{ background: 'rgba(8,12,24,0.97)', border: '1px solid rgba(255,255,255,0.10)', boxShadow: '0 25px 80px rgba(0,0,0,0.8)' }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-wide" style={{ color: accent }}>
            {editing ? 'Edit goal' : 'New goal'}
          </h2>
          <button onClick={onClose} className="opacity-60 hover:opacity-100 transition-opacity">
            <X size={16} style={{ color: 'rgba(226,232,240,0.9)' }} />
          </button>
        </div>

        <div className="space-y-3">
          <input
            autoFocus
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Goal title"
            className="w-full rounded-lg px-3 py-2 text-sm outline-none"
            style={fieldStyle}
          />
          <textarea
            value={description ?? ''}
            onChange={e => setDescription(e.target.value)}
            placeholder="Description (optional)"
            rows={2}
            className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none"
            style={fieldStyle}
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[9px] font-bold tracking-[0.2em] uppercase block mb-1" style={{ color: 'rgba(148,163,184,0.6)' }}>Horizon</span>
              <select value={horizon} onChange={e => setHorizon(e.target.value)} className="w-full rounded-lg px-2 py-2 text-sm outline-none capitalize" style={fieldStyle}>
                {HORIZONS.map(h => <option key={h} value={h} className="capitalize">{h}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-[9px] font-bold tracking-[0.2em] uppercase block mb-1" style={{ color: 'rgba(148,163,184,0.6)' }}>Target date</span>
              <input type="date" value={targetDate ?? ''} onChange={e => setTargetDate(e.target.value)} className="w-full rounded-lg px-2 py-2 text-sm outline-none" style={fieldStyle} />
            </label>
          </div>
          {editing && (
            <label className="block">
              <span className="text-[9px] font-bold tracking-[0.2em] uppercase block mb-1" style={{ color: 'rgba(148,163,184,0.6)' }}>Status</span>
              <select value={status} onChange={e => setStatus(e.target.value)} className="w-full rounded-lg px-2 py-2 text-sm outline-none capitalize" style={fieldStyle}>
                {STATUSES.map(s => <option key={s} value={s} className="capitalize">{s}</option>)}
              </select>
            </label>
          )}
          <input
            value={tags}
            onChange={e => setTags(e.target.value)}
            placeholder="Tags (comma separated)"
            className="w-full rounded-lg px-3 py-2 text-sm outline-none"
            style={fieldStyle}
          />
        </div>

        {error && <p className="text-[11px]" style={{ color: '#F87171' }}>{error}</p>}

        <div className="flex items-center justify-between gap-2 pt-1">
          {editing ? (
            <button
              onClick={remove}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-opacity hover:opacity-80 disabled:opacity-40"
              style={{ background: 'rgba(248,113,113,0.10)', border: '1px solid rgba(248,113,113,0.3)', color: '#F87171' }}
            >
              <Trash2 size={13} /> Delete
            </button>
          ) : <span />}
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-3 py-2 rounded-lg text-xs font-semibold transition-opacity hover:opacity-80" style={{ color: 'rgba(148,163,184,0.8)' }}>
              Cancel
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ background: accent, color: '#0a0e1a' }}
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : null}
              {editing ? 'Save' : 'Create'}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
