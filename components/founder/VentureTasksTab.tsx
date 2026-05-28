'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, Circle, Plus, ChevronDown, Layers, Flag, Target, Sparkles, Trash2, Link2, AlertCircle } from 'lucide-react'
import { format } from 'date-fns'

type GoalHorizon = 'mission' | 'goal' | 'milestone'
interface Goal {
  id: string; title: string; horizon: GoalHorizon; status: string
  targetDate?: string | null; parentId?: string | null; description?: string | null
  children?: Goal[]
}
interface Task {
  id: string; title: string; priority: string; completed: boolean
  date: string; category: string; tags: string[]; goalId?: string | null; businessId?: string | null
  description?: string | null
}

const HORIZON_STYLE: Record<GoalHorizon, { color: string; bg: string; border: string; icon: typeof Flag }> = {
  mission:   { color: '#C8A048', bg: 'rgba(200,160,72,0.08)',  border: 'rgba(200,160,72,0.2)',  icon: Sparkles },
  goal:      { color: '#6A8AAA', bg: 'rgba(106,138,170,0.08)', border: 'rgba(106,138,170,0.2)', icon: Target },
  milestone: { color: '#5ABF8A', bg: 'rgba(90,191,138,0.08)',  border: 'rgba(90,191,138,0.2)',  icon: Flag },
}
const PRI: Record<string, { bg: string; text: string }> = {
  low:      { bg: 'rgba(120,140,160,0.10)', text: 'rgba(120,140,160,0.7)' },
  medium:   { bg: 'rgba(200,160,72,0.10)',  text: 'rgba(200,160,72,0.85)' },
  high:     { bg: 'rgba(220,120,60,0.12)',  text: 'rgba(220,120,60,0.9)'  },
  critical: { bg: 'rgba(200,60,80,0.12)',   text: 'rgba(200,60,80,0.9)'   },
}

export default function VentureTasksTab({ businessId, businessName }: { businessId: string; businessName: string }) {
  const [goals, setGoals] = useState<Goal[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [unlinked, setUnlinked] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [addGoalForm, setAddGoalForm] = useState<{ open: boolean; parentId: string | null; horizon: GoalHorizon }>({ open: false, parentId: null, horizon: 'milestone' })
  const [newGoalTitle, setNewGoalTitle] = useState('')
  const [newGoalDate, setNewGoalDate] = useState('')
  const [addTaskForm, setAddTaskForm] = useState<{ open: boolean; goalId: string | null }>({ open: false, goalId: null })
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [importing, setImporting] = useState(false)

  const today = format(new Date(), 'yyyy-MM-dd')

  const load = useCallback(async () => {
    setLoading(true)
    const [goalsRes, tasksRes, allRes] = await Promise.all([
      fetch(`/api/goals?status=active&businessId=${businessId}`),
      fetch(`/api/tasks?businessId=${businessId}&limit=200`),
      fetch(`/api/tasks?all=true&limit=500`),
    ])
    const [goalsData, tasksData, allData] = await Promise.all([
      goalsRes.json(), tasksRes.json(), allRes.json(),
    ])
    const linked: Task[] = Array.isArray(tasksData) ? tasksData : []
    const all: Task[] = Array.isArray(allData) ? allData : []
    setGoals(Array.isArray(goalsData) ? goalsData : [])
    setTasks(linked)
    // Unlinked: entrepreneurship tasks not yet assigned to this venture
    setUnlinked(all.filter(t =>
      !t.businessId &&
      !t.completed &&
      (t.category === 'entrepreneurship' || (t.tags || []).some(tag => tag === 'entrepreneurship' || tag === 'goals')) &&
      !linked.some(l => l.id === t.id)
    ))
    setLoading(false)
  }, [businessId])

  useEffect(() => { load() }, [load])

  const toggleTask = async (task: Task) => {
    setTasks(p => p.map(t => t.id === task.id ? { ...t, completed: !t.completed } : t))
    await fetch('/api/tasks', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: task.id, completed: !task.completed }),
    })
  }

  const importTask = async (task: Task) => {
    setUnlinked(p => p.filter(t => t.id !== task.id))
    setTasks(p => [...p, { ...task, businessId }])
    await fetch('/api/tasks', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: task.id, businessId }),
    })
  }

  const importAll = async () => {
    setImporting(true)
    await Promise.all(unlinked.map(t => importTask(t)))
    setImporting(false)
  }

  const addGoal = async () => {
    if (!newGoalTitle.trim()) return
    const res = await fetch('/api/goals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: newGoalTitle.trim(), horizon: addGoalForm.horizon, parentId: addGoalForm.parentId, businessId, targetDate: newGoalDate || null }),
    })
    const goal = await res.json()
    setGoals(p => [...p, goal])
    setAddGoalForm({ open: false, parentId: null, horizon: 'milestone' }); setNewGoalTitle(''); setNewGoalDate('')
  }

  const addTask = async () => {
    if (!newTaskTitle.trim()) return
    const res = await fetch('/api/tasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: newTaskTitle.trim(), category: 'entrepreneurship', priority: 'medium', date: today, type: 'daily', completed: false, recurring: false, businessId, goalId: addTaskForm.goalId }),
    })
    const task = await res.json()
    setTasks(p => [...p, task])
    setAddTaskForm({ open: false, goalId: null }); setNewTaskTitle('')
  }

  const deleteGoal = async (id: string) => {
    setGoals(p => p.filter(g => g.id !== id))
    await fetch(`/api/goals/${id}`, { method: 'DELETE' })
  }

  if (loading) return (
    <div className="space-y-3 animate-pulse">
      {[1,2,3].map(i => <div key={i} className="h-12 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)' }} />)}
    </div>
  )

  // Build goal tree — group children under parents
  const roots = goals.filter(g => !g.parentId)
  const childrenOf = (id: string) => goals.filter(g => g.parentId === id)
  const tasksFor = (goalId: string) => tasks.filter(t => t.goalId === goalId)
  const unassignedVentureTasks = tasks.filter(t => !t.goalId)

  const totalTasks = tasks.length
  const doneTasks = tasks.filter(t => t.completed).length
  const overallPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0

  return (
    <div className="space-y-6">

      {/* ── Summary bar ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-4 p-4 rounded-2xl" style={{ background: 'rgba(200,160,72,0.05)', border: '1px solid rgba(200,160,72,0.12)' }}>
        <div>
          <p className="text-[10px] uppercase tracking-widest font-semibold" style={{ color: 'rgba(200,160,72,0.6)' }}>Venture Progress</p>
          <p className="text-2xl font-bold mt-0.5" style={{ color: overallPct === 100 ? '#5ABF8A' : '#C8A048' }}>{overallPct}%</p>
          <p className="text-[10px]" style={{ color: 'rgba(160,160,180,0.5)' }}>{doneTasks} / {totalTasks} tasks</p>
        </div>
        <div className="flex-1">
          <div className="h-2 rounded-full" style={{ background: 'rgba(255,255,255,0.06)' }}>
            <motion.div className="h-2 rounded-full" style={{ background: 'linear-gradient(90deg, #C8A048, #E8C060)' }} initial={{ width: 0 }} animate={{ width: `${overallPct}%` }} transition={{ duration: 0.8, ease: 'easeOut' }} />
          </div>
          <div className="flex items-center gap-3 mt-2 flex-wrap">
            <span className="text-[10px]" style={{ color: 'rgba(160,160,180,0.5)' }}>{goals.filter(g => g.horizon === 'mission').length} missions</span>
            <span className="text-[10px]" style={{ color: 'rgba(160,160,180,0.5)' }}>{goals.filter(g => g.horizon === 'goal').length} goals</span>
            <span className="text-[10px]" style={{ color: 'rgba(160,160,180,0.5)' }}>{goals.filter(g => g.horizon === 'milestone').length} milestones</span>
          </div>
        </div>
        <button
          onClick={() => setAddGoalForm({ open: true, parentId: null, horizon: 'mission' })}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all flex-shrink-0"
          style={{ background: 'rgba(200,160,72,0.10)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.2)' }}>
          <Plus size={12} /> Goal
        </button>
      </div>

      {/* ── Unlinked import banner ───────────────────────────────────────── */}
      {unlinked.length > 0 && (
        <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 p-3 rounded-xl" style={{ background: 'rgba(106,138,170,0.08)', border: '1px solid rgba(106,138,170,0.18)' }}>
          <AlertCircle size={14} style={{ color: 'rgba(106,138,170,0.8)' }} />
          <div className="flex-1">
            <p className="text-xs font-semibold" style={{ color: 'rgba(180,200,220,0.8)' }}>{unlinked.length} unlinked entrepreneurship tasks found</p>
            <p className="text-[10px] mt-0.5" style={{ color: 'rgba(130,150,180,0.5)' }}>These tasks belong to ventures but aren't linked to {businessName}</p>
          </div>
          <button onClick={importAll} disabled={importing}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
            style={{ background: 'rgba(106,138,170,0.15)', color: '#6A8AAA', border: '1px solid rgba(106,138,170,0.25)' }}>
            <Link2 size={11} /> {importing ? 'Linking…' : 'Link all'}
          </button>
        </motion.div>
      )}

      {/* ── Goal tree ────────────────────────────────────────────────────── */}
      {roots.length > 0 ? (
        <div className="space-y-4">
          {roots.map(root => <GoalNode key={root.id} goal={root} depth={0} childrenOf={childrenOf} tasksFor={tasksFor} expanded={expanded} setExpanded={setExpanded} onToggleTask={toggleTask} onAddGoal={(parentId, horizon) => { setAddGoalForm({ open: true, parentId, horizon }); setNewGoalTitle(''); setNewGoalDate('') }} onAddTask={goalId => { setAddTaskForm({ open: true, goalId }); setNewTaskTitle('') }} onDeleteGoal={deleteGoal} today={today} />)}
        </div>
      ) : (
        <div className="text-center py-10" style={{ color: 'rgba(160,160,180,0.3)' }}>
          <Layers size={32} className="mx-auto mb-3 opacity-30" />
          <p className="text-sm">No goals yet. Add a mission to start structuring this venture.</p>
        </div>
      )}

      {/* ── Unassigned venture tasks ─────────────────────────────────────── */}
      {unassignedVentureTasks.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-[10px] uppercase tracking-widest font-semibold" style={{ color: 'rgba(160,160,180,0.4)' }}>Unassigned tasks ({unassignedVentureTasks.length})</p>
            <button onClick={() => setAddTaskForm({ open: true, goalId: null })} className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg" style={{ color: 'rgba(200,160,72,0.6)', border: '1px solid rgba(200,160,72,0.15)' }}>
              <Plus size={10} /> Task
            </button>
          </div>
          <div className="space-y-1.5">
            {unassignedVentureTasks.map(t => <TaskRow key={t.id} task={t} onToggle={toggleTask} today={today} />)}
          </div>
        </div>
      )}

      {/* ── Unlinked tasks list ──────────────────────────────────────────── */}
      {unlinked.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: 'rgba(106,138,170,0.5)' }}>Unlinked — tap to import</p>
          <div className="space-y-1.5">
            {unlinked.map(t => (
              <button key={t.id} onClick={() => importTask(t)} className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-left transition-all group"
                style={{ background: 'rgba(106,138,170,0.04)', border: '1px solid rgba(106,138,170,0.1)' }}>
                <Link2 size={13} style={{ color: 'rgba(106,138,170,0.4)' }} className="group-hover:text-blue-400 flex-shrink-0 transition-colors" />
                <span className="text-xs flex-1 truncate" style={{ color: 'rgba(160,180,200,0.6)' }}>{t.title}</span>
                <span className="text-[9px] px-1.5 py-0.5 rounded" style={{ background: 'rgba(106,138,170,0.1)', color: 'rgba(106,138,170,0.6)' }}>{t.date < today ? 'overdue' : t.date}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Add Goal modal ───────────────────────────────────────────────── */}
      <AnimatePresence>
        {addGoalForm.open && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={() => setAddGoalForm({ open: false, parentId: null, horizon: 'milestone' })}>
            <motion.div initial={{ y: 20 }} animate={{ y: 0 }} exit={{ y: 20 }} className="w-full max-w-md space-y-4 p-5 rounded-2xl" style={{ background: 'rgba(18,18,26,0.98)', border: '1px solid rgba(200,160,72,0.15)' }} onClick={e => e.stopPropagation()}>
              <p className="text-sm font-bold" style={{ color: '#C8A048' }}>Add {addGoalForm.horizon}</p>
              <div className="flex gap-2">
                {(['mission','goal','milestone'] as GoalHorizon[]).map(h => (
                  <button key={h} onClick={() => setAddGoalForm(p => ({ ...p, horizon: h }))}
                    className="flex-1 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-lg transition-all capitalize"
                    style={{ background: addGoalForm.horizon === h ? HORIZON_STYLE[h].bg : 'rgba(255,255,255,0.03)', color: addGoalForm.horizon === h ? HORIZON_STYLE[h].color : 'rgba(160,160,180,0.4)', border: `1px solid ${addGoalForm.horizon === h ? HORIZON_STYLE[h].border : 'rgba(255,255,255,0.06)'}` }}>
                    {h}
                  </button>
                ))}
              </div>
              <input autoFocus value={newGoalTitle} onChange={e => setNewGoalTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && addGoal()}
                placeholder={`${addGoalForm.horizon} title…`} className="w-full px-3 py-2.5 text-sm rounded-xl outline-none"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(220,220,235,0.9)' }} />
              <input type="date" value={newGoalDate} onChange={e => setNewGoalDate(e.target.value)} className="w-full px-3 py-2 text-sm rounded-xl outline-none"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(160,160,180,0.7)' }} />
              <div className="flex gap-2">
                <button onClick={addGoal} className="flex-1 py-2 rounded-xl text-xs font-bold" style={{ background: 'rgba(200,160,72,0.15)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.25)' }}>Add</button>
                <button onClick={() => setAddGoalForm({ open: false, parentId: null, horizon: 'milestone' })} className="px-4 py-2 rounded-xl text-xs" style={{ color: 'rgba(160,160,180,0.5)' }}>Cancel</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Add Task modal ───────────────────────────────────────────────── */}
      <AnimatePresence>
        {addTaskForm.open && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onClick={() => setAddTaskForm({ open: false, goalId: null })}>
            <motion.div initial={{ y: 20 }} animate={{ y: 0 }} exit={{ y: 20 }} className="w-full max-w-md space-y-4 p-5 rounded-2xl" style={{ background: 'rgba(18,18,26,0.98)', border: '1px solid rgba(90,191,138,0.15)' }} onClick={e => e.stopPropagation()}>
              <p className="text-sm font-bold" style={{ color: '#5ABF8A' }}>Add task{addTaskForm.goalId ? ' to milestone' : ''}</p>
              <input autoFocus value={newTaskTitle} onChange={e => setNewTaskTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && addTask()}
                placeholder="Task title…" className="w-full px-3 py-2.5 text-sm rounded-xl outline-none"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(220,220,235,0.9)' }} />
              <div className="flex gap-2">
                <button onClick={addTask} className="flex-1 py-2 rounded-xl text-xs font-bold" style={{ background: 'rgba(90,191,138,0.12)', color: '#5ABF8A', border: '1px solid rgba(90,191,138,0.2)' }}>Add</button>
                <button onClick={() => setAddTaskForm({ open: false, goalId: null })} className="px-4 py-2 rounded-xl text-xs" style={{ color: 'rgba(160,160,180,0.5)' }}>Cancel</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Recursive goal node ────────────────────────────────────────────────────
function GoalNode({ goal, depth, childrenOf, tasksFor, expanded, setExpanded, onToggleTask, onAddGoal, onAddTask, onDeleteGoal, today }: {
  goal: Goal; depth: number
  childrenOf: (id: string) => Goal[]
  tasksFor: (id: string) => Task[]
  expanded: Record<string, boolean>
  setExpanded: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  onToggleTask: (t: Task) => void
  onAddGoal: (parentId: string, horizon: GoalHorizon) => void
  onAddTask: (goalId: string) => void
  onDeleteGoal: (id: string) => void
  today: string
}) {
  const hs = HORIZON_STYLE[goal.horizon] ?? HORIZON_STYLE.milestone
  const HIcon = hs.icon
  const children = childrenOf(goal.id)
  const tasks = tasksFor(goal.id)
  const allItems = [...tasks, ...children]
  const isExpanded = expanded[goal.id] !== false // default open

  const doneCount = tasks.filter(t => t.completed).length
  const pct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : null

  const nextHorizon: GoalHorizon = goal.horizon === 'mission' ? 'goal' : 'milestone'

  return (
    <div style={{ marginLeft: depth > 0 ? '1rem' : 0 }}>
      <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${hs.border}`, background: hs.bg }}>
        {/* Goal header */}
        <div className="flex items-center gap-2.5 px-4 py-3">
          <div className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,255,255,0.05)', border: `1px solid ${hs.border}` }}>
            <HIcon size={11} style={{ color: hs.color }} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate" style={{ color: 'rgba(225,225,235,0.9)' }}>{goal.title}</p>
            {pct !== null && (
              <div className="flex items-center gap-2 mt-1">
                <div className="flex-1 h-1 rounded-full" style={{ background: 'rgba(255,255,255,0.06)' }}>
                  <div className="h-1 rounded-full transition-all" style={{ width: `${pct}%`, background: hs.color }} />
                </div>
                <span className="text-[9px] tabular-nums" style={{ color: hs.color }}>{pct}%</span>
                <span className="text-[9px]" style={{ color: 'rgba(160,160,180,0.4)' }}>{doneCount}/{tasks.length}</span>
              </div>
            )}
          </div>
          {goal.targetDate && <span className="text-[9px] font-mono flex-shrink-0" style={{ color: 'rgba(160,160,180,0.4)' }}>{goal.targetDate}</span>}
          <div className="flex items-center gap-1 flex-shrink-0">
            {goal.horizon !== 'milestone' && (
              <button onClick={() => onAddGoal(goal.id, nextHorizon)} className="p-1 rounded-lg opacity-0 group-hover:opacity-100 transition-all hover:opacity-100" style={{ color: hs.color }} title={`Add ${nextHorizon}`}>
                <Plus size={11} />
              </button>
            )}
            <button onClick={() => onAddTask(goal.id)} className="p-1 rounded-lg transition-all" style={{ color: 'rgba(90,191,138,0.5)' }} title="Add task">
              <Plus size={11} />
            </button>
            <button onClick={() => onDeleteGoal(goal.id)} className="p-1 rounded-lg transition-all" style={{ color: 'rgba(200,80,80,0.3)' }} title="Delete goal">
              <Trash2 size={10} />
            </button>
            {allItems.length > 0 && (
              <button onClick={() => setExpanded(p => ({ ...p, [goal.id]: !isExpanded }))} className="p-1 rounded-lg transition-all" style={{ color: 'rgba(160,160,180,0.4)' }}>
                <ChevronDown size={12} style={{ transform: isExpanded ? 'rotate(180deg)' : '', transition: 'transform 0.2s' }} />
              </button>
            )}
          </div>
        </div>

        {/* Tasks + child goals */}
        <AnimatePresence>
          {isExpanded && allItems.length > 0 && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}
              className="px-3 pb-3 space-y-1.5" style={{ borderTop: `1px solid ${hs.border}` }}>
              {/* Tasks first */}
              {tasks.map(t => <TaskRow key={t.id} task={t} onToggle={onToggleTask} today={today} />)}
              {/* Child goals */}
              {children.map(child => (
                <GoalNode key={child.id} goal={child} depth={depth + 1} childrenOf={childrenOf} tasksFor={tasksFor} expanded={expanded} setExpanded={setExpanded} onToggleTask={onToggleTask} onAddGoal={onAddGoal} onAddTask={onAddTask} onDeleteGoal={onDeleteGoal} today={today} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

// ── Shared task row ────────────────────────────────────────────────────────
function TaskRow({ task, onToggle, today }: { task: Task; onToggle: (t: Task) => void; today: string }) {
  const pri = PRI[task.priority] ?? PRI.medium
  const isOverdue = !task.completed && task.date < today
  return (
    <motion.div layout
      className="flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer group transition-all"
      style={{ background: task.completed ? 'rgba(255,255,255,0.01)' : isOverdue ? 'rgba(200,60,80,0.05)' : 'rgba(255,255,255,0.03)' }}
      onClick={() => onToggle(task)}>
      {task.completed
        ? <CheckCircle2 size={15} style={{ color: '#5ABF8A' }} className="flex-shrink-0" />
        : <Circle size={15} style={{ color: isOverdue ? 'rgba(200,80,96,0.5)' : 'rgba(200,160,72,0.3)' }} className="flex-shrink-0" />
      }
      <span className="text-xs flex-1 truncate" style={{ color: task.completed ? 'rgba(140,140,160,0.4)' : 'rgba(210,210,225,0.85)', textDecoration: task.completed ? 'line-through' : 'none' }}>
        {task.title}
      </span>
      {isOverdue && <span className="text-[9px] font-mono" style={{ color: 'rgba(200,80,96,0.6)' }}>{task.date}</span>}
      <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: pri.bg, color: pri.text }}>{task.priority}</span>
    </motion.div>
  )
}
