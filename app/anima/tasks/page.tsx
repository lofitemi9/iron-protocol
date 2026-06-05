'use client'

import { useState, useEffect, useCallback } from 'react'
import { Bot, Plus, RefreshCw, Clock, CheckCircle, XCircle, AlertCircle, Loader2, ChevronRight, Trash2 } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import Link from 'next/link'
import { useToast } from '@/components/ui/Toast'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import { SkeletonCard } from '@/components/ui/Skeleton'

interface AgentTask {
  id: string
  title: string
  description: string
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  result: string
  errorMsg: string
  iterations: number
  totalCost: number
  createdAt: string
  startedAt: string | null
  completedAt: string | null
  steps: Array<{ id: string; tool: string; output: string }>
}

const STATUS_META = {
  queued:    { icon: Clock,        label: 'Queued',    color: 'rgba(130,160,200,0.7)',  bg: 'rgba(100,140,200,0.08)', border: 'rgba(100,140,200,0.2)' },
  running:   { icon: Loader2,      label: 'Running',   color: '#C8A048',                bg: 'rgba(200,160,72,0.08)',  border: 'rgba(200,160,72,0.25)' },
  done:      { icon: CheckCircle,  label: 'Done',      color: 'rgba(80,200,120,0.9)',   bg: 'rgba(80,200,120,0.06)', border: 'rgba(80,200,120,0.2)' },
  failed:    { icon: XCircle,      label: 'Failed',    color: 'rgba(220,80,80,0.9)',    bg: 'rgba(220,80,80,0.06)',  border: 'rgba(220,80,80,0.2)' },
  cancelled: { icon: AlertCircle,  label: 'Cancelled', color: 'rgba(180,140,80,0.7)',   bg: 'rgba(180,140,80,0.06)', border: 'rgba(180,140,80,0.2)' },
}

export default function TasksPage() {
  const [tasks, setTasks]       = useState<AgentTask[]>([])
  const [loading, setLoading]   = useState(true)
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc]   = useState('')
  const [submitting, setSubmit] = useState(false)
  const { showToast } = useToast()

  const load = useCallback(async () => {
    try {
      const res  = await fetch('/api/alfred/tasks')
      const data = await res.json() as AgentTask[]
      setTasks(data)
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  // Auto-refresh while any task is running or queued
  useEffect(() => {
    const hasActive = tasks.some(t => t.status === 'running' || t.status === 'queued')
    if (!hasActive) return
    const id = setInterval(load, 4000)
    return () => clearInterval(id)
  }, [tasks, load])

  const handleCreate = async () => {
    if (!newTitle.trim()) return
    setSubmit(true)
    try {
      const res  = await fetch('/api/alfred/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle.trim(), description: newDesc.trim() }),
      })
      if (!res.ok) throw new Error()
      setCreating(false); setNewTitle(''); setNewDesc('')
      showToast('Task queued — Anima will begin shortly')
      await load()
    } catch { showToast('Failed to create task') }
    finally { setSubmit(false) }
  }

  const handleDelete = async (task: AgentTask) => {
    if (!confirm(`Delete task "${task.title}"?`)) return
    try {
      await fetch(`/api/alfred/tasks/${task.id}`, { method: 'DELETE' })
      showToast('Task removed')
      setTasks(prev => prev.filter(t => t.id !== task.id))
    } catch { showToast('Delete failed') }
  }

  const duration = (task: AgentTask) => {
    if (!task.startedAt) return null
    const end  = task.completedAt ? new Date(task.completedAt) : new Date()
    const secs = Math.floor((end.getTime() - new Date(task.startedAt).getTime()) / 1000)
    if (secs < 60)  return `${secs}s`
    if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`
    return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`
  }

  return (
    <div className="min-h-screen p-6">
      <div className="max-w-4xl mx-auto">

        {/* Header */}
        <PageHeader
          className="mb-8"
          icon={Bot}
          title="Agent Tasks"
          subtitle="Autonomous research and action tasks run by Anima"
          actions={
            <>
              <button
                onClick={() => setCreating(true)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.2)', color: '#C8A048' }}
              >
                <Plus size={14} /> New task
              </button>
              <button
                onClick={load}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(100,160,255,0.06)', border: '1px solid rgba(100,160,255,0.15)', color: 'rgba(130,160,200,0.7)' }}
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </>
          }
        />

        {/* Create form */}
        <AnimatePresence>
          {creating && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mb-6 p-4 rounded-xl space-y-3"
              style={{ background: 'rgba(8,15,30,0.8)', border: '1px solid rgba(200,160,72,0.2)' }}
            >
              <p className="text-sm font-medium" style={{ color: '#C8A048' }}>New autonomous task</p>
              <input
                autoFocus
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                placeholder="Task title — e.g. Research competitors in our category"
                className="w-full bg-transparent text-sm outline-none px-3 py-2 rounded-lg"
                style={{ color: 'rgba(220,230,240,0.9)', border: '1px solid rgba(40,60,100,0.4)' }}
              />
              <textarea
                value={newDesc}
                onChange={e => setNewDesc(e.target.value)}
                placeholder="Detailed instructions (optional) — what to research, what format to save results in, what deliverable is expected…"
                rows={3}
                className="w-full bg-transparent text-sm outline-none px-3 py-2 rounded-lg resize-none"
                style={{ color: 'rgba(200,215,230,0.75)', border: '1px solid rgba(40,60,100,0.4)' }}
              />
              <div className="flex gap-2 justify-end">
                <button onClick={() => setCreating(false)} className="px-3 py-1.5 rounded-lg text-xs" style={{ color: 'rgba(130,160,200,0.6)' }}>Cancel</button>
                <button
                  onClick={handleCreate}
                  disabled={submitting || !newTitle.trim()}
                  className="px-4 py-1.5 rounded-lg text-xs"
                  style={{ background: 'rgba(200,160,72,0.15)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
                >
                  {submitting ? 'Queuing…' : 'Queue task'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Task list */}
        {loading && !tasks.length ? (
          <div className="space-y-3">
            {[1,2,3].map(i => <SkeletonCard key={i} />)}
          </div>
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={Bot}
            title="No tasks yet"
            description={'Tell Anima to "research X" or create a task above — she\'ll work on it autonomously'}
          />
        ) : (
          <div className="space-y-3">
            {tasks.map(task => {
              const meta = STATUS_META[task.status] ?? STATUS_META.queued
              const StatusIcon = meta.icon
              return (
                <motion.div
                  key={task.id}
                  layout
                  className="rounded-xl overflow-hidden"
                  style={{ background: 'rgba(8,15,30,0.6)', border: '1px solid rgba(40,60,100,0.3)' }}
                >
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5 p-1.5 rounded-lg flex-shrink-0" style={{ background: meta.bg, border: `1px solid ${meta.border}` }}>
                          <StatusIcon
                            size={14}
                            style={{ color: meta.color }}
                            className={task.status === 'running' ? 'animate-spin' : ''}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate" style={{ color: 'rgba(220,230,240,0.9)' }}>{task.title}</p>
                          {task.description && (
                            <p className="text-xs mt-0.5 line-clamp-2" style={{ color: 'rgba(130,160,200,0.5)' }}>{task.description}</p>
                          )}
                          <div className="flex items-center gap-3 mt-1.5">
                            <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: meta.bg, color: meta.color, border: `1px solid ${meta.border}` }}>
                              {meta.label}
                            </span>
                            {task.iterations > 0 && (
                              <span className="text-xs" style={{ color: 'rgba(130,160,200,0.4)' }}>{task.iterations} steps</span>
                            )}
                            {duration(task) && (
                              <span className="text-xs" style={{ color: 'rgba(130,160,200,0.4)' }}>{duration(task)}</span>
                            )}
                            {task.totalCost > 0 && (
                              <span className="text-xs" style={{ color: 'rgba(130,160,200,0.35)' }}>${task.totalCost.toFixed(4)}</span>
                            )}
                            <span className="text-xs" style={{ color: 'rgba(130,160,200,0.3)' }}>
                              {new Date(task.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Link
                          href={`/anima/tasks/${task.id}`}
                          className="p-1.5 rounded-lg transition-all"
                          style={{ color: 'rgba(130,160,200,0.5)', background: 'rgba(100,140,200,0.06)', border: '1px solid rgba(100,140,200,0.15)' }}
                        >
                          <ChevronRight size={14} />
                        </Link>
                        <button
                          onClick={() => handleDelete(task)}
                          className="p-1.5 rounded-lg transition-all"
                          style={{ color: 'rgba(220,80,80,0.5)', background: 'rgba(220,80,80,0.04)', border: '1px solid rgba(220,80,80,0.12)' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Result preview */}
                    {task.result && task.status === 'done' && (
                      <div className="mt-3 pt-3" style={{ borderTop: '1px solid rgba(40,60,100,0.25)' }}>
                        <p className="text-xs line-clamp-2" style={{ color: 'rgba(160,200,160,0.7)' }}>{task.result}</p>
                      </div>
                    )}
                    {task.errorMsg && task.status === 'failed' && (
                      <div className="mt-3 pt-3" style={{ borderTop: '1px solid rgba(40,60,100,0.25)' }}>
                        <p className="text-xs" style={{ color: 'rgba(220,100,100,0.7)' }}>{task.errorMsg}</p>
                      </div>
                    )}
                  </div>
                </motion.div>
              )
            })}
          </div>
        )}
      </div>

    </div>
  )
}
