'use client'

import { useState, useEffect, useCallback, use } from 'react'
import { ArrowLeft, Bot, Clock, CheckCircle, XCircle, Loader2, AlertCircle, Globe, Brain, FileText, Search, Zap } from 'lucide-react'
import Link from 'next/link'
import { motion } from 'framer-motion'

interface AgentStep {
  id: string
  iteration: number
  tool: string
  input: Record<string, unknown>
  output: string
  tokens: number
  createdAt: string
}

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
  steps: AgentStep[]
}

const TOOL_META: Record<string, { icon: typeof Globe; label: string; color: string }> = {
  web_search:   { icon: Search,   label: 'Web Search',   color: '#6BBDFF' },
  web_fetch:    { icon: Globe,    label: 'Web Fetch',    color: '#7BC8FF' },
  web_research: { icon: Search,   label: 'Research',     color: '#9AB8FF' },
  memory_read:  { icon: Brain,    label: 'Memory Read',  color: '#C8A048' },
  memory_write: { icon: Brain,    label: 'Memory Write', color: '#D4B060' },
  memory:       { icon: Brain,    label: 'Memory',       color: '#C8A048' },
  add_task:     { icon: FileText, label: 'Add Task',     color: '#80C880' },
  save_note:    { icon: FileText, label: 'Save Note',    color: '#88D888' },
  task_complete:{ icon: CheckCircle, label: 'Complete',  color: '#60C060' },
  think:        { icon: Zap,      label: 'Reasoning',    color: 'rgba(200,160,72,0.6)' },
}

const STATUS_META = {
  queued:    { icon: Clock,        label: 'Queued',    color: 'rgba(130,160,200,0.7)' },
  running:   { icon: Loader2,      label: 'Running',   color: '#C8A048' },
  done:      { icon: CheckCircle,  label: 'Complete',  color: 'rgba(80,200,120,0.9)' },
  failed:    { icon: XCircle,      label: 'Failed',    color: 'rgba(220,80,80,0.9)' },
  cancelled: { icon: AlertCircle,  label: 'Cancelled', color: 'rgba(180,140,80,0.7)' },
}

export default function TaskDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [task, setTask]         = useState<AgentTask | null>(null)
  const [loading, setLoading]   = useState(true)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    try {
      const res  = await fetch(`/api/alfred/tasks/${id}`)
      if (!res.ok) return
      const data = await res.json() as AgentTask
      setTask(data)
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }, [id])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!task) return
    if (task.status !== 'running' && task.status !== 'queued') return
    const interval = setInterval(load, 3000)
    return () => clearInterval(interval)
  }, [task, load])

  const toggle = (stepId: string) => {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(stepId)) next.delete(stepId)
      else next.add(stepId)
      return next
    })
  }

  const duration = (t: AgentTask) => {
    if (!t.startedAt) return null
    const end  = t.completedAt ? new Date(t.completedAt) : new Date()
    const secs = Math.floor((end.getTime() - new Date(t.startedAt).getTime()) / 1000)
    if (secs < 60) return `${secs}s`
    if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`
    return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 size={24} className="animate-spin" style={{ color: '#C8A048' }} />
      </div>
    )
  }

  if (!task) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <p style={{ color: 'rgba(130,160,200,0.6)' }}>Task not found.</p>
        <Link href="/anima/tasks" className="text-sm" style={{ color: '#C8A048' }}>← Back to tasks</Link>
      </div>
    )
  }

  const statusMeta = STATUS_META[task.status] ?? STATUS_META.queued
  const StatusIcon = statusMeta.icon

  return (
    <div className="min-h-screen p-6">
      <div className="max-w-3xl mx-auto">

        {/* Back link */}
        <Link href="/anima/tasks" className="flex items-center gap-2 text-sm mb-6 w-fit" style={{ color: 'rgba(130,160,200,0.5)' }}>
          <ArrowLeft size={14} /> All tasks
        </Link>

        {/* Task header */}
        <div className="rounded-xl p-5 mb-4" style={{ background: 'rgba(8,15,30,0.7)', border: '1px solid rgba(40,60,100,0.35)' }}>
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(200,160,72,0.1)', border: '1px solid rgba(200,160,72,0.2)' }}>
              <Bot size={18} style={{ color: '#C8A048' }} />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg font-semibold" style={{ color: 'rgba(220,230,240,0.95)' }}>{task.title}</h1>
              {task.description && (
                <p className="text-sm mt-1" style={{ color: 'rgba(130,160,200,0.6)' }}>{task.description}</p>
              )}
              <div className="flex flex-wrap items-center gap-3 mt-3">
                <span className="flex items-center gap-1.5 text-xs px-2 py-1 rounded-lg" style={{ background: 'rgba(200,160,72,0.06)', border: '1px solid rgba(200,160,72,0.15)', color: statusMeta.color }}>
                  <StatusIcon size={11} className={task.status === 'running' ? 'animate-spin' : ''} />
                  {statusMeta.label}
                </span>
                {task.iterations > 0 && <span className="text-xs" style={{ color: 'rgba(130,160,200,0.45)' }}>{task.iterations} steps</span>}
                {duration(task) && <span className="text-xs" style={{ color: 'rgba(130,160,200,0.45)' }}>ran {duration(task)}</span>}
                {task.totalCost > 0 && <span className="text-xs" style={{ color: 'rgba(130,160,200,0.35)' }}>${task.totalCost.toFixed(4)} est. cost</span>}
                <span className="text-xs" style={{ color: 'rgba(130,160,200,0.3)' }}>
                  {new Date(task.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            </div>
          </div>

          {/* Final result */}
          {task.result && (
            <div className="mt-4 pt-4" style={{ borderTop: '1px solid rgba(40,60,100,0.3)' }}>
              <p className="text-xs font-medium mb-1.5" style={{ color: 'rgba(80,200,120,0.7)' }}>Result</p>
              <p className="text-sm" style={{ color: 'rgba(160,200,160,0.85)' }}>{task.result}</p>
            </div>
          )}
          {task.errorMsg && (
            <div className="mt-4 pt-4" style={{ borderTop: '1px solid rgba(40,60,100,0.3)' }}>
              <p className="text-xs font-medium mb-1.5" style={{ color: 'rgba(220,80,80,0.7)' }}>Error</p>
              <p className="text-sm font-mono" style={{ color: 'rgba(220,100,100,0.8)' }}>{task.errorMsg}</p>
            </div>
          )}
        </div>

        {/* Step log */}
        {task.steps.length > 0 && (
          <div>
            <p className="text-xs font-medium mb-3" style={{ color: 'rgba(130,160,200,0.45)' }}>
              Execution log — {task.steps.length} steps
            </p>
            <div className="space-y-2">
              {task.steps.map((step, idx) => {
                const meta  = TOOL_META[step.tool] ?? { icon: Zap, label: step.tool, color: 'rgba(130,160,200,0.6)' }
                const Icon  = meta.icon
                const open  = expanded.has(step.id)
                const inputSummary = Object.entries(step.input)
                  .filter(([k]) => ['query', 'url', 'topic', 'path', 'command', 'title', 'content'].includes(k))
                  .map(([, v]) => String(v).slice(0, 80))
                  .join(' · ')
                return (
                  <motion.div
                    key={step.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.03 }}
                    className="rounded-xl overflow-hidden"
                    style={{ background: 'rgba(8,15,30,0.5)', border: '1px solid rgba(40,60,100,0.25)' }}
                  >
                    <button
                      onClick={() => toggle(step.id)}
                      className="w-full flex items-center gap-3 px-4 py-3 text-left"
                    >
                      <div className="w-5 h-5 rounded flex items-center justify-center flex-shrink-0" style={{ background: `${meta.color}15` }}>
                        <Icon size={11} style={{ color: meta.color }} />
                      </div>
                      <span className="text-xs font-medium" style={{ color: meta.color }}>{meta.label}</span>
                      <span className="text-xs flex-1 truncate" style={{ color: 'rgba(130,160,200,0.5)' }}>{inputSummary}</span>
                      <span className="text-xs" style={{ color: 'rgba(130,160,200,0.3)' }}>#{step.iteration}</span>
                      <span className="text-xs" style={{ color: 'rgba(130,160,200,0.25)' }}>{open ? '▾' : '▸'}</span>
                    </button>
                    {open && (
                      <div className="px-4 pb-4" style={{ borderTop: '1px solid rgba(40,60,100,0.2)' }}>
                        {Object.keys(step.input).length > 0 && (
                          <div className="mt-3">
                            <p className="text-xs font-medium mb-1" style={{ color: 'rgba(130,160,200,0.45)' }}>Input</p>
                            <pre className="text-xs rounded-lg p-2 overflow-auto max-h-32" style={{ background: 'rgba(4,7,18,0.6)', color: 'rgba(180,200,220,0.7)', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                              {JSON.stringify(step.input, null, 2)}
                            </pre>
                          </div>
                        )}
                        {step.output && (
                          <div className="mt-3">
                            <p className="text-xs font-medium mb-1" style={{ color: 'rgba(130,160,200,0.45)' }}>Output</p>
                            <pre className="text-xs rounded-lg p-2 overflow-auto max-h-48" style={{ background: 'rgba(4,7,18,0.6)', color: 'rgba(180,210,180,0.75)', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                              {step.output.slice(0, 2000)}{step.output.length > 2000 ? '\n… (truncated)' : ''}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                )
              })}
            </div>
          </div>
        )}

        {/* Running indicator */}
        {(task.status === 'running' || task.status === 'queued') && (
          <div className="mt-4 flex items-center gap-2 text-sm" style={{ color: 'rgba(200,160,72,0.7)' }}>
            <Loader2 size={14} className="animate-spin" />
            {task.status === 'queued' ? 'Waiting to start…' : 'Agent is working — auto-refreshing every 3s'}
          </div>
        )}
      </div>
    </div>
  )
}
