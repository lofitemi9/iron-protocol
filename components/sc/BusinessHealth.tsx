'use client'

import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDown, Users, DollarSign, ClipboardList, TrendingUp, Bell, Radio, Video } from 'lucide-react'
import { SC as C } from '@/lib/sc-theme'
import { CLIENT_STATUS_META } from '@/lib/sc/client-status'

type Analytics = {
  pipeline: Record<string, number>
  totalClients: number
  activeCount: number
  revenueEstimate: number
  newClientsLast30: number
  followupUrgency: { red: number; amber: number; green: number }
  content: { publishedThisMonth: number; publishedThisWeek: number }
  broadcastsSent: number
  intakesThisMonth: number
}

// Funnel stages shown in the pipeline bar — archived is excluded (out of pipeline)
const PIPELINE_KEYS = ['outreach', 'follow-up', 'active'] as const
const PIPELINE_CFG: Record<string, { label: string; color: string }> = {
  outreach:    { label: CLIENT_STATUS_META.outreach.label,     color: CLIENT_STATUS_META.outreach.dot },
  'follow-up': { label: CLIENT_STATUS_META['follow-up'].label, color: CLIENT_STATUS_META['follow-up'].dot },
  active:      { label: CLIENT_STATUS_META.active.label,       color: CLIENT_STATUS_META.active.dot },
}

// Animated count-up — eases to the target over ~700ms
function CountUp({ value, prefix = '', className, style }: { value: number; prefix?: string; className?: string; style?: React.CSSProperties }) {
  const [display, setDisplay] = useState(0)
  const raf = useRef<number | null>(null)

  useEffect(() => {
    const start = performance.now()
    const dur = 700
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(Math.round(value * eased))
      if (t < 1) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => { if (raf.current) cancelAnimationFrame(raf.current) }
  }, [value])

  return <span className={className} style={style}>{prefix}{display.toLocaleString('en-US')}</span>
}

function StatCard({ icon: Icon, label, value, prefix, accent, delay }: {
  icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }>
  label: string; value: number; prefix?: string; accent: string; delay: number
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.3 }}
      whileHover={{ y: -2 }}
      className="rounded-2xl p-4"
      style={{ background: C.surface, border: `1px solid ${C.border}` }}
    >
      <div className="flex items-center gap-1.5 mb-2">
        <Icon size={12} style={{ color: accent }} />
        <span className="text-[9px] font-bold tracking-[0.18em] uppercase" style={{ color: C.textDim }}>{label}</span>
      </div>
      <CountUp value={value} prefix={prefix} className="text-2xl font-bold tabular-nums" style={{ color: C.text }} />
    </motion.div>
  )
}

export default function BusinessHealth() {
  const [data, setData] = useState<Analytics | null>(null)
  const [open, setOpen] = useState(true)

  useEffect(() => {
    fetch('/api/sc/analytics').then(r => r.ok ? r.json() : null).then(d => { if (d?.pipeline) setData(d) }).catch(() => {})
  }, [])

  if (!data) return null

  const pipelineTotal = PIPELINE_KEYS.reduce((s, k) => s + (data.pipeline[k] ?? 0), 0) || 1
  const urgency = data.followupUrgency

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${C.border}` }}>
      {/* Header */}
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3 transition-colors hover:bg-white/[0.02]"
      >
        <div className="flex items-center gap-2">
          <TrendingUp size={13} style={{ color: C.gold }} />
          <span className="text-[10px] font-bold tracking-[0.25em] uppercase" style={{ color: C.goldDim }}>
            Business Health
          </span>
        </div>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown size={14} style={{ color: C.textDim }} />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-4">
              {/* Stat cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard icon={Users}         label="Signed Clients" value={data.activeCount}      accent="#34D399" delay={0} />
                <StatCard icon={DollarSign}    label="Est. MRR"       value={data.revenueEstimate}  prefix="$" accent={C.gold} delay={0.05} />
                <StatCard icon={Users}         label="Total Contacts" value={data.totalClients}     accent="#818CF8" delay={0.1} />
                <StatCard icon={ClipboardList} label="Intakes (mo)"   value={data.intakesThisMonth} accent="#60A5FA" delay={0.15} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Pipeline */}
                <div className="rounded-2xl p-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                  <p className="text-[9px] font-bold tracking-[0.18em] uppercase mb-3" style={{ color: C.textDim }}>Client Pipeline</p>
                  <div className="space-y-2.5">
                    {Object.entries(PIPELINE_CFG).map(([key, cfg]) => {
                      const count = data.pipeline[key] ?? 0
                      const pct = Math.round((count / pipelineTotal) * 100)
                      return (
                        <div key={key}>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] font-semibold" style={{ color: cfg.color }}>{cfg.label}</span>
                            <span className="text-[11px] tabular-nums" style={{ color: C.textDim }}>{count}</span>
                          </div>
                          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${pct}%` }}
                              transition={{ duration: 0.6, delay: 0.2, ease: 'easeOut' }}
                              className="h-full rounded-full"
                              style={{ background: cfg.color }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Follow-ups + content/broadcast minis */}
                <div className="space-y-3">
                  <div className="rounded-2xl p-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                    <p className="text-[9px] font-bold tracking-[0.18em] uppercase mb-2.5" style={{ color: C.textDim }}>Follow-up Urgency</p>
                    <div className="flex items-center gap-4">
                      {([['red', '#EF4444', '7+d'], ['amber', '#F59E0B', '4–6d'], ['green', '#22C55E', '1–3d']] as const).map(([key, color, label]) => (
                        <div key={key} className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ background: color, boxShadow: urgency[key] > 0 && key === 'red' ? `0 0 8px ${color}` : 'none' }} />
                          <span className="text-sm font-bold tabular-nums" style={{ color: C.text }}>{urgency[key]}</span>
                          <span className="text-[10px]" style={{ color: C.textDim }}>{label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl p-3.5" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                      <div className="flex items-center gap-1.5 mb-1">
                        <Video size={11} style={{ color: '#E1559C' }} />
                        <span className="text-[9px] font-bold tracking-wider uppercase" style={{ color: C.textDim }}>Content (wk)</span>
                      </div>
                      <CountUp value={data.content.publishedThisWeek} className="text-lg font-bold tabular-nums" style={{ color: C.text }} />
                    </div>
                    <div className="rounded-2xl p-3.5" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                      <div className="flex items-center gap-1.5 mb-1">
                        <Radio size={11} style={{ color: C.gold }} />
                        <span className="text-[9px] font-bold tracking-wider uppercase" style={{ color: C.textDim }}>Broadcasts</span>
                      </div>
                      <CountUp value={data.broadcastsSent} className="text-lg font-bold tabular-nums" style={{ color: C.text }} />
                    </div>
                  </div>
                </div>
              </div>

              {data.newClientsLast30 > 0 && (
                <p className="text-[10px] flex items-center gap-1.5" style={{ color: C.textDim }}>
                  <Bell size={10} style={{ color: C.gold }} />
                  {data.newClientsLast30} new contact{data.newClientsLast30 > 1 ? 's' : ''} in the last 30 days
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
