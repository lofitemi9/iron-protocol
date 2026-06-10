'use client'

import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarClock, RefreshCw, ClipboardPaste, ExternalLink, Users } from 'lucide-react'
import Link from 'next/link'
import { SC as C } from '@/lib/sc-theme'
import LogMeetingModal from '@/components/sc/LogMeetingModal'

type Upcoming = { id: string; title: string; startTime: string; durationMin?: number; source: 'calendar'; joinUrl?: string }
type HistoryItem = { id: string; clientName: string; contactId: string | null; date: string; summary: string }
type MeetingsData = {
  upcoming: Upcoming[]
  history: HistoryItem[]
}

function fmtWhen(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const tomorrow = new Date(today.getTime() + 86400000)
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (sameDay(d, today)) return `Today · ${time}`
  if (sameDay(d, tomorrow)) return `Tomorrow · ${time}`
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · ${time}`
}

export default function ScMeetingsPage() {
  const [data, setData] = useState<MeetingsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [logOpen, setLogOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/sc/meetings/list')
      if (res.ok) setData(await res.json())
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { load() }, [load])

  return (
    <div className="min-h-screen space-y-5 pb-10 sc-page" style={{ color: C.text }}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <CalendarClock size={13} style={{ color: C.gold }} />
            <span className="text-[9px] font-bold tracking-[0.3em] uppercase" style={{ color: C.textMuted }}>
              Practice Schedule
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight" style={{ color: C.gold }}>Meetings</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setLogOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold tracking-wide transition-all hover:opacity-80"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            <ClipboardPaste size={13} /> Log Meeting
          </button>
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold tracking-wide transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: C.glass, border: `1px solid ${C.border}`, color: C.textDim }}
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Upcoming */}
      <div className="rounded-2xl overflow-hidden" style={{ background: C.glass, border: `1px solid ${C.border}`, backdropFilter: 'blur(16px)' }}>
        <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.border}` }}>
          <span className="text-[9px] font-bold tracking-[0.22em] uppercase" style={{ color: C.textMuted }}>Upcoming · from your calendar</span>
        </div>
        {loading ? (
          <div className="px-4 py-8 text-center text-xs" style={{ color: C.textDim }}>Loading…</div>
        ) : (data?.upcoming?.length ?? 0) === 0 ? (
          <div className="px-4 py-8 text-center text-xs" style={{ color: C.textDim }}>
            Nothing scheduled in the next two weeks.
          </div>
        ) : (
          <div>
            {data!.upcoming.map((m, i) => (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.04 }}
                className="flex items-center gap-3 px-4 py-3"
                style={{ borderTop: i > 0 ? `1px solid ${C.borderDim}` : undefined }}
              >
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
                >
                  <CalendarClock size={13} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate" style={{ color: C.text }}>{m.title}</p>
                  <p className="text-[10px]" style={{ color: C.textDim }}>
                    {fmtWhen(m.startTime)}{m.durationMin ? ` · ${m.durationMin} min` : ''}
                  </p>
                </div>
                {m.joinUrl && (
                  <a
                    href={m.joinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold flex-shrink-0 transition-all hover:opacity-80"
                    style={{ background: C.blueFaint, border: `1px solid ${C.border}`, color: C.blue }}
                  >
                    Join <ExternalLink size={10} />
                  </a>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* History */}
      <div className="rounded-2xl overflow-hidden" style={{ background: C.glass, border: `1px solid ${C.border}`, backdropFilter: 'blur(16px)' }}>
        <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.border}` }}>
          <span className="text-[9px] font-bold tracking-[0.22em] uppercase" style={{ color: C.textMuted }}>
            Logged meetings
          </span>
        </div>
        {loading ? (
          <div className="px-4 py-8 text-center text-xs" style={{ color: C.textDim }}>Loading…</div>
        ) : (data?.history?.length ?? 0) === 0 ? (
          <div className="px-4 py-8 text-center text-xs" style={{ color: C.textDim }}>
            No meetings logged yet — use Log Meeting to paste a meeting recap, or tell your assistant &ldquo;log this meeting&rdquo;.
          </div>
        ) : (
          <div>
            {data!.history.map((h, i) => (
              <div
                key={h.id}
                className="px-4 py-3 space-y-1"
                style={{ borderTop: i > 0 ? `1px solid ${C.borderDim}` : undefined }}
              >
                <div className="flex items-center justify-between gap-2">
                  {h.contactId ? (
                    <Link
                      href={`/sc/clients/${h.contactId}`}
                      className="flex items-center gap-1.5 text-sm font-semibold truncate transition-opacity hover:opacity-80"
                      style={{ color: C.gold }}
                    >
                      <Users size={12} /> {h.clientName}
                    </Link>
                  ) : (
                    <span className="flex items-center gap-1.5 text-sm font-semibold truncate" style={{ color: C.text }}>
                      <Users size={12} style={{ color: C.textDim }} /> {h.clientName}
                    </span>
                  )}
                  <span className="text-[10px] flex-shrink-0" style={{ color: C.textDim }}>
                    {new Date(h.date).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                  </span>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: C.textDim }}>{h.summary}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {logOpen && <LogMeetingModal onClose={() => { setLogOpen(false); load() }} />}
    </div>
  )
}
