'use client'

import { useEffect, useState, useMemo, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subDays } from 'date-fns'
import {
  Plus, CheckCircle2, Circle, Trash2, Timer, Trophy, Target,
  Download, CalendarDays, AlertCircle, ChevronRight, Layers,
  Flag, TrendingUp, Zap, BarChart2, ChevronDown, Sparkles, Edit2,
} from 'lucide-react'
import {
  PieChart, Pie, Cell, ResponsiveContainer, Tooltip,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import { Input, Textarea } from '@/components/ui/Input'
import type { Task, TaskCategory, TaskPriority, TaskType } from '@/lib/types'
import { SkeletonCard } from '@/components/ui/Skeleton'
import GoalModal from '@/components/goals/GoalModal'

const container = { hidden: {}, show: { transition: { staggerChildren: 0.035 } } }
const item = { hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0, transition: { duration: 0.18 } } }

const CATEGORIES: TaskCategory[] = ['fitness', 'finance', 'mental', 'discipline', 'learning', 'social', 'career', 'health', 'entrepreneurship']
const TASK_TAGS = ['goals', 'finance', 'health', 'work', 'ideas', 'stress', 'personal', 'entrepreneurship']
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'critical']
const TYPES: TaskType[] = ['daily', 'weekly', 'monthly', 'mission']

type Tab = 'today' | 'week' | 'month' | 'goals'
type GoalHorizon = 'mission' | 'goal' | 'milestone'
type GoalStatus = 'active' | 'paused' | 'done' | 'dropped'
interface Goal {
  id: string; title: string; horizon: GoalHorizon; status: GoalStatus
  targetDate?: string; parentId?: string; description?: string
  children?: Goal[]; _count?: { tasks: number; children: number }
}

const PRI_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  low:      { bg: 'rgba(120,140,160,0.10)', text: 'rgba(120,140,160,0.7)', border: 'rgba(120,140,160,0.2)' },
  medium:   { bg: 'rgba(200,160,72,0.10)',  text: 'rgba(200,160,72,0.85)',  border: 'rgba(200,160,72,0.25)' },
  high:     { bg: 'rgba(220,120,60,0.12)',  text: 'rgba(220,120,60,0.9)',   border: 'rgba(220,120,60,0.3)' },
  critical: { bg: 'rgba(200,60,80,0.12)',   text: 'rgba(200,60,80,0.9)',    border: 'rgba(200,60,80,0.3)' },
}

const CAT_CHART_COLORS = [
  '#C8A048','#6A8AAA','#7A6AAA','#5ABF8A','#D47840',
  '#8A7060','#6A9A8A','#AA7A6A','#8A9ACA',
]

const HORIZON_STYLE: Record<GoalHorizon, { label: string; color: string; bg: string; border: string; icon: typeof Flag }> = {
  mission:   { label: 'Mission',   color: '#C8A048', bg: 'rgba(200,160,72,0.08)',  border: 'rgba(200,160,72,0.2)',  icon: Sparkles },
  goal:      { label: 'Goal',      color: '#6A8AAA', bg: 'rgba(106,138,170,0.08)', border: 'rgba(106,138,170,0.2)', icon: Target },
  milestone: { label: 'Milestone', color: '#5ABF8A', bg: 'rgba(90,191,138,0.08)',  border: 'rgba(90,191,138,0.2)',  icon: Flag },
}

const bizSlug = (name: string) => name.toLowerCase().replace(/\s+/g, '-').slice(0, 20)

export default function TasksPage() {
  const [allTasks, setAllTasks] = useState<Task[]>([])
  const [goals, setGoals] = useState<Goal[]>([])
  const [bizMap, setBizMap] = useState<Record<string, { name: string; emoji: string }>>({})
  const [loading, setLoading] = useState(true)
  const [aiName, setAiName] = useState('Anima')
  const [tab, setTab] = useState<Tab>('today')
  const [catFilter, setCatFilter] = useState<TaskCategory | 'all'>('all')
  const [addOpen, setAddOpen] = useState(false)
  const [timerRunning, setTimerRunning] = useState(false)
  const [timerSecs, setTimerSecs] = useState(25 * 60)
  const [expandedGoal, setExpandedGoal] = useState<string | null>(null)
  const [googleConnected, setGoogleConnected] = useState(false)
  const [goalModal, setGoalModal] = useState<{ open: boolean; goal: Goal | null }>({ open: false, goal: null })
  const [form, setForm] = useState({
    title: '', description: '',
    category: 'discipline' as TaskCategory,
    priority: 'medium' as TaskPriority,
    estimatedMinutes: '',
    tags: [] as string[],
    businessId: null as string | null,
    addToCalendar: false,
    calendarDate: format(new Date(), 'yyyy-MM-dd'),
    calendarStartTime: '', calendarEndTime: '',
  })

  const [editTask, setEditTask] = useState<Task | null>(null)
  const [editForm, setEditForm] = useState({
    title: '', description: '',
    category: 'discipline' as TaskCategory,
    priority: 'medium' as TaskPriority,
    type: 'daily' as TaskType,
    date: '',
    estimatedMinutes: '',
    tags: [] as string[],
    businessId: null as string | null,
  })

  const today = format(new Date(), 'yyyy-MM-dd')
  const weekStart = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')
  const weekEnd   = format(endOfWeek(new Date(),   { weekStartsOn: 1 }), 'yyyy-MM-dd')
  const monthStart = format(startOfMonth(new Date()), 'yyyy-MM-dd')
  const monthEnd   = format(endOfMonth(new Date()),   'yyyy-MM-dd')

  const loadAll = useCallback(async () => {
    setLoading(true)
    const [tasksRes, goalsRes, googleRes, bizRes] = await Promise.all([
      fetch('/api/tasks?limit=500&all=true'),
      fetch('/api/goals?status=active'),
      fetch('/api/google/status'),
      fetch('/api/businesses'),
    ])
    const [tasksData, goalsData, googleData, bizData] = await Promise.all([
      tasksRes.json(), goalsRes.json(), googleRes.json().catch(() => ({})), bizRes.json().catch(() => []),
    ])
    setAllTasks(Array.isArray(tasksData) ? tasksData : [])
    setGoals(Array.isArray(goalsData) ? goalsData : [])
    setGoogleConnected(!!googleData?.connected)
    if (Array.isArray(bizData)) {
      const map: Record<string, { name: string; emoji: string }> = {}
      bizData.forEach((b: { id: string; name: string; emoji: string }) => { map[b.id] = { name: b.name, emoji: b.emoji } })
      setBizMap(map)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    loadAll()
    fetch('/api/user/config').then(r => r.ok ? r.json() : null).then(d => { if (d?.aiName) setAiName(d.aiName) }).catch(() => {})
  }, [loadAll])

  const refetchGoals = useCallback(async () => {
    const g = await fetch('/api/goals?status=active').then(r => r.json()).catch(() => [])
    setGoals(Array.isArray(g) ? g : [])
  }, [])

  useEffect(() => {
    if (!timerRunning) return
    const t = setInterval(() => setTimerSecs(s => { if (s <= 0) { setTimerRunning(false); return 25 * 60 } return s - 1 }), 1000)
    return () => clearInterval(t)
  }, [timerRunning])

  // Tab-scoped visible tasks
  const scopedTasks = useMemo(() => {
    let tasks = allTasks
    if (catFilter !== 'all') tasks = tasks.filter(t => t.category === catFilter)
    if (tab === 'today') {
      return tasks.filter(t =>
        (t.date === today || (t.date < today && !t.completed)) && t.type !== 'weekly' && t.type !== 'monthly' && t.type !== 'mission'
      )
    }
    if (tab === 'week') return tasks.filter(t => t.date >= weekStart && t.date <= weekEnd)
    if (tab === 'month') return tasks.filter(t => t.date >= monthStart && t.date <= monthEnd)
    return tasks // goals tab shows all
  }, [allTasks, tab, catFilter, today, weekStart, weekEnd, monthStart, monthEnd])

  const pending = useMemo(() =>
    scopedTasks.filter(t => !t.completed).sort((a, b) => {
      const aOver = a.date < today; const bOver = b.date < today
      if (aOver !== bOver) return aOver ? 1 : -1
      return a.date < b.date ? -1 : 1
    }),
  [scopedTasks, today])

  const completed = useMemo(() => scopedTasks.filter(t => t.completed), [scopedTasks])
  const overdueCount = useMemo(() => allTasks.filter(t => !t.completed && t.date < today).length, [allTasks, today])

  // 7-day sparkline data
  const weekTrend = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = format(subDays(new Date(), 6 - i), 'yyyy-MM-dd')
      const dayLabel = format(subDays(new Date(), 6 - i), 'EEE')
      const done = allTasks.filter(t => t.completed && t.completedAt && t.completedAt.slice(0, 10) === d).length
      const total = allTasks.filter(t => t.date === d).length
      return { day: dayLabel, done, total }
    })
  }, [allTasks])

  // Category breakdown
  const catData = useMemo(() => {
    const counts = CATEGORIES.map(cat => ({
      name: cat,
      pending: allTasks.filter(t => t.category === cat && !t.completed).length,
      done: allTasks.filter(t => t.category === cat && t.completed).length,
    })).filter(c => c.pending + c.done > 0)
    return counts
  }, [allTasks])

  // Completion ring data
  const todayTasks = allTasks.filter(t => t.date === today)
  const todayDone  = todayTasks.filter(t => t.completed).length
  const ringData = todayTasks.length > 0
    ? [{ name: 'done', value: todayDone }, { name: 'left', value: Math.max(0, todayTasks.length - todayDone) }]
    : [{ name: 'empty', value: 1 }]
  const ringPct = todayTasks.length > 0 ? Math.round((todayDone / todayTasks.length) * 100) : 0

  // Goal progress — tasks linked to each goal
  const goalProgress = useMemo(() => {
    return goals.map(g => {
      const linked = allTasks.filter(t => (t as Task & { goalId?: string }).goalId === g.id)
      const done = linked.filter(t => t.completed).length
      return { ...g, linked: linked.length, done, pct: linked.length > 0 ? Math.round((done / linked.length) * 100) : 0 }
    })
  }, [goals, allTasks])

  const addTask = async () => {
    if (!form.title.trim()) return
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: form.title, description: form.description, category: form.category,
        priority: form.priority, estimatedMinutes: form.estimatedMinutes ? parseInt(form.estimatedMinutes) : null,
        tags: form.tags, businessId: form.businessId || null,
        date: today, type: 'daily', completed: false, recurring: false,
        addToCalendar: form.addToCalendar, calendarDate: form.calendarDate,
        calendarStartTime: form.calendarStartTime || null, calendarEndTime: form.calendarEndTime || null,
      }),
    })
    const task = await res.json()
    setAllTasks(p => [task, ...p])
    setForm({ title: '', description: '', category: 'discipline', priority: 'medium', estimatedMinutes: '', tags: [], businessId: null, addToCalendar: false, calendarDate: today, calendarStartTime: '', calendarEndTime: '' })
    setAddOpen(false)
  }

  const toggleTask = async (task: Task) => {
    setAllTasks(p => p.map(t => t.id === task.id ? { ...t, completed: !t.completed } : t))
    await fetch('/api/tasks', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: task.id, completed: !task.completed }),
    })
  }

  const deleteTask = async (id: string) => {
    setAllTasks(p => p.filter(t => t.id !== id))
    await fetch(`/api/tasks?id=${id}`, { method: 'DELETE' })
  }

  const openEdit = (task: Task) => {
    setEditTask(task)
    setEditForm({
      title: task.title,
      description: task.description || '',
      category: task.category,
      priority: task.priority,
      type: task.type,
      date: task.date,
      estimatedMinutes: task.estimatedMinutes ? String(task.estimatedMinutes) : '',
      tags: Array.isArray(task.tags) ? [...task.tags] : [],
      businessId: task.businessId || null,
    })
  }

  const saveEdit = async () => {
    if (!editTask || !editForm.title.trim()) return
    const patch = {
      id: editTask.id,
      title: editForm.title.trim(),
      description: editForm.description || null,
      category: editForm.category,
      priority: editForm.priority,
      type: editForm.type,
      date: editForm.date,
      estimatedMinutes: editForm.estimatedMinutes ? parseInt(editForm.estimatedMinutes) : null,
      tags: editForm.tags,
      businessId: editForm.businessId,
    }
    const res = await fetch('/api/tasks', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    const updated = await res.json()
    setAllTasks(p => p.map(t => t.id === editTask.id ? { ...t, ...updated } : t))
    setEditTask(null)
  }

  // Clean up old unstructured curriculum tasks (no goalId, title contains 'Week', category='goals' tag)
  const cleanupOldCurriculum = async () => {
    const stale = allTasks.filter(t =>
      !(t as Task & { goalId?: string }).goalId &&
      /week \d+/i.test(t.title) &&
      (t.tags?.includes('goals') || t.category === 'learning')
    )
    await Promise.all(stale.map(t => fetch(`/api/tasks?id=${t.id}`, { method: 'DELETE' })))
    setAllTasks(p => p.filter(t => !stale.some(s => s.id === t.id)))
  }

  const exportCSV = () => {
    const rows = [
      ['Title', 'Category', 'Priority', 'Type', 'Status', 'Date'],
      ...allTasks.map(t => [`"${t.title.replace(/"/g, '""')}"`, t.category, t.priority, t.type, t.completed ? 'Done' : 'Pending', t.date]),
    ]
    const blob = new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob); const a = document.createElement('a')
    a.href = url; a.download = `tasks-${today}.csv`; a.click(); URL.revokeObjectURL(url)
  }

  const timerMin = Math.floor(timerSecs / 60).toString().padStart(2, '0')
  const timerSec = (timerSecs % 60).toString().padStart(2, '0')
  const timerPct = ((25 * 60 - timerSecs) / (25 * 60)) * 100

  if (loading) return (
    <div className="space-y-6">
      <SkeletonCard /><div className="grid grid-cols-1 md:grid-cols-3 gap-4"><SkeletonCard /><SkeletonCard /><SkeletonCard /></div><SkeletonCard className="min-h-[280px]" />
    </div>
  )

  return (
    <div className="space-y-6 pb-12">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-title text-3xl">Tasks</h1>
          <p className="text-espresso-muted text-sm mt-1">
            <span className="font-medium">{format(new Date(), 'EEEE, MMMM d')}</span>
            {' · '}
            {overdueCount > 0 && <span className="text-rose font-medium">{overdueCount} overdue · </span>}
            {allTasks.filter(t => !t.completed).length} pending · {allTasks.filter(t => t.completed).length} done
          </p>
        </div>
        <div className="flex gap-2 flex-wrap justify-end">
          <Button variant="ghost" size="sm" onClick={cleanupOldCurriculum} title="Remove unlinked old curriculum tasks">
            <Zap size={13} /> Clean
          </Button>
          <Button variant="secondary" size="sm" onClick={exportCSV}><Download size={13} /> Export</Button>
          <Button size="sm" onClick={() => setAddOpen(true)}><Plus size={14} /> Add Task</Button>
        </div>
      </div>

      {/* ── Charts Row ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* Completion ring + Pomodoro */}
        <Card className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold">Today's Progress</p>
              <p className="text-2xl font-bold mt-0.5" style={{ color: ringPct === 100 ? '#5ABF8A' : '#C8A048' }}>{ringPct}%</p>
              <p className="text-xs text-espresso-muted">{todayDone} / {todayTasks.length} tasks</p>
            </div>
            <div style={{ width: 72, height: 72, position: 'relative' }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={ringData} innerRadius={26} outerRadius={34} startAngle={90} endAngle={-270} dataKey="value" strokeWidth={0}>
                    <Cell fill={ringPct === 100 ? '#5ABF8A' : '#C8A048'} />
                    <Cell fill="rgba(255,255,255,0.06)" />
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'rgba(200,200,200,0.6)' }}>{ringPct}%</span>
              </div>
            </div>
          </div>

          {/* Pomodoro */}
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '0.75rem' }}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold">Deep Work</p>
              <span className="font-mono text-lg font-bold" style={{ color: timerRunning ? '#C8A048' : 'rgba(200,200,200,0.5)' }}>{timerMin}:{timerSec}</span>
            </div>
            {/* Progress bar */}
            <div className="w-full rounded-full h-1 mb-2" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <motion.div className="h-1 rounded-full" style={{ background: 'linear-gradient(90deg, #C8A048, #E8C060)', width: `${timerPct}%` }} animate={{ width: `${timerPct}%` }} transition={{ duration: 0.5 }} />
            </div>
            <div className="flex gap-2">
              <Button variant={timerRunning ? 'ghost' : 'primary'} size="sm" onClick={() => setTimerRunning(r => !r)}>
                {timerRunning ? 'Pause' : 'Focus'}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => { setTimerRunning(false); setTimerSecs(25 * 60) }}>Reset</Button>
            </div>
          </div>
        </Card>

        {/* Category breakdown */}
        <Card>
          <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold mb-3">By Category</p>
          {catData.length > 0 ? (
            <div className="space-y-2">
              {catData.slice(0, 6).map((c, i) => {
                const total = c.pending + c.done
                const pct = Math.round((c.done / total) * 100)
                return (
                  <div key={c.name}>
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-[11px] capitalize text-espresso-muted font-medium">{c.name}</span>
                      <span className="text-[10px] tabular-nums" style={{ color: CAT_CHART_COLORS[i % CAT_CHART_COLORS.length] }}>{c.done}/{total}</span>
                    </div>
                    <div className="h-1.5 rounded-full" style={{ background: 'rgba(255,255,255,0.05)' }}>
                      <div className="h-1.5 rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: CAT_CHART_COLORS[i % CAT_CHART_COLORS.length] }} />
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-espresso-muted text-center py-4">No tasks yet</p>
          )}
        </Card>

        {/* 7-day trend */}
        <Card>
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp size={13} style={{ color: '#6A8AAA' }} />
            <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold">7-Day Completion</p>
          </div>
          <ResponsiveContainer width="100%" height={100}>
            <BarChart data={weekTrend} barSize={14} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="day" tick={{ fontSize: 9, fill: 'rgba(200,200,200,0.4)', fontFamily: 'monospace' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 9, fill: 'rgba(200,200,200,0.3)' }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{ background: 'rgba(20,20,28,0.95)', border: '1px solid rgba(200,160,72,0.2)', borderRadius: 8, fontSize: 11 }}
                labelStyle={{ color: '#C8A048' }}
                cursor={{ fill: 'rgba(255,255,255,0.03)' }}
              />
              <Bar dataKey="done" name="Completed" fill="#C8A048" radius={[3,3,0,0]} />
              <Bar dataKey="total" name="Total" fill="rgba(200,160,72,0.12)" radius={[3,3,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* ── Active Goals Progress ──────────────────────────────────────────── */}
      <Card>
          <div className="flex items-center gap-2 mb-4">
            <Layers size={14} style={{ color: '#C8A048' }} />
            <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold">Active Goals</p>
            <span className="text-[9px] px-1.5 py-0.5 rounded-full font-mono" style={{ background: 'rgba(200,160,72,0.1)', color: '#C8A048' }}>{goalProgress.length}</span>
            <button
              onClick={() => setGoalModal({ open: true, goal: null })}
              className="ml-auto flex items-center gap-1 text-[10px] font-semibold transition-opacity hover:opacity-80"
              style={{ color: '#C8A048' }}
            >
              <Plus size={12} /> Add Goal
            </button>
          </div>
          <div className="space-y-2">
            {goalProgress.map(g => {
              const hs = HORIZON_STYLE[g.horizon]
              const HIcon = hs.icon
              return (
                <div key={g.id} className="group">
                  <div className="flex items-center gap-1">
                  <button
                    onClick={() => setExpandedGoal(expandedGoal === g.id ? null : g.id)}
                    className="flex-1 min-w-0 flex items-center gap-3 p-2.5 rounded-xl transition-all text-left"
                    style={{ background: expandedGoal === g.id ? hs.bg : 'transparent' }}
                  >
                    <div className="flex-shrink-0 w-6 h-6 rounded-lg flex items-center justify-center" style={{ background: hs.bg, border: `1px solid ${hs.border}` }}>
                      <HIcon size={11} style={{ color: hs.color }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-medium truncate" style={{ color: 'rgba(220,220,230,0.85)' }}>{g.title}</span>
                        <span className="text-[8px] uppercase tracking-wider px-1 py-0.5 rounded flex-shrink-0" style={{ background: hs.bg, color: hs.color, border: `1px solid ${hs.border}` }}>{hs.label}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1 rounded-full" style={{ background: 'rgba(255,255,255,0.06)' }}>
                          <div className="h-1 rounded-full transition-all duration-700" style={{ width: `${g.pct}%`, background: hs.color }} />
                        </div>
                        <span className="text-[9px] tabular-nums flex-shrink-0" style={{ color: 'rgba(200,200,200,0.4)' }}>{g.done}/{g.linked}</span>
                      </div>
                    </div>
                    {g.targetDate && (
                      <span className="text-[9px] text-espresso-muted flex-shrink-0 hidden md:block">{g.targetDate}</span>
                    )}
                    <ChevronDown size={12} className="flex-shrink-0 transition-transform" style={{ color: 'rgba(200,200,200,0.3)', transform: expandedGoal === g.id ? 'rotate(180deg)' : '' }} />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); const full = goals.find(x => x.id === g.id) ?? null; setGoalModal({ open: true, goal: full }) }}
                    className="flex-shrink-0 p-2 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Edit goal"
                  >
                    <Edit2 size={12} style={{ color: 'rgba(200,160,72,0.7)' }} />
                  </button>
                  </div>
                  <AnimatePresence>
                    {expandedGoal === g.id && g.children && g.children.length > 0 && (
                      <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="pl-9 space-y-1 mt-1">
                        {g.children.map(child => {
                          const cs = HORIZON_STYLE[child.horizon as GoalHorizon] ?? HORIZON_STYLE.milestone
                          const CIcon = cs.icon
                          return (
                            <div key={child.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg" style={{ background: 'rgba(255,255,255,0.02)' }}>
                              <CIcon size={10} style={{ color: cs.color }} />
                              <span className="text-xs" style={{ color: 'rgba(180,180,200,0.7)' }}>{child.title}</span>
                              {child.targetDate && <span className="text-[9px] ml-auto" style={{ color: 'rgba(160,160,180,0.4)' }}>{child.targetDate}</span>}
                            </div>
                          )
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </div>
          {goalProgress.length === 0 && !loading && (
            <button
              onClick={() => setGoalModal({ open: true, goal: null })}
              className="w-full text-left text-xs py-2 px-2 rounded-lg transition-colors hover:bg-white/[0.03]"
              style={{ color: 'rgba(200,200,200,0.5)' }}
            >
              No active goals yet — tap to add your first →
            </button>
          )}
        </Card>

      {/* ── Tabs ───────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex gap-0.5 p-1 rounded-xl" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}>
          {([
            { key: 'today', label: 'Today', count: allTasks.filter(t => !t.completed && (t.date === today || t.date < today)).length },
            { key: 'week',  label: 'This Week', count: allTasks.filter(t => t.date >= weekStart && t.date <= weekEnd && !t.completed).length },
            { key: 'month', label: 'Month',     count: allTasks.filter(t => t.date >= monthStart && t.date <= monthEnd && !t.completed).length },
            { key: 'goals', label: 'Goals',     count: goalProgress.length },
          ] as { key: Tab; label: string; count: number }[]).map(({ key, label, count }) => (
            <button key={key} onClick={() => setTab(key)}
              className="relative px-4 py-1.5 rounded-lg text-xs font-semibold transition-all"
              style={{
                background: tab === key ? 'rgba(200,160,72,0.15)' : 'transparent',
                color: tab === key ? '#C8A048' : 'rgba(180,180,200,0.5)',
                border: tab === key ? '1px solid rgba(200,160,72,0.25)' : '1px solid transparent',
              }}>
              {label}
              {count > 0 && (
                <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded-full tabular-nums" style={{ background: tab === key ? 'rgba(200,160,72,0.2)' : 'rgba(255,255,255,0.06)', color: tab === key ? '#C8A048' : 'rgba(180,180,200,0.4)' }}>
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Category filter pills */}
        <div className="flex gap-1.5 flex-wrap">
          <button onClick={() => setCatFilter('all')}
            className="text-[10px] px-2.5 py-1 rounded-full font-semibold transition-all"
            style={{ background: catFilter === 'all' ? 'rgba(200,160,72,0.15)' : 'rgba(255,255,255,0.03)', color: catFilter === 'all' ? '#C8A048' : 'rgba(160,160,180,0.5)', border: catFilter === 'all' ? '1px solid rgba(200,160,72,0.25)' : '1px solid rgba(255,255,255,0.06)' }}>
            All
          </button>
          {CATEGORIES.map(cat => (
            <button key={cat} onClick={() => setCatFilter(cat)}
              className="text-[10px] px-2.5 py-1 rounded-full font-semibold capitalize transition-all"
              style={{ background: catFilter === cat ? 'rgba(200,160,72,0.15)' : 'rgba(255,255,255,0.03)', color: catFilter === cat ? '#C8A048' : 'rgba(160,160,180,0.5)', border: catFilter === cat ? '1px solid rgba(200,160,72,0.25)' : '1px solid rgba(255,255,255,0.06)' }}>
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* ── Goals tree view ────────────────────────────────────────────────── */}
      {tab === 'goals' && (
        <div className="space-y-3">
          {(['mission', 'goal', 'milestone'] as GoalHorizon[]).map(horizon => {
            const hs = HORIZON_STYLE[horizon]
            const HIcon = hs.icon
            const tierGoals = goalProgress.filter(g => g.horizon === horizon)
            if (!tierGoals.length) return null
            return (
              <div key={horizon}>
                <p className="text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: hs.color }}>{hs.label}s</p>
                <div className="space-y-2">
                  {tierGoals.map(g => (
                    <motion.div key={g.id} variants={item} className="p-4 rounded-2xl" style={{ background: hs.bg, border: `1px solid ${hs.border}` }}>
                      <div className="flex items-start gap-3">
                        <div className="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5" style={{ background: 'rgba(255,255,255,0.05)', border: `1px solid ${hs.border}` }}>
                          <HIcon size={13} style={{ color: hs.color }} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold" style={{ color: 'rgba(230,230,240,0.9)' }}>{g.title}</p>
                          {g.description && <p className="text-xs mt-0.5" style={{ color: 'rgba(160,160,180,0.6)' }}>{g.description}</p>}
                          {g.linked > 0 && (
                            <div className="flex items-center gap-2 mt-2">
                              <div className="flex-1 h-1.5 rounded-full" style={{ background: 'rgba(255,255,255,0.06)' }}>
                                <div className="h-1.5 rounded-full transition-all" style={{ width: `${g.pct}%`, background: hs.color }} />
                              </div>
                              <span className="text-[10px] tabular-nums" style={{ color: hs.color }}>{g.pct}%</span>
                              <span className="text-[9px]" style={{ color: 'rgba(160,160,180,0.4)' }}>{g.done}/{g.linked} tasks</span>
                            </div>
                          )}
                        </div>
                        {g.targetDate && (
                          <div className="text-right flex-shrink-0">
                            <p className="text-[9px] font-mono" style={{ color: 'rgba(160,160,180,0.4)' }}>due</p>
                            <p className="text-[10px] font-semibold" style={{ color: hs.color }}>{g.targetDate}</p>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            )
          })}
          {goalProgress.length === 0 && (
            <div className="text-center py-12" style={{ color: 'rgba(160,160,180,0.4)' }}>
              <Layers size={32} className="mx-auto mb-3 opacity-30" />
              <p className="text-sm">No active goals. Ask {aiName} to set one up.</p>
            </div>
          )}
        </div>
      )}

      {/* ── Task list (today / week / month) ───────────────────────────────── */}
      {tab !== 'goals' && (
        <motion.div variants={container} initial="hidden" animate="show" className="space-y-5">

          {/* Pending */}
          <div className="space-y-2">
            {tab === 'today' && (
              <div className="flex items-center justify-between mb-2">
                <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold">
                  {tab === 'today' ? `Pending — ${format(new Date(), 'EEE, MMM d')}` : 'Open'}
                </p>
                {overdueCount > 0 && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full" style={{ background: 'rgba(200,60,80,0.1)', color: 'rgba(200,96,112,0.8)', border: '1px solid rgba(200,60,80,0.15)' }}>
                    {overdueCount} rolled over
                  </span>
                )}
              </div>
            )}
            <AnimatePresence>
              {pending.map(task => <TaskRow key={task.id} task={task} today={today} onToggle={toggleTask} onDelete={deleteTask} onEdit={openEdit} biz={task.businessId ? bizMap[task.businessId] : undefined} />)}
            </AnimatePresence>
            {pending.length === 0 && (
              <div className="text-center py-12" style={{ color: 'rgba(160,160,180,0.3)' }}>
                <Trophy size={36} className="mx-auto mb-3 opacity-40" style={{ color: '#C8A048' }} />
                <p className="text-sm font-semibold" style={{ color: 'rgba(200,160,72,0.6)' }}>All clear. Excellent discipline.</p>
              </div>
            )}
          </div>

          {/* Completed */}
          {completed.length > 0 && (
            <div>
              <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold mb-2">Completed ({completed.length})</p>
              <div className="space-y-1.5">
                <AnimatePresence>
                  {completed.map(task => <TaskRow key={task.id} task={task} today={today} onToggle={toggleTask} onDelete={deleteTask} onEdit={openEdit} dim biz={task.businessId ? bizMap[task.businessId] : undefined} />)}
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* High-priority wins */}
          {completed.filter(t => t.priority === 'high' || t.priority === 'critical').length > 0 && (
            <div className="p-4 rounded-2xl" style={{ background: 'rgba(200,160,72,0.06)', border: '1px solid rgba(200,160,72,0.12)' }}>
              <div className="flex items-center gap-2 mb-3">
                <Trophy size={14} style={{ color: '#C8A048' }} />
                <p className="text-[10px] uppercase tracking-widest font-semibold" style={{ color: '#C8A048' }}>Today's Wins</p>
              </div>
              <div className="space-y-1.5">
                {completed.filter(t => t.priority === 'high' || t.priority === 'critical').map(task => (
                  <div key={task.id} className="flex items-center gap-2">
                    <CheckCircle2 size={13} style={{ color: '#5ABF8A' }} />
                    <p className="text-xs" style={{ color: 'rgba(200,220,200,0.8)' }}>{task.title}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* ── Add Task Modal ──────────────────────────────────────────────────── */}
      {/* ── Edit Task Modal ─────────────────────────────────────────────────── */}
      <Modal open={!!editTask} onClose={() => setEditTask(null)} title="Edit Task">
        <div className="space-y-4">
          <Input label="Task" value={editForm.title} onChange={e => setEditForm(p => ({ ...p, title: e.target.value }))} onKeyDown={e => e.key === 'Enter' && saveEdit()} />
          <Textarea label="Notes (optional)" rows={2} value={editForm.description} onChange={e => setEditForm(p => ({ ...p, description: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Category</label>
              <select value={editForm.category} onChange={e => setEditForm(p => ({ ...p, category: e.target.value as TaskCategory }))} className="w-full px-3 py-2.5 text-sm capitalize">
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Priority</label>
              <select value={editForm.priority} onChange={e => setEditForm(p => ({ ...p, priority: e.target.value as TaskPriority }))} className="w-full px-3 py-2.5 text-sm capitalize">
                {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Type</label>
              <select value={editForm.type} onChange={e => setEditForm(p => ({ ...p, type: e.target.value as TaskType }))} className="w-full px-3 py-2.5 text-sm capitalize">
                {TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <Input label="Date" type="date" value={editForm.date} onChange={e => setEditForm(p => ({ ...p, date: e.target.value }))} />
          </div>
          <Input label="Estimated time (min)" type="number" placeholder="25" value={editForm.estimatedMinutes} onChange={e => setEditForm(p => ({ ...p, estimatedMinutes: e.target.value }))} />
          <div>
            <label className="block text-xs font-medium text-espresso-muted mb-1.5">Tags</label>
            <div className="flex flex-wrap gap-1.5">
              {TASK_TAGS.map(tag => {
                const active = editForm.tags.includes(tag)
                return (
                  <button key={tag} type="button"
                    onClick={() => setEditForm(p => ({ ...p, tags: active ? p.tags.filter(t => t !== tag) : [...p.tags, tag] }))}
                    className="text-xs px-2.5 py-1 rounded-full font-medium capitalize transition-all"
                    style={{ background: active ? 'rgba(200,160,72,0.15)' : 'rgba(255,255,255,0.03)', color: active ? '#C8A048' : 'rgba(160,160,180,0.5)', border: active ? '1px solid rgba(200,160,72,0.3)' : '1px solid rgba(255,255,255,0.06)' }}>
                    {tag}
                  </button>
                )
              })}
            </div>
          </div>
          {Object.keys(bizMap).length > 0 && (
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Link to Business</label>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(bizMap).map(([id, b]) => {
                  const slug = bizSlug(b.name)
                  const active = editForm.businessId === id
                  return (
                    <button key={id} type="button"
                      onClick={() => setEditForm(p => {
                        const newBizId = active ? null : id
                        const newTags = active ? p.tags.filter(t => t !== slug) : p.tags.includes(slug) ? p.tags : [...p.tags, slug]
                        return { ...p, businessId: newBizId, tags: newTags }
                      })}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium transition-all"
                      style={{ background: active ? 'rgba(90,140,200,0.15)' : 'rgba(255,255,255,0.03)', color: active ? 'rgba(100,160,220,0.9)' : 'rgba(160,160,180,0.5)', border: active ? '1px solid rgba(90,140,200,0.3)' : '1px solid rgba(255,255,255,0.06)' }}>
                      {b.emoji} {b.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <div className="flex gap-3 pt-1">
            <Button onClick={saveEdit} className="flex-1">Save Changes</Button>
            <Button variant="ghost" onClick={() => setEditTask(null)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* ── Add Task Modal ──────────────────────────────────────────────────── */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="New Task">
        <div className="space-y-4">
          <Input label="Task" placeholder="What needs to be done?" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} onKeyDown={e => e.key === 'Enter' && addTask()} />
          <Textarea label="Notes (optional)" placeholder="Additional details..." rows={2} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Category</label>
              <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value as TaskCategory }))} className="w-full px-3 py-2.5 text-sm capitalize">
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Priority</label>
              <select value={form.priority} onChange={e => setForm(p => ({ ...p, priority: e.target.value as TaskPriority }))} className="w-full px-3 py-2.5 text-sm capitalize">
                {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>
          <Input label="Estimated time (min)" type="number" placeholder="25" value={form.estimatedMinutes} onChange={e => setForm(p => ({ ...p, estimatedMinutes: e.target.value }))} />
          <div>
            <label className="block text-xs font-medium text-espresso-muted mb-1.5">Tags</label>
            <div className="flex flex-wrap gap-1.5">
              {TASK_TAGS.map(tag => {
                const active = form.tags.includes(tag)
                return (
                  <button key={tag} type="button"
                    onClick={() => setForm(p => ({ ...p, tags: active ? p.tags.filter(t => t !== tag) : [...p.tags, tag] }))}
                    className="text-xs px-2.5 py-1 rounded-full font-medium capitalize transition-all"
                    style={{ background: active ? 'rgba(200,160,72,0.15)' : 'rgba(255,255,255,0.03)', color: active ? '#C8A048' : 'rgba(160,160,180,0.5)', border: active ? '1px solid rgba(200,160,72,0.3)' : '1px solid rgba(255,255,255,0.06)' }}>
                    {tag}
                  </button>
                )
              })}
            </div>
          </div>
          {Object.keys(bizMap).length > 0 && (
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Link to Business</label>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(bizMap).map(([id, b]) => {
                  const slug = bizSlug(b.name)
                  const active = form.businessId === id
                  return (
                    <button key={id} type="button"
                      onClick={() => setForm(p => {
                        const newBizId = active ? null : id
                        const newTags = active ? p.tags.filter(t => t !== slug) : p.tags.includes(slug) ? p.tags : [...p.tags, slug]
                        return { ...p, businessId: newBizId, tags: newTags }
                      })}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium transition-all"
                      style={{ background: active ? 'rgba(90,140,200,0.15)' : 'rgba(255,255,255,0.03)', color: active ? 'rgba(100,160,220,0.9)' : 'rgba(160,160,180,0.5)', border: active ? '1px solid rgba(90,140,200,0.3)' : '1px solid rgba(255,255,255,0.06)' }}>
                      {b.emoji} {b.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {googleConnected && (
            <div className="rounded-xl p-3 space-y-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.addToCalendar} onChange={e => setForm(p => ({ ...p, addToCalendar: e.target.checked }))} className="w-4 h-4 accent-terracotta" />
                <CalendarDays size={13} className="text-espresso-muted" />
                <span className="text-sm text-espresso-muted">Add to Google Calendar</span>
              </label>
              {form.addToCalendar && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="grid grid-cols-2 gap-2">
                  <div className="col-span-2"><Input label="Date" type="date" value={form.calendarDate} onChange={e => setForm(p => ({ ...p, calendarDate: e.target.value }))} /></div>
                  <Input label="Start" type="time" value={form.calendarStartTime} onChange={e => setForm(p => ({ ...p, calendarStartTime: e.target.value }))} />
                  <Input label="End" type="time" value={form.calendarEndTime} onChange={e => setForm(p => ({ ...p, calendarEndTime: e.target.value }))} />
                </motion.div>
              )}
            </div>
          )}
          <div className="flex gap-3 pt-1">
            <Button onClick={addTask} className="flex-1">Add Task</Button>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {goalModal.open && (
        <GoalModal
          goal={goalModal.goal}
          onClose={() => setGoalModal({ open: false, goal: null })}
          onSaved={() => refetchGoals()}
          onDeleted={() => refetchGoals()}
        />
      )}
    </div>
  )
}

// ── Task Row component ─────────────────────────────────────────────────────
function TaskRow({ task, today, onToggle, onDelete, onEdit, dim, biz }: {
  task: Task; today: string
  onToggle: (t: Task) => void; onDelete: (id: string) => void; onEdit: (t: Task) => void
  dim?: boolean; biz?: { name: string; emoji: string }
}) {
  const pri = PRI_COLORS[task.priority] ?? PRI_COLORS.medium
  const isOverdue = !task.completed && task.date < today

  return (
    <motion.div variants={item} exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      className="group flex items-center gap-3 px-4 py-3 rounded-2xl transition-all cursor-pointer"
      style={{
        background: dim ? 'rgba(255,255,255,0.015)' : isOverdue ? 'rgba(200,60,80,0.04)' : 'rgba(255,255,255,0.03)',
        border: `1px solid ${isOverdue && !dim ? 'rgba(200,60,80,0.12)' : 'rgba(255,255,255,0.06)'}`,
        opacity: dim ? 0.5 : 1,
      }}
      onClick={() => onToggle(task)}>
      {task.completed
        ? <CheckCircle2 size={18} className="flex-shrink-0" style={{ color: '#5ABF8A' }} />
        : <Circle size={18} className="flex-shrink-0 transition-colors" style={{ color: isOverdue ? 'rgba(200,80,96,0.6)' : 'rgba(200,160,72,0.35)' }} />
      }
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <p className="text-sm font-medium truncate" style={{ color: task.completed ? 'rgba(160,160,180,0.4)' : 'rgba(225,225,235,0.9)', textDecoration: task.completed ? 'line-through' : 'none' }}>
            {task.title}
          </p>
          {biz && (
            <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-md flex-shrink-0"
              style={{ background: 'rgba(90,140,200,0.1)', color: 'rgba(100,160,220,0.85)', border: '1px solid rgba(90,140,200,0.2)' }}>
              {biz.emoji} {biz.name}
            </span>
          )}
        </div>
        {task.description && !task.completed && (
          <p className="text-xs mt-0.5 truncate" style={{ color: 'rgba(160,160,180,0.5)' }}>{task.description}</p>
        )}
        {isOverdue && (
          <p className="text-[10px] mt-0.5 font-mono" style={{ color: 'rgba(200,80,96,0.7)' }}>from {task.date}</p>
        )}
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        {task.calendarEventId && <CalendarDays size={12} style={{ color: 'rgba(106,138,170,0.5)' }} />}
        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md" style={{ background: pri.bg, color: pri.text, border: `1px solid ${pri.border}` }}>
          {task.priority}
        </span>
        {task.estimatedMinutes && (
          <span className="text-[9px] tabular-nums hidden md:block" style={{ color: 'rgba(160,160,180,0.4)' }}>{task.estimatedMinutes}m</span>
        )}
        <button onClick={e => { e.stopPropagation(); onEdit(task) }}
          className="opacity-0 group-hover:opacity-100 p-1 rounded-lg transition-all"
          style={{ color: 'rgba(200,160,72,0.5)' }}>
          <Edit2 size={13} />
        </button>
        <button onClick={e => { e.stopPropagation(); onDelete(task.id) }}
          className="opacity-0 group-hover:opacity-100 p-1 rounded-lg transition-all hover:bg-rose/10"
          style={{ color: 'rgba(200,80,96,0.5)' }}>
          <Trash2 size={13} />
        </button>
      </div>
    </motion.div>
  )
}
