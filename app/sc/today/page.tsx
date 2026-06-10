'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Check, Plus, Trash2, Radio, Video, Coffee, Link2,
  ChevronRight, Users, Target, Zap, Pencil, ClipboardPaste,
  GripVertical, LayoutGrid,
} from 'lucide-react'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, rectSortingStrategy, arrayMove } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import GoalModal from '@/components/goals/GoalModal'
import CalendarStrip from '@/components/sc/CalendarStrip'
import LogMeetingModal from '@/components/sc/LogMeetingModal'
import BusinessHealth from '@/components/sc/BusinessHealth'
import { SC as C } from '@/lib/sc-theme'

const CATEGORY_COLORS: Record<string, string> = {
  CRM:       '#818CF8',
  Content:   '#34D399',
  Admin:     'rgba(148,163,184,0.6)',
  Broadcast: '#C9A84C',
  Study:     '#F472B6',
}

type ScTask  = { id: string; title: string; category: string; completed: boolean; date: string }
type Goal    = { id: string; title: string; horizon: string; targetDate?: string | null; status: string; _count?: { tasks: number } }

function todayStr() { return new Date().toISOString().split('T')[0]! }

function todayLabel() {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric',
  }).format(new Date())
}

function getGreeting() {
  const h = new Date().getHours()
  if (h < 5)  return 'Still at it'
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

// Content platform labels (matches the Content Dashboard types); the real
// per-user weekly schedule is fetched from /api/sc/content/schedule.
const CONTENT_LABELS: Record<string, string> = {
  'instagram-reel': 'IG Reel',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
  rest: 'Rest',
}
const DEFAULT_DOW_SCHEDULE: Record<string, string> = {
  '0': 'rest', '1': 'instagram-reel', '2': 'tiktok', '3': 'linkedin',
  '4': 'instagram-reel', '5': 'linkedin', '6': 'tiktok',
}

function getBroadcast(dow: number): { daysUntil: number; day: 'Monday' | 'Friday' } {
  const daysToMon = ((1 - dow + 7) % 7) || 7
  const daysToFri = ((5 - dow + 7) % 7) || 7
  if (daysToMon <= daysToFri) return { daysUntil: daysToMon, day: 'Monday' }
  return { daysUntil: daysToFri, day: 'Friday' }
}

function goalProgress(goal: Goal): number {
  if (!goal.targetDate) return 0
  const created = new Date(goal.targetDate)
  const now = new Date()
  const target = new Date(goal.targetDate)
  const total = target.getTime() - (created.getTime() - 90 * 86400000)
  const elapsed = now.getTime() - (created.getTime() - 90 * 86400000)
  return Math.min(95, Math.max(5, Math.round((elapsed / total) * 100)))
}

// ── Rearrangeable dashboard sections (client feedback: "rearrange dashboard") ──
const SECTION_KEYS = ['brief', 'stats', 'health', 'calendar', 'tasks', 'goals'] as const
type SectionKey = typeof SECTION_KEYS[number]
const SECTION_LABELS: Record<SectionKey, string> = {
  brief: 'Assistant brief', stats: 'Stat cards', health: 'Business health',
  calendar: 'Calendar', tasks: "Today's tasks", goals: 'Active goals',
}
const ORDER_STORAGE_KEY = 'sc-today-order-v1'
// In the two-column preset, these always span the full row
const FULL_WIDTH_SECTIONS = new Set<SectionKey>(['brief', 'stats', 'health'])

function SortableSection({ id, arrange, twoCol, children }: {
  id: SectionKey; arrange: boolean; twoCol: boolean; children: React.ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      className={twoCol && FULL_WIDTH_SECTIONS.has(id) ? 'lg:col-span-2' : undefined}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.45 : 1,
        position: 'relative',
        zIndex: isDragging ? 30 : undefined,
      }}
    >
      {arrange && (
        <>
          <div
            className="absolute inset-0 rounded-2xl z-10"
            style={{ outline: `1.5px dashed ${C.gold}`, outlineOffset: 3, pointerEvents: 'none' }}
          />
          <div
            {...attributes}
            {...listeners}
            className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-full cursor-grab active:cursor-grabbing touch-none select-none"
            style={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, color: C.gold }}
          >
            <GripVertical size={11} />
            <span className="text-[9px] font-bold uppercase tracking-widest">{SECTION_LABELS[id]}</span>
          </div>
        </>
      )}
      {children}
    </div>
  )
}

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, icon, accent = C.gold }: {
  label: string; value: string | number; sub?: string
  icon: React.ReactNode; accent?: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3, boxShadow: `0 12px 40px rgba(0,0,0,0.5), 0 0 0 1px rgba(201,168,76,0.2)` }}
      transition={{ duration: 0.25 }}
      className="flex-1 min-w-0 rounded-2xl p-4 flex flex-col gap-2"
      style={{
        background: C.glass,
        border: `1px solid ${C.border}`,
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-bold tracking-[0.22em] uppercase" style={{ color: C.textMuted }}>{label}</span>
        <span style={{ color: accent, opacity: 0.7 }}>{icon}</span>
      </div>
      <div className="mt-auto">
        <span className="text-xl font-bold tracking-tight" style={{ color: C.text }}>{value}</span>
        {sub && <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>{sub}</p>}
      </div>
      <div className="h-px w-full mt-1" style={{ background: `linear-gradient(90deg, ${accent}40 0%, transparent 100%)` }} />
    </motion.div>
  )
}

// ── Wellness tile ─────────────────────────────────────────────────────────────
// ── Task row ──────────────────────────────────────────────────────────────────
function TaskRow({ task, onToggle, onDelete, overdueLabel }: { task: ScTask; onToggle: () => void; onDelete: () => void; overdueLabel?: string }) {
  const catColor = CATEGORY_COLORS[task.category] ?? C.textDim
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 8, height: 0 }}
      className="group flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all hover:bg-white/[0.025]"
    >
      <button
        onClick={onToggle}
        className="flex-shrink-0 w-5 h-5 rounded-lg flex items-center justify-center transition-all"
        style={{
          background: task.completed ? C.gold : 'transparent',
          border: task.completed ? `1px solid ${C.gold}` : `1px solid ${C.border}`,
          boxShadow: task.completed ? C.goldGlow : 'none',
        }}
      >
        {task.completed && <Check size={10} color="#050810" strokeWidth={3} />}
      </button>

      <span
        className="flex-1 text-sm transition-all"
        style={{
          color: task.completed ? C.textMuted : C.text,
          textDecoration: task.completed ? 'line-through' : 'none',
        }}
      >
        {task.title}
      </span>

      {overdueLabel && (
        <span
          className="text-[9px] font-bold px-1.5 py-0.5 rounded-md tracking-wide flex-shrink-0"
          style={{ background: 'rgba(248,113,113,0.12)', color: '#F87171', border: '1px solid rgba(248,113,113,0.28)' }}
        >
          {overdueLabel}
        </span>
      )}

      <span
        className="text-[9px] font-bold px-1.5 py-0.5 rounded-md tracking-wide flex-shrink-0"
        style={{
          background: `${catColor}12`,
          color: catColor,
          border: `1px solid ${catColor}28`,
        }}
      >
        {task.category}
      </span>

      <button
        onClick={onDelete}
        className="opacity-0 group-hover:opacity-100 transition-all p-1 rounded-lg"
        style={{ color: 'rgba(248,113,113,0.5)' }}
      >
        <Trash2 size={11} />
      </button>
    </motion.div>
  )
}

// Draggable wrapper for a pending task row — a grip handle reorders the list.
function SortableTaskRow({ task, onToggle, onDelete }: { task: ScTask; onToggle: () => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, position: 'relative', zIndex: isDragging ? 20 : undefined }}
      className="flex items-center"
    >
      <button
        {...attributes}
        {...listeners}
        className="pl-2 pr-0.5 self-stretch flex items-center cursor-grab active:cursor-grabbing touch-none opacity-30 hover:opacity-70 transition-opacity"
        style={{ color: C.textDim }}
        aria-label="Drag to reorder"
      >
        <GripVertical size={13} />
      </button>
      <div className="flex-1 min-w-0">
        <TaskRow task={task} onToggle={onToggle} onDelete={onDelete} />
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function ScTodayPage() {
  const [tasks, setTasks]       = useState<ScTask[]>([])
  const [overdue, setOverdue]   = useState<ScTask[]>([])
  const [showCompleted, setShowCompleted] = useState(false)
  const [goals, setGoals]       = useState<Goal[]>([])
  const [userName, setUserName] = useState('there') // replaced by the real name from config on load
  const [activeClients, setActiveClients] = useState(0)
  const [loading, setLoading]   = useState(true)
  const [newTitle, setNewTitle] = useState('')
  const [newCategory, setNewCategory] = useState('Admin')
  const [adding, setAdding]     = useState(false)
  const [goalModal, setGoalModal] = useState<{ open: boolean; goal: Goal | null }>({ open: false, goal: null })
  const [layout, setLayout] = useState<'stacked' | 'two-col'>('stacked')
  const [aiName, setAiName] = useState('Alfred')
  const [logMeetingOpen, setLogMeetingOpen] = useState(false)
  const [contentSchedule, setContentSchedule] = useState<Record<string, string>>(DEFAULT_DOW_SCHEDULE)
  const inputRef = useRef<HTMLInputElement>(null)
  const today = todayStr()

  // Dashboard layout preset (chosen in Settings → Appearance) + user-arranged
  // section order (drag in Arrange mode; persisted per device)
  const containerClass = layout === 'two-col'
    ? 'grid grid-cols-1 lg:grid-cols-2 gap-5 items-start'
    : 'space-y-5'
  const [sectionOrder, setSectionOrder] = useState<SectionKey[]>([...SECTION_KEYS])
  const [arrangeMode, setArrangeMode] = useState(false)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(ORDER_STORAGE_KEY) || '[]') as SectionKey[]
      if (Array.isArray(saved) && saved.length) {
        const valid = saved.filter(k => (SECTION_KEYS as readonly string[]).includes(k))
        setSectionOrder([...valid, ...SECTION_KEYS.filter(k => !valid.includes(k))])
      }
    } catch { /* ignore */ }
  }, [])
  const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const taskSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const onSectionDragEnd = (e: DragEndEvent) => {
    const { active, over } = e
    if (over && active.id !== over.id) {
      setSectionOrder(prev => {
        const next = arrayMove(prev, prev.indexOf(active.id as SectionKey), prev.indexOf(over.id as SectionKey))
        try { localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(next)) } catch { /* ignore */ }
        return next
      })
    }
  }

  const refetchGoals = async () => {
    const g = await fetch('/api/goals?status=active').then(r => r.json()).catch(() => [])
    setGoals(Array.isArray(g) ? g : [])
  }

  useEffect(() => {
    Promise.all([
      fetch('/api/sc/tasks').then(r => r.json()),
      fetch('/api/goals?status=active').then(r => r.json()),
      fetch('/api/user/config').then(r => r.ok ? r.json() : null),
      fetch('/api/sc/clients/count').then(r => r.json()).catch(() => ({ count: 0 })),
      fetch('/api/sc/content/schedule').then(r => r.json()).catch(() => null),
    ]).then(([taskRes, goalsRes, configRes, clientRes, schedRes]) => {
      if (schedRes?.schedule) setContentSchedule(schedRes.schedule)
      setTasks(taskRes?.tasks ?? [])
      setOverdue(taskRes?.overdue ?? [])
      setGoals(Array.isArray(goalsRes) ? goalsRes : [])
      if (configRes?.name) setUserName(configRes.name)
      if (configRes?.aiName) setAiName(configRes.aiName)
      const dl = (configRes?.theme as { dashboardLayout?: string } | undefined)?.dashboardLayout
      if (dl === 'two-col' || dl === 'stacked') setLayout(dl)
      setActiveClients(clientRes?.count ?? 0)
    }).finally(() => setLoading(false))
  }, [today])

  const toggle = async (task: ScTask) => {
    const next = !task.completed
    setTasks(p => p.map(t => t.id === task.id ? { ...t, completed: next } : t))
    // Completing an overdue follow-up clears it from the overdue group
    setOverdue(p => next ? p.filter(t => t.id !== task.id) : p.map(t => t.id === task.id ? { ...t, completed: next } : t))
    await fetch(`/api/sc/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: next }),
    })
  }

  const deleteTask = async (id: string) => {
    setTasks(p => p.filter(t => t.id !== id))
    setOverdue(p => p.filter(t => t.id !== id))
    await fetch(`/api/sc/tasks/${id}`, { method: 'DELETE' })
  }

  // Drag-reorder of pending tasks — persists sortOrder for today's whole list
  const onTaskDragEnd = (e: DragEndEvent) => {
    const { active, over } = e
    if (!over || active.id === over.id) return
    const pend = tasks.filter(t => !t.completed)
    const done = tasks.filter(t => t.completed)
    const oldIdx = pend.findIndex(t => t.id === active.id)
    const newIdx = pend.findIndex(t => t.id === over.id)
    if (oldIdx < 0 || newIdx < 0) return
    const next = [...arrayMove(pend, oldIdx, newIdx), ...done]
    const prev = tasks
    setTasks(next)
    // Fire persistence separately (not inside the updater — StrictMode double-
    // invokes updaters, which would send duplicate PUTs). Roll back on failure.
    fetch('/api/sc/tasks', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: next.map(t => t.id) }),
    })
      .then(res => { if (!res.ok) setTasks(prev) })
      .catch(() => setTasks(prev))
  }

  const addTask = async () => {
    if (!newTitle.trim()) return
    setAdding(true)
    try {
      const res = await fetch('/api/sc/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle.trim(), category: newCategory }),
      })
      if (!res.ok) return
      const { task } = await res.json() as { task: ScTask }
      setTasks(p => [...p, task])
      setNewTitle('')
      inputRef.current?.focus()
    } finally {
      setAdding(false)
    }
  }

  const dow = new Date().getDay()
  const { daysUntil, day: broadcastDay } = getBroadcast(dow)
  const contentType = contentSchedule[String(dow)] ?? 'rest'
  const contentToday = CONTENT_LABELS[contentType] ?? 'Rest'

  const tasksDone  = tasks.filter(t => t.completed).length
  const pendingTasks   = tasks.filter(t => !t.completed)
  const completedTasks = tasks.filter(t => t.completed)
  const overdueLabel = (date: string) => {
    const d = Math.floor((new Date(today + 'T00:00:00').getTime() - new Date(date + 'T00:00:00').getTime()) / 86400000)
    return d <= 1 ? 'Overdue' : `${d}d overdue`
  }

  const contentIcon = contentType === 'rest'
    ? <Coffee size={13} />
    : contentType === 'linkedin'
    ? <Link2 size={13} />
    : <Video size={13} />

  // Alfred brief (computed locally)
  const brief = useMemo(() => {
    const greeting = getGreeting()
    const parts: string[] = [`${greeting}, ${userName}.`]
    const pending = tasks.filter(t => !t.completed).length
    if (pending > 0) parts.push(`${pending} task${pending > 1 ? 's' : ''} on the board.`)
    else if (tasks.length > 0) parts.push(`All tasks cleared today.`)
    parts.push(broadcastDay === 'Monday' && daysUntil === 1
      ? `Monday broadcast is tomorrow — have your message ready.`
      : `Next broadcast: ${broadcastDay} in ${daysUntil} day${daysUntil > 1 ? 's' : ''}.`)
    if (contentToday !== 'Rest') parts.push(`${contentToday} content day.`)
    return parts.join(' ')
  }, [userName, tasks, broadcastDay, daysUntil, contentToday])

  // Day Momentum — tasks completed vs total
  const momentum = useMemo(() => {
    const total = tasks.length
    const done  = tasksDone
    const pct   = total === 0 ? 0 : Math.round((done / total) * 100)
    const label = pct < 25 ? 'Cold Start' : pct < 75 ? 'Building' : 'On Fire'
    const color = pct < 25 ? C.amber : pct < 75 ? C.blue : C.green
    return { pct, label, color, total }
  }, [tasks.length, tasksDone])

  // Each dashboard section keyed for the user-arranged order
  const sectionContent: Record<SectionKey, React.ReactNode> = {
    brief: (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="rounded-2xl p-4"
        style={{
          background: C.goldFaint,
          border: `1px solid ${C.border}`,
          backdropFilter: 'blur(20px)',
        }}
      >
        <div className="flex items-center gap-2 mb-2">
          <div className="w-1.5 h-1.5 rounded-full" style={{ background: C.gold, boxShadow: C.goldGlow }} />
          <span className="text-[9px] font-bold tracking-[0.25em] uppercase" style={{ color: C.goldDim }}>
            {aiName} · Standing By
          </span>
        </div>
        <p className="font-mono text-xs leading-relaxed" style={{ color: C.text }}>
          {loading ? '...' : brief}
          <motion.span
            animate={{ opacity: [1, 0, 1] }}
            transition={{ duration: 1.1, repeat: Infinity }}
            style={{ color: C.gold }}
          >▋</motion.span>
        </p>
        {!loading && momentum.total > 0 && (
          <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${C.border}` }}>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[9px] font-bold tracking-[0.25em] uppercase" style={{ color: C.textMuted }}>
                Day Momentum
              </span>
              <span className="text-[10px] font-bold tracking-wide" style={{ color: momentum.color }}>
                {momentum.pct}% · {momentum.label}
              </span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <motion.div
                className="h-full rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${momentum.pct}%` }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
                style={{ background: momentum.color }}
              />
            </div>
          </div>
        )}
      </motion.div>
    ),
    stats: (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Clients" value={activeClients} sub="active" icon={<Users size={13} />} />
        <StatCard label="Tasks" value={tasks.length} sub={`${tasksDone} done`} icon={<Check size={13} />} accent={C.blue} />
        <StatCard label="Content" value={contentToday} icon={contentIcon} />
        <StatCard
          label="Broadcast"
          value={`${daysUntil}d`}
          sub={broadcastDay}
          icon={<Radio size={13} />}
          accent={daysUntil <= 2 ? C.amber : C.gold}
        />
      </div>
    ),
    health: <BusinessHealth />,
    calendar: <CalendarStrip />,
    tasks: (
      <div
        className="rounded-2xl overflow-hidden"
        style={{
          background: C.glass,
          border: `1px solid ${C.border}`,
          backdropFilter: 'blur(20px)',
        }}
      >
        <div className="px-4 py-3 flex items-center justify-between gap-3" style={{ borderBottom: `1px solid ${C.border}` }}>
          <span className="text-[9px] font-bold tracking-[0.22em] uppercase" style={{ color: C.textMuted }}>
            Today&apos;s Tasks
          </span>
          <div className="flex items-center gap-3">
            {completedTasks.length > 0 && (
              <button
                onClick={() => setShowCompleted(v => !v)}
                className="text-[9px] font-bold tracking-wide uppercase transition-all hover:opacity-80"
                style={{ color: showCompleted ? C.gold : C.textDim }}
              >
                {showCompleted ? 'Hide done' : `Show done (${completedTasks.length})`}
              </button>
            )}
            <span className="text-[10px] font-mono" style={{ color: C.textDim }}>
              {tasksDone}/{tasks.length}
            </span>
          </div>
        </div>
        <AnimatePresence>
          <div className="py-1">
            {loading && (
              <div className="px-4 py-6 text-center text-xs" style={{ color: C.textDim }}>Loading…</div>
            )}
            {!loading && tasks.length === 0 && overdue.length === 0 && (
              <div className="px-4 py-6 text-center text-xs" style={{ color: C.textDim }}>
                No tasks yet — add one below.
              </div>
            )}
            {/* Overdue follow-ups rolled forward from earlier days */}
            {overdue.length > 0 && (
              <>
                <p className="px-4 pt-1.5 pb-1 text-[8px] font-bold tracking-[0.22em] uppercase" style={{ color: '#F87171' }}>
                  Overdue follow-ups
                </p>
                {overdue.map(task => (
                  <TaskRow key={task.id} task={task} overdueLabel={overdueLabel(task.date)} onToggle={() => toggle(task)} onDelete={() => deleteTask(task.id)} />
                ))}
              </>
            )}
            <DndContext sensors={taskSensors} collisionDetection={closestCenter} onDragEnd={onTaskDragEnd}>
              <SortableContext items={pendingTasks.map(t => t.id)} strategy={rectSortingStrategy}>
                {pendingTasks.map(task => (
                  <SortableTaskRow key={task.id} task={task} onToggle={() => toggle(task)} onDelete={() => deleteTask(task.id)} />
                ))}
              </SortableContext>
            </DndContext>
            {showCompleted && completedTasks.map(task => (
              <TaskRow key={task.id} task={task} onToggle={() => toggle(task)} onDelete={() => deleteTask(task.id)} />
            ))}
          </div>
        </AnimatePresence>
        <div className="px-3 py-2.5" style={{ borderTop: `1px solid ${C.border}` }}>
          <div className="flex items-center gap-2">
            <Plus size={12} style={{ color: C.goldDim, flexShrink: 0 }} />
            <input
              ref={inputRef}
              type="text"
              placeholder="Add a task…"
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addTask()}
              className="flex-1 bg-transparent outline-none text-sm placeholder:opacity-30"
              style={{ color: C.text }}
            />
            <select
              value={newCategory}
              onChange={e => setNewCategory(e.target.value)}
              className="bg-transparent outline-none text-[10px] font-bold tracking-wide rounded-lg px-1.5 py-0.5 cursor-pointer"
              style={{
                color: CATEGORY_COLORS[newCategory] ?? C.textDim,
                border: `1px solid ${CATEGORY_COLORS[newCategory] ?? C.border}28`,
              }}
            >
              {Object.keys(CATEGORY_COLORS).map(c => (
                <option key={c} value={c} style={{ background: '#0D1117', color: C.text }}>{c}</option>
              ))}
            </select>
            <button
              onClick={addTask}
              disabled={adding || !newTitle.trim()}
              className="px-3 py-1 rounded-xl text-[11px] font-bold tracking-wide disabled:opacity-30 transition-all hover:opacity-80"
              style={{
                background: C.goldFaint,
                border: `1px solid ${C.border}`,
                color: C.gold,
              }}
            >
              Add
            </button>
          </div>
        </div>
      </div>
    ),
    goals: (
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <p className="text-[9px] font-bold tracking-[0.22em] uppercase" style={{ color: C.textMuted }}>
            Active Goals
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setGoalModal({ open: true, goal: null })}
              className="flex items-center gap-1 text-[9px] font-bold tracking-wide transition-all hover:opacity-70"
              style={{ color: C.gold }}
            >
              <Plus size={11} /> Add Goal
            </button>
            <a
              href="/tasks"
              className="flex items-center gap-1 text-[9px] font-bold tracking-wide transition-all hover:opacity-70"
              style={{ color: C.goldDim }}
            >
              See all <ChevronRight size={10} />
            </a>
          </div>
        </div>
        {goals.length > 0 ? (
          <div className="space-y-2">
            {goals.map((goal, i) => {
              const pct = goalProgress(goal)
              const horizonColor = goal.horizon === 'mission' ? C.gold
                : goal.horizon === 'quarterly' ? C.blue
                : C.green
              return (
                <motion.button
                  key={goal.id}
                  type="button"
                  onClick={() => setGoalModal({ open: true, goal })}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.1 + i * 0.06 }}
                  className="w-full text-left rounded-xl px-4 py-3 group transition-colors hover:bg-white/[0.02]"
                  style={{
                    background: C.glass,
                    border: `1px solid ${C.border}`,
                    backdropFilter: 'blur(12px)',
                  }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold" style={{ color: C.text }}>{goal.title}</span>
                    <div className="flex items-center gap-2">
                      <Pencil size={11} className="opacity-0 group-hover:opacity-60 transition-opacity" style={{ color: C.textDim }} />
                      <span
                        className="text-[9px] font-bold px-1.5 py-0.5 rounded-md tracking-wide"
                        style={{ background: `${horizonColor}12`, color: horizonColor, border: `1px solid ${horizonColor}25` }}
                      >
                        {goal.horizon}
                      </span>
                    </div>
                  </div>
                  <div className="h-1 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
                    <motion.div
                      className="h-full rounded-full"
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.9, ease: 'easeOut', delay: 0.2 + i * 0.1 }}
                      style={{ background: `linear-gradient(90deg, ${horizonColor}80, ${horizonColor})` }}
                    />
                  </div>
                </motion.button>
              )
            })}
          </div>
        ) : !loading && (
          <button
            onClick={() => setGoalModal({ open: true, goal: null })}
            className="w-full rounded-2xl px-4 py-5 flex items-center gap-3 transition-colors hover:bg-white/[0.02]"
            style={{ background: C.glass, border: `1px solid ${C.border}` }}
          >
            <Target size={16} style={{ color: C.goldDim }} />
            <div className="text-left">
              <p className="text-sm font-semibold" style={{ color: C.text }}>No active goals</p>
              <span className="text-[10px]" style={{ color: C.goldDim }}>Tap to add your first goal →</span>
            </div>
          </button>
        )}
      </div>
    ),
  }

  return (
    <div
      className="min-h-screen space-y-5 pb-10 sc-page"
      style={{ color: C.text }}
    >
      {/* Subtle grid texture — shows over wallpaper for depth */}
      <div
        className="fixed inset-0 pointer-events-none anima-fog-layer"
        style={{
          backgroundImage: `linear-gradient(rgba(201,168,76,0.022) 1px, transparent 1px), linear-gradient(90deg, rgba(201,168,76,0.022) 1px, transparent 1px)`,
          backgroundSize: '60px 60px',
          zIndex: 3,
        }}
      />

      <div className="relative z-10 space-y-5">

        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between"
        >
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: C.green }} />
              <span className="text-[9px] font-bold tracking-[0.3em] uppercase" style={{ color: C.textMuted }}>
                Operations Hub
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight" style={{ color: C.gold }}>{todayLabel()}</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setArrangeMode(v => !v)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold tracking-wide transition-all hover:opacity-80"
              style={arrangeMode
                ? { background: C.goldFaint, border: `1px solid ${C.gold}`, color: C.gold }
                : { background: C.glass, border: `1px solid ${C.border}`, color: C.textDim }}
              title="Drag sections to rearrange your dashboard"
            >
              <LayoutGrid size={13} style={{ color: C.gold }} />
              {arrangeMode ? 'Done' : 'Arrange'}
            </button>
            <button
              onClick={() => setLogMeetingOpen(true)}
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold tracking-wide transition-all hover:opacity-80"
              style={{ background: C.glass, border: `1px solid ${C.border}`, color: C.textDim }}
            >
              <ClipboardPaste size={13} style={{ color: C.gold }} />
              Log Meeting
            </button>
          </div>
        </motion.div>

        {/* Sections in the user's arranged order — drag in Arrange mode */}
        <div className={containerClass}>
          <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={onSectionDragEnd}>
            <SortableContext items={sectionOrder} strategy={rectSortingStrategy}>
              {sectionOrder.map(key => (
                <SortableSection key={key} id={key} arrange={arrangeMode} twoCol={layout === 'two-col'}>
                  {sectionContent[key]}
                </SortableSection>
              ))}
            </SortableContext>
          </DndContext>
        </div>

      </div>

      {goalModal.open && (
        <GoalModal
          goal={goalModal.goal}
          onClose={() => setGoalModal({ open: false, goal: null })}
          onSaved={() => refetchGoals()}
          onDeleted={() => refetchGoals()}
        />
      )}

      {logMeetingOpen && (
        <LogMeetingModal onClose={() => setLogMeetingOpen(false)} />
      )}
    </div>
  )
}
