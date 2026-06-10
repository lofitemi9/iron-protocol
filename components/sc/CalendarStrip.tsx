'use client'

import { useState, useEffect } from 'react'
import { Calendar, ExternalLink, Loader2 } from 'lucide-react'
import { motion } from 'framer-motion'

type CalEvent = {
  id: string
  title: string
  start: string | null
  end: string | null
  location?: string | null
  allDay: boolean
}

const C = {
  glass:    'rgba(255,255,255,0.035)',
  border:   'rgba(201,168,76,0.12)',
  gold:     '#C9A84C',
  goldDim:  'rgba(201,168,76,0.50)',
  blue:     '#60A5FA',
  text:     'rgba(226,232,240,0.92)',
  textDim:  'rgba(148,163,184,0.60)',
  textMuted:'rgba(100,116,139,0.45)',
}

function fmtWhen(ev: CalEvent): string {
  if (!ev.start) return ''
  const d = new Date(ev.start)
  if (ev.allDay) return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return d.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

/**
 * Upcoming Google Calendar events for the Today dashboard.
 * Uses the existing GET /api/google/status + GET /api/google/calendar?days=7.
 * Shows a connect prompt when Google isn't linked.
 */
export default function CalendarStrip() {
  const [loading, setLoading] = useState(true)
  const [connected, setConnected] = useState<boolean | null>(null)
  const [events, setEvents] = useState<CalEvent[]>([])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const status = await fetch('/api/google/status').then(r => r.json()).catch(() => ({ connected: false }))
        if (cancelled) return
        if (!status?.connected) { setConnected(false); setLoading(false); return }
        setConnected(true)
        const evs = await fetch('/api/google/calendar?days=7').then(r => r.ok ? r.json() : []).catch(() => [])
        if (cancelled) return
        setEvents(Array.isArray(evs) ? evs.filter((e: CalEvent) => e.start).slice(0, 5) : [])
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [])

  const card: React.CSSProperties = {
    background: C.glass, border: `1px solid ${C.border}`, backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
  }

  return (
    <div className="rounded-2xl p-4" style={card}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Calendar size={13} style={{ color: C.gold, opacity: 0.8 }} />
          <span className="text-[9px] font-bold tracking-[0.22em] uppercase" style={{ color: C.textMuted }}>Upcoming · 7 days</span>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-3" style={{ color: C.textDim }}>
          <Loader2 size={13} className="animate-spin" /> <span className="text-xs">Loading calendar…</span>
        </div>
      ) : connected === false ? (
        <a href="/settings" className="flex items-center gap-2 py-2 group">
          <span className="text-xs" style={{ color: C.textDim }}>Connect Google Calendar to see your week</span>
          <ExternalLink size={12} className="transition-transform group-hover:translate-x-0.5" style={{ color: C.goldDim }} />
        </a>
      ) : events.length === 0 ? (
        <p className="text-xs py-2" style={{ color: C.textDim }}>No events in the next 7 days.</p>
      ) : (
        <div className="space-y-1.5">
          {events.map((ev, i) => (
            <motion.div
              key={ev.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.05 + i * 0.05 }}
              className="flex items-center gap-3 py-1"
            >
              <span className="w-1 h-8 rounded-full flex-shrink-0" style={{ background: ev.allDay ? C.goldDim : C.blue }} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate" style={{ color: C.text }}>{ev.title || '(untitled)'}</p>
                <p className="text-[10px]" style={{ color: C.textDim }}>{fmtWhen(ev)}{ev.location ? ` · ${ev.location}` : ''}</p>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}
