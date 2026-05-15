'use client'

import { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { format } from 'date-fns'
import {
  Flame, Droplets, Beef, Moon, TrendingUp, Target,
  CheckCircle2, Zap, ArrowRight,
  Smile, Battery, Pencil, Trash2, X, Check
} from 'lucide-react'
import JarvisOrb from '@/components/voice/JarvisOrb'
import { MarkdownLite } from '@/components/MarkdownLite'
import { AnimaStatCard, AnimaStatGrid } from '@/components/anima/AnimaStatCard'
import { SkeletonCard } from '@/components/ui/Skeleton'
import type { OrbStatus } from '@/components/voice/JarvisOrb'
import Card from '@/components/ui/Card'
import ProgressBar from '@/components/ui/ProgressBar'
import Badge from '@/components/ui/Badge'
import { getDailyQuote } from '@/lib/data/quotes'
import { formatCurrency, formatWater, pct } from '@/lib/utils'
import type { AppUser, Habit, HabitCategory, DailyLog, Task, Transaction, SavingsGoal } from '@/lib/types'

const fade = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.4 } } }
const container = { hidden: {}, show: { transition: { staggerChildren: 0.07 } } }

const HYDRATION_GOAL = 2000
const PROTEIN_GOAL = 160
const SLEEP_GOAL = 8

function getTimeOfDay(): string {
  const h = new Date().getHours()
  if (h < 5)  return 'Late night'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

function buildAlfredBriefing(
  user: AppUser | null,
  dailyLog: DailyLog | null,
  habitsToday: number,
  totalHabits: number,
  tasks: Task[]
): string {
  const h = new Date().getHours()
  const name = user?.name || 'Gentleman'
  const salutation = h < 5 ? `Still at it, ${name}`
    : h < 12 ? `Good morning, ${name}`
    : h < 17 ? `Good afternoon, ${name}`
    : `Good evening, ${name}`

  const streak = user?.streak || 0
  const score = user?.disciplineScore || 0
  const pending = tasks.filter(t => !t.completed).length
  const cleared = tasks.filter(t => t.completed).length

  const parts: string[] = [`${salutation}.`]

  if (streak > 7)
    parts.push(`${streak} days of unbroken discipline — a solid record.`)
  else if (streak > 0)
    parts.push(`You're ${streak} day${streak > 1 ? 's' : ''} into your current streak.`)

  if (totalHabits > 0) {
    if (habitsToday === totalHabits)
      parts.push(`All ${totalHabits} habits done today — good form.`)
    else
      parts.push(`${habitsToday} of ${totalHabits} habits done. ${totalHabits - habitsToday} still to go.`)
  }

  if (pending > 0)
    parts.push(`${pending} task${pending > 1 ? 's' : ''} still pending.`)
  else if (cleared > 0)
    parts.push(`All tasks cleared for the day.`)

  if (dailyLog?.sleepHours && dailyLog.sleepHours < 6)
    parts.push(`Sleep was short last night. Consider an earlier wind-down this evening.`)
  else if (dailyLog?.sleepHours && dailyLog.sleepHours >= 8)
    parts.push(`You're well-rested. Make use of it.`)

  if (parts.length < 3)
    parts.push(`Discipline score stands at ${score}. There is always room for progress.`)

  return parts.join(' ')
}

// ── Corner bracket decorations ───────────────────────────────
function CornerBrackets({ size = 12, opacity = 0.18 }: { size?: number; opacity?: number }) {
  const s = `${size}px`
  const style = {
    position: 'absolute' as const,
    width: s,
    height: s,
    borderColor: `rgba(200,160,72,${opacity})`,
    borderStyle: 'solid' as const,
  }
  return (
    <>
      <div style={{ ...style, top: 0, left: 0, borderWidth: '1px 0 0 1px' }} />
      <div style={{ ...style, top: 0, right: 0, borderWidth: '1px 1px 0 0' }} />
      <div style={{ ...style, bottom: 0, left: 0, borderWidth: '0 0 1px 1px' }} />
      <div style={{ ...style, bottom: 0, right: 0, borderWidth: '0 1px 1px 0' }} />
    </>
  )
}

// ── Blinking dot ─────────────────────────────────────────────
function BlinkDot({ color = '#C8A048', size = 6 }: { color?: string; size?: number }) {
  return (
    <motion.span
      animate={{ opacity: [1, 0.2, 1] }}
      transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: '50%',
        background: color,
        flexShrink: 0,
      }}
    />
  )
}

export default function Dashboard() {
  const router = useRouter()
  const [user, setUser] = useState<AppUser | null>(null)
  const [dailyLog, setDailyLog] = useState<DailyLog | null>(null)
  const [habits, setHabits] = useState<Habit[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([])
  const [quote] = useState(getDailyQuote)
  const [time, setTime] = useState(new Date())
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null)
  const [scoreOpen, setScoreOpen] = useState(false)
  const [editForm, setEditForm] = useState({ name: '', icon: '', category: '', targetDaysPerWeek: 7 })
  const [dailyBrief, setDailyBrief] = useState<{ content: string; type: string } | null>(null)
  const [orbStatus, setOrbStatus] = useState<OrbStatus>('idle')
  const [recentEvents, setRecentEvents] = useState<{ id: string; text: string; time: string }[]>([])
  const [loading, setLoading] = useState(true)
  const ttsAnalyserRef = useRef<AnalyserNode | null>(null)
  const micAnalyserRef = useRef<AnalyserNode | null>(null)

  const today = format(new Date(), 'yyyy-MM-dd')

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 30000)
    return () => clearInterval(t)
  }, [])

  const loadData = useCallback(async () => {
    try {
      const [u, log, h, t, tx, sg, briefs] = await Promise.all([
        fetch('/api/user').then(r => r.json()),
        fetch(`/api/daily?date=${today}`).then(r => r.json()),
        fetch('/api/habits').then(r => r.json()),
        fetch(`/api/tasks?date=${today}`).then(r => r.json()),
        fetch('/api/finance/transactions?limit=30').then(r => r.json()),
        fetch('/api/finance/savings').then(r => r.json()),
        fetch(`/api/daily-brief?date=${today}`).then(r => r.json()).catch(() => []),
      ])
      setUser(u)
      setDailyLog(log)
      setHabits(Array.isArray(h) ? h : [])
      setTasks(Array.isArray(t) ? t : [])
      setTransactions(Array.isArray(tx) ? tx : [])
      setSavingsGoals(Array.isArray(sg) ? sg : [])
      if (Array.isArray(briefs) && briefs.length > 0) setDailyBrief(briefs[0])
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }, [today])

  useEffect(() => { loadData() }, [loadData])

  // Redirect non-Temi users to their own home
  useEffect(() => {
    fetch('/api/user/config')
      .then(r => r.ok ? r.json() : null)
      .then((cfg: { templateId?: string } | null) => {
        if (cfg?.templateId && cfg.templateId !== 'iron_protocol') {
          router.replace('/sc/today')
        }
      })
      .catch(() => {})
  }, [router])

  // Reflect voice session status on the Orb
  useEffect(() => {
    const onActive = () => setOrbStatus('recording')
    const onIdle   = () => setOrbStatus('idle')
    window.addEventListener('alfred:active', onActive)
    window.addEventListener('alfred:idle',   onIdle)
    return () => {
      window.removeEventListener('alfred:active', onActive)
      window.removeEventListener('alfred:idle',   onIdle)
    }
  }, [])

  // SSE — collect proactive dispatches for display in the card (VoiceLogger speaks them)
  useEffect(() => {
    let es: EventSource | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    const connect = () => {
      try {
        es = new EventSource('/api/alfred/stream')
        es.onmessage = (e) => {
          try {
            const p = JSON.parse(e.data) as { id?: string; text?: string }
            if (!p?.text) return
            setRecentEvents(prev =>
              [{ id: p.id ?? Date.now().toString(), text: p.text!, time: format(new Date(), 'HH:mm') }, ...prev].slice(0, 5)
            )
          } catch { /* malformed */ }
        }
        es.onerror = () => { es?.close(); es = null; retryTimer = setTimeout(connect, 15000) }
      } catch { /* SSE not supported */ }
    }
    connect()
    return () => { es?.close(); if (retryTimer) clearTimeout(retryTimer) }
  }, [])

  const startEditHabit = (habit: Habit) => {
    setEditingHabitId(habit.id)
    setEditForm({ name: habit.name, icon: habit.icon, category: habit.category, targetDaysPerWeek: habit.targetDaysPerWeek })
  }

  const saveHabit = async (id: string) => {
    setHabits(prev => prev.map(h => h.id === id ? { ...h, ...editForm, category: editForm.category as HabitCategory } : h))
    setEditingHabitId(null)
    await fetch('/api/habits', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...editForm }),
    })
  }

  const deleteHabit = async (id: string) => {
    setHabits(prev => prev.filter(h => h.id !== id))
    setEditingHabitId(null)
    await fetch(`/api/habits?id=${id}`, { method: 'DELETE' })
  }

  const toggleHabit = async (habit: Habit) => {
    const done = habit.completedDates.includes(today)
    const updated = done
      ? habit.completedDates.filter(d => d !== today)
      : [...habit.completedDates, today]
    setHabits(prev => prev.map(h => h.id === habit.id ? { ...h, completedDates: updated } : h))
    await fetch('/api/habits', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: habit.id, completedDates: updated }),
    })
  }

  const toggleTask = async (task: Task) => {
    const updated = { ...task, completed: !task.completed }
    setTasks(prev => prev.map(t => t.id === task.id ? updated : t))
    await fetch('/api/tasks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: task.id, completed: !task.completed }),
    })
  }

  const updateLog = async (field: string, value: number) => {
    const clamped = Math.max(0, value)
    const updated = { ...dailyLog, [field]: clamped, date: today }
    setDailyLog(updated as DailyLog)
    await fetch('/api/daily', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    })
  }

  const habitsToday   = habits.filter(h => h.completedDates.includes(today)).length
  const monthKey      = format(new Date(), 'yyyy-MM')
  const monthExpenses = transactions.filter(t => t.type === 'expense' && t.date.startsWith(monthKey)).reduce((s, t) => s + t.amount, 0)
  const monthIncome   = transactions.filter(t => t.type === 'income'  && t.date.startsWith(monthKey)).reduce((s, t) => s + t.amount, 0)
  const net           = monthIncome - monthExpenses
  const alfredBriefing = buildAlfredBriefing(user, dailyLog, habitsToday, habits.length, tasks)

  const habitSparkline = useMemo(() =>
    Array.from({ length: 7 }, (_, i) => {
      const d = format(new Date(Date.now() - (6 - i) * 86400000), 'yyyy-MM-dd')
      return habits.filter(h => h.completedDates.includes(d)).length
    }),
  [habits])

  const vitals = [
    { label: 'MOOD',    sublabel: undefined,       icon: Smile,    field: 'mood',             val: dailyLog?.mood || 0,             max: 10,           step: 1,   display: `${dailyLog?.mood || 0}`,              unit: '/10', color: '#C8A048' },
    { label: 'SLEEP',   sublabel: 'last night',    icon: Moon,     field: 'sleepHours',       val: dailyLog?.sleepHours || 0,       max: SLEEP_GOAL,   step: 0.5, display: `${dailyLog?.sleepHours || 0}`,         unit: 'h',   color: '#7A8898' },
    { label: 'WATER',   sublabel: undefined,       icon: Droplets, field: 'hydrationGlasses', val: dailyLog?.hydrationGlasses || 0, max: HYDRATION_GOAL, step: 250, display: formatWater(dailyLog?.hydrationGlasses || 0), unit: '', color: '#5A90B0' },
    { label: 'PROTEIN', sublabel: undefined,       icon: Beef,     field: 'proteinGrams',     val: dailyLog?.proteinGrams || 0,     max: PROTEIN_GOAL, step: 10,  display: `${dailyLog?.proteinGrams || 0}`,        unit: 'g',   color: '#6A8AAA' },
    { label: 'ENERGY',  sublabel: undefined,       icon: Battery,  field: 'energy',           val: dailyLog?.energy || 0,           max: 10,           step: 2,   display: `${dailyLog?.energy || 0}`,              unit: '/10', color: '#C8A048' },
  ]

  // Ticker items
  const tickerText = `DISCIPLINE: ${user?.disciplineScore || 0}/1000  ·  STREAK: ${user?.streak || 0} DAYS  ·  HABITS: ${habitsToday}/${habits.length}  ·  TASKS: ${tasks.filter(t => !t.completed).length} PENDING  ·  NET: ${formatCurrency(net)} THIS MONTH`
  // Duplicate for seamless loop
  const tickerContent = `${tickerText}          ${tickerText}`

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard />
        <SkeletonCard className="min-h-[180px]" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SkeletonCard className="min-h-[240px]" /><SkeletonCard className="min-h-[240px]" />
        </div>
      </div>
    )
  }

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-4">

      {/* ── SYSTEM STATUS BAR ──────────────────────────────────── */}
      <motion.div variants={fade}>
        <div
          className="flex items-center gap-3 px-4 py-2 rounded-full"
          style={{
            background: 'rgba(8,12,28,0.80)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(200,160,72,0.14)',
            boxShadow: '0 2px 20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.03)',
          }}
        >
          <BlinkDot color="#00ff88" size={6} />
          <span
            className="font-brand tracking-[0.28em] text-xs"
            style={{ color: '#C8A048' }}
          >
            ■ ANIMA OS · {format(time, 'd MMM yyyy').toUpperCase()}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-[9px] font-bold tracking-[0.2em]" style={{ color: 'rgba(200,160,72,0.35)' }}>
              v2.4.1
            </span>
          </div>
        </div>
      </motion.div>

      {/* ── HERO ─────────────────────────────────────────────── */}
      <motion.div variants={fade}>
        <div
          className="relative overflow-hidden rounded-2xl"
          style={{
            background: 'rgba(8,12,28,0.88)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            border: '1px solid rgba(200,160,72,0.16)',
            boxShadow: '0 20px 80px rgba(0,0,0,0.85), inset 0 1px 0 rgba(255,255,255,0.03), 0 0 80px rgba(200,160,72,0.04)',
          }}
        >
          {/* Corner bracket decorations — large for hero */}
          <CornerBrackets size={12} opacity={0.30} />

          {/* Background grid lines */}
          <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{
            backgroundImage: 'linear-gradient(rgba(200,160,72,1) 1px, transparent 1px), linear-gradient(90deg, rgba(200,160,72,1) 1px, transparent 1px)',
            backgroundSize: '60px 60px',
          }} />

          {/* Amber corner glow */}
          <div className="absolute bottom-0 left-0 w-80 h-60 pointer-events-none" style={{
            background: 'radial-gradient(ellipse at 0% 100%, rgba(200,160,72,0.08) 0%, transparent 60%)',
          }} />

          {/* Scan line animation */}
          <motion.div
            className="absolute left-0 right-0 pointer-events-none"
            style={{
              height: 1,
              background: 'rgba(200,160,72,1)',
              opacity: 0.04,
              top: 0,
            }}
            animate={{ y: ['0%', '100%'] }}
            transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
          />

          <div className="relative p-6 md:p-10">
            {/* 3-col grid: greeting | orb | date  — stacks vertically on mobile */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] md:items-center gap-5 md:gap-8">

              {/* Col 1: Greeting */}
              <div>
                <p
                  className="font-brand text-sm tracking-[0.35em] mb-3"
                  style={{ color: 'rgba(200,160,72,0.55)' }}
                >
                  {getTimeOfDay()},
                </p>
                <div className="leading-none">
                  <span
                    className="font-brand block"
                    style={{
                      fontSize: 'clamp(3rem, 8vw, 7rem)',
                      color: '#E8EEF8',
                      textShadow: '0 2px 0 rgba(0,0,0,0.6), 0 0 40px rgba(200,160,72,0.08)',
                      letterSpacing: '0.05em',
                    }}
                  >
                    {(user?.name || 'TEMI').toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-4 flex-wrap">
                  <Badge variant="gold"><Flame size={10} /> {user?.streak || 0}-DAY STREAK</Badge>
                  <Badge variant="terracotta">LV.{user?.level || 1}</Badge>
                </div>
              </div>

              {/* Col 2: JarvisOrb — centred both axes, visible on all screens */}
              <div className="flex flex-col items-center gap-3 py-4 md:py-0">
                <div className="relative flex items-center justify-center">
                  {/* Outer ambient ring */}
                  <motion.div
                    className="absolute rounded-full pointer-events-none"
                    animate={{ scale: [1, 1.14, 1], opacity: [0.18, 0.04, 0.18] }}
                    transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ inset: -22, border: '1px solid rgba(200,160,72,0.4)', borderRadius: '50%' }}
                  />
                  <JarvisOrb
                    status={orbStatus}
                    mode="quick"
                    micAnalyserRef={micAnalyserRef}
                    ttsAnalyserRef={ttsAnalyserRef}
                    size={96}
                  />
                </div>
                <p className="text-[9px] font-mono tracking-[0.28em] uppercase" style={{ color: 'rgba(200,160,72,0.32)' }}>
                  {orbStatus === 'idle' ? 'STANDBY'
                    : orbStatus === 'speaking' ? 'SPEAKING'
                    : orbStatus === 'recording' ? 'RECORDING'
                    : orbStatus === 'thinking' ? 'PROCESSING'
                    : 'ACTIVE'}
                </p>
              </div>

              {/* Col 3: Date + Time */}
              <div className="md:text-right flex flex-col gap-1">
                <p className="font-brand text-lg tracking-[0.25em]" style={{ color: 'rgba(130,160,200,0.55)' }}>
                  {format(time, 'EEEE').toUpperCase()}
                </p>
                <p className="font-brand text-3xl tracking-wider" style={{ color: '#E8EEF8' }}>
                  {format(time, 'd MMMM yyyy').toUpperCase()}
                </p>
                <p className="font-brand text-xl tracking-[0.35em]" style={{ color: 'rgba(200,160,72,0.55)' }}>
                  {format(time, 'HH:mm')}
                </p>

                {/* Discipline bar */}
                <div className="mt-4 md:min-w-[200px]">
                  <button
                    className="w-full text-left"
                    onClick={() => setScoreOpen(p => !p)}
                  >
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="text-[9px] font-bold tracking-[0.2em]" style={{ color: 'rgba(200,160,72,0.55)' }}>DISCIPLINE</span>
                      <span className="font-brand text-sm" style={{ color: '#C8A048', textShadow: '0 0 10px rgba(200,160,72,0.4)' }}>
                        {user?.disciplineScore || 0} <span style={{ color: 'rgba(200,160,72,0.4)' }}>/ 1000</span>
                      </span>
                    </div>
                    <ProgressBar value={user?.disciplineScore || 0} max={1000} color="var(--color-gold)" height={4} />
                  </button>

                  <AnimatePresence>
                    {scoreOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-3 space-y-1.5 text-left">
                          {[
                            { label: 'Habits', max: 350, note: `${habitsToday}/${habits.length} today` },
                            { label: 'Tasks', max: 200, note: `${tasks.filter(t => t.completed).length}/${tasks.length} today` },
                            { label: 'Workouts', max: 150, note: '10pts/session, cap 15' },
                            { label: 'Sleep ≥7h', max: 100, note: `${dailyLog?.sleepHours || 0}h logged` },
                            { label: 'Protein ≥120g', max: 100, note: `${dailyLog?.proteinGrams || 0}g logged` },
                            { label: 'Streak bonus', max: 100, note: `${user?.streak || 0} days × 3` },
                          ].map(row => (
                            <div key={row.label} className="flex items-center justify-between gap-3">
                              <span className="text-[10px] font-semibold tracking-wide" style={{ color: 'rgba(130,160,200,0.6)', minWidth: 80 }}>{row.label}</span>
                              <span className="text-[10px]" style={{ color: 'rgba(130,160,200,0.4)' }}>{row.note}</span>
                              <span className="text-[10px] font-bold" style={{ color: 'rgba(200,160,72,0.55)' }}>{row.max}pts</span>
                            </div>
                          ))}
                          <p className="text-[9px] pt-1" style={{ color: 'rgba(130,160,200,0.3)', borderTop: '1px solid rgba(200,160,72,0.08)' }}>30-day rolling average</p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            {/* Alfred status strip in hero */}
            <div
              className="flex items-center gap-2 mt-4 mb-2 px-3 py-1.5 rounded-lg w-fit"
              style={{
                background: 'rgba(200,160,72,0.04)',
                border: '1px solid rgba(200,160,72,0.10)',
              }}
            >
              <BlinkDot color="#C8A048" size={5} />
              <span className="font-brand text-[10px] tracking-[0.25em]" style={{ color: 'rgba(200,160,72,0.6)' }}>
                ANIMA · ■ STANDING BY
              </span>
            </div>

            {/* Quote */}
            <div className="mt-4 pt-5" style={{ borderTop: '1px solid rgba(200,160,72,0.10)' }}>
              <blockquote
                className="font-display italic text-base md:text-lg leading-relaxed"
                style={{ color: '#96AECA', fontWeight: 600 }}
              >
                &quot;{quote.text}&quot;
              </blockquote>
              <p className="text-[10px] font-bold tracking-[0.2em] mt-2" style={{ color: 'rgba(200,160,72,0.45)' }}>
                — {quote.author.toUpperCase()}
              </p>
            </div>
          </div>
        </div>
      </motion.div>

      {/* ── VITALS STRIP ──────────────────────────────────────── */}
      <motion.div variants={fade} className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {vitals.map(({ label, sublabel, icon: Icon, field, val, max, step, display, unit, color }, i) => (
          <div
            key={field}
            className={`rounded-2xl p-3 md:p-4 flex flex-col gap-2 relative${i === vitals.length - 1 ? ' col-span-2 md:col-span-1' : ''}`}
            style={{
              background: 'rgba(8,12,28,0.82)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              border: '1px solid rgba(200,160,72,0.10)',
              boxShadow: `inset 0 0 20px rgba(8,12,28,0.04)`,
            }}
          >
            {/* Pulsing online dot — top right */}
            <motion.div
              className="absolute top-2.5 right-2.5"
              animate={{ opacity: [1, 0.3, 1] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                width: 4,
                height: 4,
                borderRadius: '50%',
                background: '#00ff88',
              }}
            />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Icon size={12} style={{ color, opacity: 0.8 }} />
                <div>
                  <span
                    className="text-[10px] font-bold tracking-[0.2em]"
                    style={{ color: 'rgba(130,160,200,0.6)' }}
                  >
                    {label}
                  </span>
                  {sublabel && <p className="text-[8px] tracking-wider leading-none mt-0.5" style={{ color: 'rgba(130,160,200,0.35)' }}>{sublabel}</p>}
                </div>
              </div>
            </div>
            <div className="flex items-baseline gap-1">
              <span
                className="font-brand text-2xl leading-none"
                style={{
                  color: '#E8EEF8',
                  textShadow: `0 0 12px ${color}`,
                }}
              >
                {display}
              </span>
              {unit && <span className="font-bold text-[10px]" style={{ color: 'rgba(200,160,72,0.5)' }}>{unit}</span>}
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.min(100, (val / max) * 100)}%`, background: color }} />
            </div>
            <div className="flex gap-1.5 justify-end">
              <button
                onClick={() => updateLog(field, val - step)}
                className="w-6 h-6 rounded text-sm font-bold flex items-center justify-center transition-all"
                style={{ background: 'rgba(200,160,72,0.06)', color: 'rgba(200,160,72,0.55)', border: '1px solid rgba(200,160,72,0.12)' }}
              >−</button>
              <button
                onClick={() => updateLog(field, val + step)}
                className="w-6 h-6 rounded text-sm font-bold flex items-center justify-center transition-all"
                style={{ background: 'rgba(200,160,72,0.16)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.28)' }}
              >+</button>
            </div>
          </div>
        ))}
      </motion.div>

      {/* ── TICKER STRIP ──────────────────────────────────────── */}
      <motion.div variants={fade}>
        <div
          className="overflow-hidden rounded-xl"
          style={{
            background: 'rgba(8,12,28,0.75)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            border: '1px solid rgba(200,160,72,0.10)',
            padding: '7px 0',
          }}
        >
          <motion.div
            className="flex whitespace-nowrap"
            animate={{ x: ['0%', '-50%'] }}
            transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
          >
            {[tickerContent, tickerContent].map((txt, idx) => (
              <span
                key={idx}
                className="font-brand text-[11px] tracking-widest pr-16 flex-shrink-0"
                style={{ color: 'rgba(200,160,72,0.45)' }}
              >
                {txt}
              </span>
            ))}
          </motion.div>
        </div>
      </motion.div>

      {/* ── STAT ROW ──────────────────────────────────────────── */}
      <motion.div variants={fade}>
        <AnimaStatGrid cols={4}>
          <AnimaStatCard
            index={0}
            variant="amber"
            label="Discipline Score"
            value={user?.disciplineScore || 0}
            sublabel={`Level ${user?.level || 1} · 30-day rolling`}
            icon={Zap}
          />
          <AnimaStatCard
            index={1}
            label="Streak"
            value={`${user?.streak || 0} days`}
            sublabel={
              (user?.streak || 0) > 14 ? 'Exceptional consistency'
              : (user?.streak || 0) > 6 ? 'Solid run — keep going'
              : (user?.streak || 0) > 0 ? 'Building momentum'
              : 'Start your streak today'
            }
            icon={Flame}
            trend={(user?.streak || 0) > 0 ? { delta: user!.streak, unit: 'd', direction: 'up', label: 'current' } : undefined}
          />
          <AnimaStatCard
            index={2}
            label="Habits Today"
            value={habits.length > 0 ? `${habitsToday} / ${habits.length}` : '—'}
            sublabel={habits.length > 0 ? `${Math.round((habitsToday / habits.length) * 100)}% complete` : 'No habits set yet'}
            icon={CheckCircle2}
            sparkline={habits.length > 0 ? habitSparkline : undefined}
            trend={habits.length > 0 ? {
              delta: Math.round((habitsToday / habits.length) * 100),
              unit: '%',
              direction: habitsToday === habits.length ? 'up' : habitsToday > 0 ? 'neutral' : 'down',
              label: 'done',
            } : undefined}
          />
          <AnimaStatCard
            index={3}
            label="Monthly Net"
            value={formatCurrency(net)}
            sublabel={`Income ${formatCurrency(monthIncome)} · Spent ${formatCurrency(monthExpenses)}`}
            icon={TrendingUp}
            accent={net >= 0 ? '#C8A048' : 'rgba(130,160,200,0.75)'}
          />
        </AnimaStatGrid>
      </motion.div>

      {/* ── MISSION STATUS + OPERATIONS ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Mission Status — Habits */}
        <motion.div variants={fade}>
          <Card className="h-full">
            <div className="relative">
              <CornerBrackets size={8} opacity={0.18} />
              <div className="flex items-center justify-between mb-4 px-0.5">
                <div>
                  <p className="font-brand text-xl tracking-wider" style={{ color: '#E8EEF8' }}>
                    Habits
                  </p>
                </div>
                <div
                  className="px-3 py-1 rounded-lg text-xs font-bold tracking-wider"
                  style={{
                    background: habitsToday === habits.length && habits.length > 0 ? 'rgba(90,104,120,0.15)' : 'rgba(200,160,72,0.10)',
                    color: habitsToday === habits.length && habits.length > 0 ? '#7A8898' : '#C8A048',
                    border: `1px solid ${habitsToday === habits.length && habits.length > 0 ? 'rgba(90,104,120,0.25)' : 'rgba(200,160,72,0.22)'}`,
                  }}
                >
                  {habitsToday}/{habits.length} DONE
                </div>
              </div>

              <div className="space-y-1.5">
                {habits.length === 0 && (
                  <p className="text-sm py-4 text-center" style={{ color: 'rgba(130,160,200,0.5)' }}>
                    No habits set yet. <a href="/wellness" className="underline" style={{ color: '#C8A048' }}>Add one →</a>
                  </p>
                )}
                {habits.map(habit => {
                  const done = habit.completedDates.includes(today)
                  const isEditing = editingHabitId === habit.id

                  if (isEditing) {
                    return (
                      <div
                        key={habit.id}
                        className="rounded-xl px-3 py-2.5 space-y-2"
                        style={{ background: 'rgba(200,160,72,0.06)', border: '1px solid rgba(200,160,72,0.20)' }}
                      >
                        <div className="flex gap-2">
                          <input
                            value={editForm.icon}
                            onChange={e => setEditForm(p => ({ ...p, icon: e.target.value }))}
                            className="w-10 text-center rounded-lg px-1 py-1 text-base"
                            style={{ background: 'rgba(8,12,28,0.5)', border: '1px solid rgba(200,160,72,0.20)', color: '#E8EEF8' }}
                            maxLength={2}
                          />
                          <input
                            value={editForm.name}
                            onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))}
                            className="flex-1 rounded-lg px-2 py-1 text-sm font-semibold"
                            style={{ background: 'rgba(8,12,28,0.5)', border: '1px solid rgba(200,160,72,0.20)', color: '#E8EEF8' }}
                          />
                        </div>
                        <div className="flex gap-2 items-center">
                          <select
                            value={editForm.category}
                            onChange={e => setEditForm(p => ({ ...p, category: e.target.value }))}
                            className="flex-1 text-xs rounded-lg px-2 py-1.5"
                            style={{ background: 'rgba(8,12,28,0.5)', border: '1px solid rgba(200,160,72,0.15)', color: '#96AECA' }}
                          >
                            {['fitness','health','mental','finance','learning','discipline','social','entrepreneurship'].map(c => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                          <select
                            value={editForm.targetDaysPerWeek}
                            onChange={e => setEditForm(p => ({ ...p, targetDaysPerWeek: parseInt(e.target.value) }))}
                            className="text-xs rounded-lg px-2 py-1.5 w-20"
                            style={{ background: 'rgba(8,12,28,0.5)', border: '1px solid rgba(200,160,72,0.15)', color: '#96AECA' }}
                          >
                            {[1,2,3,4,5,6,7].map(n => <option key={n} value={n}>{n}×/wk</option>)}
                          </select>
                          <button onClick={() => saveHabit(habit.id)} className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: 'rgba(90,160,100,0.15)', border: '1px solid rgba(90,160,100,0.3)', color: '#6A9A6A' }}>
                            <Check size={13} />
                          </button>
                          <button onClick={() => deleteHabit(habit.id)} className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: 'rgba(200,90,90,0.12)', border: '1px solid rgba(200,90,90,0.25)', color: '#C86070' }}>
                            <Trash2 size={13} />
                          </button>
                          <button onClick={() => setEditingHabitId(null)} className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: 'rgba(130,160,200,0.08)', border: '1px solid rgba(130,160,200,0.15)', color: 'rgba(130,160,200,0.5)' }}>
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    )
                  }

                  return (
                    <div
                      key={habit.id}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all group"
                      style={{
                        background: done ? 'rgba(90,104,120,0.08)' : 'rgba(200,160,72,0.04)',
                        border: done ? '1px solid rgba(90,104,120,0.15)' : '1px solid rgba(200,160,72,0.08)',
                      }}
                    >
                      <button onClick={() => toggleHabit(habit)} className="flex items-center gap-3 flex-1 text-left">
                        <div
                          className="w-5 h-5 rounded flex items-center justify-center flex-shrink-0 transition-all"
                          style={{
                            background: done ? 'rgba(90,104,120,0.20)' : 'transparent',
                            border: done ? '1px solid rgba(90,104,120,0.35)' : '1px solid rgba(200,160,72,0.25)',
                          }}
                        >
                          {done && <CheckCircle2 size={12} style={{ color: '#7A8898' }} />}
                        </div>
                        <span className="text-base mr-1">{habit.icon}</span>
                        <span
                          className="flex-1 text-sm font-semibold tracking-wide"
                          style={{ color: done ? 'rgba(130,160,200,0.4)' : '#96AECA', textDecoration: done ? 'line-through' : 'none' }}
                        >
                          {habit.name.toUpperCase()}
                        </span>
                      </button>
                      <button
                        onClick={() => startEditHabit(habit)}
                        className="opacity-0 group-hover:opacity-100 transition-all p-1 rounded flex-shrink-0"
                        style={{ color: 'rgba(200,160,72,0.45)' }}
                      >
                        <Pencil size={12} />
                      </button>
                      {!done && (
                        <div className="w-1.5 h-1.5 rounded-full flex-shrink-0 group-hover:hidden" style={{ background: 'rgba(200,160,72,0.5)' }} />
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </Card>
        </motion.div>

        {/* Operations — Tasks */}
        <motion.div variants={fade}>
          <Card className="h-full">
            <div className="relative">
              <CornerBrackets size={8} opacity={0.18} />
              <div className="flex items-center justify-between mb-4 px-0.5">
                <div>
                  <p className="font-brand text-xl tracking-wider" style={{ color: '#E8EEF8' }}>
                    Tasks
                  </p>
                </div>
                <div
                  className="px-3 py-1 rounded-lg text-xs font-bold tracking-wider"
                  style={{
                    background: 'rgba(200,160,72,0.08)',
                    color: 'rgba(200,160,72,0.7)',
                    border: '1px solid rgba(200,160,72,0.18)',
                  }}
                >
                  {tasks.filter(t => t.completed).length}/{tasks.length} CLEARED
                </div>
              </div>

              <div className="space-y-1.5">
                {tasks.length === 0 && (
                  <p className="text-sm py-4 text-center" style={{ color: 'rgba(130,160,200,0.5)' }}>
                    No tasks today. <a href="/tasks" className="underline" style={{ color: '#C8A048' }}>Add one →</a>
                  </p>
                )}
                {tasks.slice(0, 6).map(task => {
                  const priorityColor = task.priority === 'critical' ? '#C86070'
                    : task.priority === 'high' ? '#C8A048'
                    : task.priority === 'medium' ? '#6A8AAA'
                    : 'rgba(130,160,200,0.5)'
                  return (
                    <button
                      key={task.id}
                      onClick={() => toggleTask(task)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all"
                      style={{
                        background: task.completed ? 'rgba(90,104,120,0.06)' : 'rgba(200,160,72,0.04)',
                        border: task.completed ? '1px solid rgba(90,104,120,0.12)' : '1px solid rgba(200,160,72,0.08)',
                      }}
                    >
                      <div
                        className="w-5 h-5 rounded flex items-center justify-center flex-shrink-0"
                        style={{
                          background: task.completed ? 'rgba(90,104,120,0.18)' : 'transparent',
                          border: task.completed ? '1px solid rgba(90,104,120,0.30)' : `1px solid ${priorityColor}`,
                        }}
                      >
                        {task.completed && <CheckCircle2 size={12} style={{ color: '#7A8898' }} />}
                      </div>
                      <span
                        className="flex-1 text-sm font-semibold tracking-wide"
                        style={{ color: task.completed ? 'rgba(130,160,200,0.4)' : '#96AECA', textDecoration: task.completed ? 'line-through' : 'none' }}
                      >
                        {task.title}
                      </span>
                      <span
                        className="text-[9px] font-bold tracking-wider px-2 py-0.5 rounded flex-shrink-0"
                        style={{ color: priorityColor, background: `${priorityColor}18`, border: `1px solid ${priorityColor}30` }}
                      >
                        {task.priority?.toUpperCase()}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </Card>
        </motion.div>
      </div>

      {/* ── Finances + Anima briefing ─────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Field Intel — Finance */}
        <motion.div variants={fade}>
          <Card variant="espresso" className="h-full">
            <div className="relative">
              <CornerBrackets size={8} opacity={0.18} />
              <div className="mb-4 flex items-center gap-2 px-0.5">
                <BlinkDot color="#C8A048" size={5} />
                <p className="font-brand text-xl tracking-wider" style={{ color: '#E8EEF8' }}>■ Finances</p>
              </div>

              <div className="grid grid-cols-3 gap-3 mb-4">
                {[
                  { label: 'INCOME', val: monthIncome,   icon: TrendingUp, color: '#6A8AAA' },
                  { label: 'SPENT',  val: monthExpenses, icon: Target,     color: '#C8A048' },
                  { label: 'NET',    val: net,            icon: Zap,        color: net >= 0 ? '#6A8A7A' : '#C86070' },
                ].map(({ label, val, icon: Icon, color }) => (
                  <div
                    key={label}
                    className="rounded-xl p-3 text-center"
                    style={{ background: `${color}10`, border: `1px solid ${color}22` }}
                  >
                    <Icon size={13} style={{ color, margin: '0 auto 6px' }} />
                    <p className="text-[8px] font-bold tracking-[0.2em] mb-1" style={{ color }}>{label}</p>
                    <p className="font-brand text-base leading-none" style={{ color: '#E8EEF8' }}>{formatCurrency(Math.abs(val))}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                {savingsGoals.slice(0, 2).map(goal => (
                  <div key={goal.id}>
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="text-xs font-semibold" style={{ color: '#96AECA' }}>{goal.icon} {goal.name}</span>
                      <span className="text-xs font-bold" style={{ color: '#C8A048' }}>{pct(goal.currentAmount, goal.targetAmount)}%</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${pct(goal.currentAmount, goal.targetAmount)}%`, background: '#C8A048' }} />
                    </div>
                    <div className="flex justify-between mt-1">
                      <span className="text-[9px]" style={{ color: 'rgba(130,160,200,0.5)' }}>{formatCurrency(goal.currentAmount)}</span>
                      <span className="text-[9px]" style={{ color: 'rgba(130,160,200,0.5)' }}>{formatCurrency(goal.targetAmount)}</span>
                    </div>
                  </div>
                ))}
                {savingsGoals.length === 0 && (
                  <p className="text-xs text-center py-2" style={{ color: 'rgba(130,160,200,0.45)' }}>
                    No savings goals. <a href="/finance" className="underline" style={{ color: '#C8A048' }}>Set one →</a>
                  </p>
                )}
              </div>
            </div>
          </Card>
        </motion.div>

        {/* Alfred Dispatch */}
        <motion.div variants={fade}>
          <Card className="h-full flex flex-col" style={{ border: '1px solid rgba(200,160,72,0.18)' }}>
            <div className="relative flex flex-col h-full">
              <CornerBrackets size={8} opacity={0.18} />

              {/* Anima Header */}
              <div className="flex items-center gap-3 mb-5 px-0.5">
                <JarvisOrb
                  status={orbStatus}
                  mode="quick"
                  micAnalyserRef={micAnalyserRef}
                  ttsAnalyserRef={ttsAnalyserRef}
                  size={40}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <BlinkDot color="#C8A048" size={5} />
                    <p className="font-brand text-lg tracking-[0.2em]" style={{ color: '#C8A048', textShadow: '0 0 12px rgba(200,160,72,0.35)' }}>
                      ■ Anima
                    </p>
                  </div>
                  <p className="text-[10px] font-semibold tracking-[0.15em]" style={{ color: 'rgba(130,160,200,0.45)' }}>
                    Voice assistant · standing by
                  </p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full animate-amber-pulse" style={{ background: '#C8A048' }} />
                  <span className="text-[8px] font-bold tracking-wider" style={{ color: 'rgba(200,160,72,0.45)' }}>ONLINE</span>
                </div>
              </div>

              {/* Alfred Speech */}
              <div
                className="flex-1 rounded-xl p-4"
                style={{
                  background: 'rgba(200,160,72,0.04)',
                  border: '1px solid rgba(200,160,72,0.10)',
                }}
              >
                {dailyBrief && (
                  <p className="text-[9px] font-bold tracking-[0.18em] mb-2" style={{ color: dailyBrief.type === 'evening' ? 'rgba(100,130,180,0.55)' : 'rgba(200,160,72,0.45)' }}>
                    {dailyBrief.type === 'morning' ? 'MORNING BRIEFING' : 'EVENING CLOSE'}
                  </p>
                )}
                <div className="font-mono text-xs leading-relaxed font-medium" style={{ color: '#96AECA' }}>
                  <MarkdownLite text={dailyBrief?.content || alfredBriefing} />
                </div>

                {/* Live dispatches from proactive engine */}
                {recentEvents.length > 0 && (
                  <div className="mt-3 pt-3 space-y-1.5" style={{ borderTop: '1px solid rgba(200,160,72,0.08)' }}>
                    <p className="text-[8px] font-bold tracking-[0.2em]" style={{ color: 'rgba(200,160,72,0.35)' }}>RECENT DISPATCHES</p>
                    {recentEvents.slice(0, 3).map(ev => (
                      <p key={ev.id} className="text-[10px] leading-snug" style={{ color: 'rgba(150,174,202,0.75)' }}>
                        <span className="font-mono opacity-40 mr-1.5">{ev.time}</span>{ev.text}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Link to full chat */}
              <a
                href="/coach"
                className="mt-4 flex items-center justify-end gap-1.5 text-[10px] font-bold tracking-[0.2em] transition-all hover:opacity-80"
                style={{ color: 'rgba(200,160,72,0.65)' }}
              >
                SPEAK WITH ANIMA <ArrowRight size={11} />
              </a>
            </div>
          </Card>
        </motion.div>
      </div>

    </motion.div>
  )
}
