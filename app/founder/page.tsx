'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { format } from 'date-fns'
import {
  Briefcase, CheckSquare, Calendar, Mic, Square, Loader2,
  Plus, X, ChevronDown, ChevronUp, Save, Sparkles, Trash2,
  ArrowLeft, FileText, Upload, File, Edit2, Check,
  TrendingUp, DollarSign, Users, Network, Download,
  MoreVertical, Archive, RotateCcw, AlertTriangle, Settings2,
  Target, Search, GitCompare, StickyNote, Flag,
} from 'lucide-react'
import CrmTab from '@/components/founder/CrmTab'
import VentureTasksTab from '@/components/founder/VentureTasksTab'
import VentureCard from '@/components/founder/VentureCard'
import VentureNotepad from '@/components/founder/VentureNotepad'
import CanvasRichBlock from '@/components/founder/CanvasRichBlock'
import { AnimaStatCard, AnimaStatGrid } from '@/components/anima/AnimaStatCard'
import { AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

// ── Types ────────────────────────────────────────────────────────────────────

type BusinessCard = {
  id: string; name: string; description: string; stage: string
  emoji: string; fileCount: number; pitchCount: number
  avgPitchScore: number | null; createdAt: string
  priority?: string; conviction?: number | null; isActive?: boolean
}

type Tab = 'overview' | 'canvas' | 'plan' | 'pitch' | 'files' | 'metrics' | 'crm' | 'tasks' | 'notepad'
type CanvasTab = 'bmc' | 'vpc'

type Task = { id: string; title: string; priority: string; completed: boolean; date: string; tags: string[]; category?: string; businessId?: string | null }
type CalEvent = { id: string; title: string; start: string; allDay: boolean }
type BMC = Record<string, string>
type VPC = Record<string, string>

type PitchDimension = { key: string; label: string; score: number; feedback: string }
type PitchFeedback = {
  overallScore: number
  // new format
  dimensions?: PitchDimension[]
  // legacy format (old sessions)
  hook?: { score: number; feedback: string }
  valueProp?: { score: number; feedback: string }
  clarity?: { score: number; feedback: string }
  confidence?: { score: number; feedback: string }
  cta?: { score: number; feedback: string }
  strengths: string[]
  improvements: string[]
  nextStep: string
  timeAssessment?: string
}

type PitchType = 'thirty_second' | 'elevator' | 'long'
const PITCH_TYPE_META: Record<PitchType, { label: string; sublabel: string; target: string; min: number; max: number }> = {
  thirty_second: { label: '30-Second',   sublabel: 'The Spark',    target: '25–40s',   min: 15,  max: 50  },
  elevator:      { label: 'Elevator',    sublabel: '60–90 seconds', target: '60–90s',   min: 45,  max: 120 },
  long:          { label: 'Long Pitch',  sublabel: '3–5 minutes',  target: '3–5 min',  min: 150, max: 360 },
}

function getPitchDimensions(fb: PitchFeedback): Array<{ label: string; score: number; feedback: string }> {
  if (fb.dimensions && Array.isArray(fb.dimensions)) return fb.dimensions
  // legacy
  return [
    fb.hook      && { label: 'Hook',           score: fb.hook.score,      feedback: fb.hook.feedback },
    fb.valueProp && { label: 'Value Prop',      score: fb.valueProp.score, feedback: fb.valueProp.feedback },
    fb.clarity   && { label: 'Clarity',         score: fb.clarity.score,   feedback: fb.clarity.feedback },
    fb.confidence&& { label: 'Confidence',      score: fb.confidence.score,feedback: fb.confidence.feedback },
    fb.cta       && { label: 'Call to Action',  score: fb.cta.score,       feedback: fb.cta.feedback },
  ].filter(Boolean) as Array<{ label: string; score: number; feedback: string }>
}

type PitchSession = { id: string; score: number; duration: number; createdAt: string; transcript: string; feedback: PitchFeedback; pitchType?: string }

type BusinessFile = { id: string; name: string; fileType: string; sizeBytes: number; createdAt: string }

type Milestone = { id: string; title: string; done: boolean; order: number }
type BizNote = { id: string; title: string; content: string; createdAt: string; updatedAt: string }
type OriginDump = { id: string; content: string; summary: string; tags: string[]; createdAt: string }

// ── Constants ──────────────────────────────────────────────────────────────────

const STAGES = ['idea', 'validation', 'mvp', 'growth', 'scaling']
const STAGE_COLORS: Record<string, string> = {
  idea: 'rgba(130,160,200,0.7)', validation: 'rgba(200,160,72,0.85)',
  mvp: 'rgba(90,160,200,0.85)', growth: 'rgba(90,191,138,0.85)', scaling: 'rgba(200,120,72,0.85)',
}
const PRIORITY_COLORS: Record<string, string> = {
  high: 'rgba(200,80,60,0.85)', medium: 'rgba(200,160,72,0.85)', low: 'rgba(100,150,200,0.7)',
}

// Venture lifecycle priority (distinct from task priority)
const VENTURE_PRIORITIES = ['focus', 'active', 'parked', 'killed'] as const
type VenturePriority = (typeof VENTURE_PRIORITIES)[number]
const PRIORITY_META: Record<VenturePriority, { label: string; color: string; rank: number }> = {
  focus:  { label: 'Focus',  color: 'rgba(200,160,72,0.9)',  rank: 0 },
  active: { label: 'Active',  color: 'rgba(90,160,200,0.85)', rank: 1 },
  parked: { label: 'Parked',  color: 'rgba(130,150,170,0.7)', rank: 2 },
  killed: { label: 'Killed',  color: 'rgba(200,90,90,0.7)',   rank: 3 },
}

const BMC_STRUCTURE = [
  { key: 'keyPartners',           label: 'Key Partners',           hint: 'Who are your key suppliers and partners?',             color: 'rgba(130,160,200,0.08)', border: 'rgba(130,160,200,0.20)' },
  { key: 'keyActivities',         label: 'Key Activities',         hint: 'What key activities does your value prop require?',    color: 'rgba(200,160,72,0.08)',  border: 'rgba(200,160,72,0.22)'  },
  { key: 'keyResources',          label: 'Key Resources',          hint: 'What key resources does your value prop require?',    color: 'rgba(130,160,200,0.08)', border: 'rgba(130,160,200,0.20)' },
  { key: 'valuePropositions',     label: 'Value Proposition',      hint: 'What value do you deliver? What problem do you solve?', color: 'rgba(200,160,72,0.12)', border: 'rgba(200,160,72,0.32)'  },
  { key: 'customerRelationships', label: 'Customer Relationships', hint: 'What relationship does each segment expect?',          color: 'rgba(200,160,72,0.06)',  border: 'rgba(200,160,72,0.18)'  },
  { key: 'channels',              label: 'Channels',               hint: 'How do you reach your customer segments?',            color: 'rgba(130,160,200,0.08)', border: 'rgba(130,160,200,0.20)' },
  { key: 'customerSegments',      label: 'Customer Segments',      hint: 'Who are you creating value for?',                     color: 'rgba(200,160,72,0.10)',  border: 'rgba(200,160,72,0.24)'  },
  { key: 'costStructure',         label: 'Cost Structure',         hint: 'What are the most important costs in your model?',    color: 'rgba(130,160,200,0.06)', border: 'rgba(130,160,200,0.18)' },
  { key: 'revenueStreams',        label: 'Revenue Streams',        hint: 'For what value are customers willing to pay?',        color: 'rgba(200,160,72,0.10)',  border: 'rgba(200,160,72,0.26)'  },
]
const VPC_LEFT = [
  { key: 'productsServices', label: 'Products & Services', hint: 'What products/services do you offer?',     color: 'rgba(200,160,72,0.10)', border: 'rgba(200,160,72,0.28)'  },
  { key: 'painRelievers',    label: 'Pain Relievers',      hint: 'How do you eliminate customer pains?',     color: 'rgba(130,160,200,0.08)', border: 'rgba(130,160,200,0.20)' },
  { key: 'gainCreators',     label: 'Gain Creators',       hint: 'How do you create customer gains?',        color: 'rgba(200,160,72,0.08)',  border: 'rgba(200,160,72,0.22)'  },
]
const VPC_RIGHT = [
  { key: 'customerJobs', label: 'Customer Jobs', hint: 'What jobs are customers trying to get done?',  color: 'rgba(130,160,200,0.08)', border: 'rgba(130,160,200,0.20)' },
  { key: 'pains',        label: 'Pains',         hint: 'What pains do customers experience?',          color: 'rgba(200,160,72,0.08)',  border: 'rgba(200,160,72,0.22)'  },
  { key: 'gains',        label: 'Gains',         hint: 'What outcomes do customers desire?',            color: 'rgba(130,160,200,0.08)', border: 'rgba(130,160,200,0.20)' },
]

// ── Sub-components ─────────────────────────────────────────────────────────────

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 75 ? '#5ABF8A' : score >= 50 ? '#C8A048' : '#C86070'
  return (
    <div className="flex items-center justify-center w-12 h-12 rounded-full flex-shrink-0" style={{ background: `${color}22`, border: `2px solid ${color}` }}>
      <span className="text-sm font-bold" style={{ color }}>{score}</span>
    </div>
  )
}

function PitchDim({ label, score, feedback }: { label: string; score: number; feedback: string }) {
  const [open, setOpen] = useState(false)
  const color = score >= 7 ? '#5ABF8A' : score >= 4 ? '#C8A048' : '#C86070'
  return (
    <div>
      <button onClick={() => setOpen(v => !v)} className="w-full flex items-center gap-3 py-1.5">
        <div className="flex-1 flex items-center gap-2">
          <span className="text-[11px]" style={{ color: 'var(--color-espresso-muted)' }}>{label}</span>
          <div className="flex-1 h-1 rounded-full" style={{ background: 'rgba(255,255,255,0.06)' }}>
            <div className="h-1 rounded-full transition-all" style={{ width: `${score * 10}%`, background: color }} />
          </div>
          <span className="text-[11px] font-bold w-6 text-right" style={{ color }}>{score}/10</span>
        </div>
        {open ? <ChevronUp size={10} style={{ color: 'rgba(130,160,200,0.4)' }} /> : <ChevronDown size={10} style={{ color: 'rgba(130,160,200,0.4)' }} />}
      </button>
      {open && <p className="text-[10px] leading-relaxed pb-1.5 pl-1" style={{ color: 'rgba(180,200,220,0.7)' }}>{feedback}</p>}
    </div>
  )
}

function StageBadge({ stage }: { stage: string }) {
  const color = STAGE_COLORS[stage] || STAGE_COLORS.idea
  return (
    <span className="text-[9px] font-bold tracking-widest uppercase px-2 py-0.5 rounded-full"
      style={{ color, background: `${color.replace('0.85', '0.12')}`, border: `1px solid ${color.replace('0.85', '0.3')}` }}>
      {stage}
    </span>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function FounderPage() {
  const router = useRouter()
  const [businesses, setBusinesses] = useState<BusinessCard[]>([])
  const [activeBusiness, setActiveBusiness] = useState<BusinessCard | null>(null)
  const [loadingHub, setLoadingHub] = useState(true)

  // New business modal
  const [showNewModal, setShowNewModal] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newStage, setNewStage] = useState('idea')
  const [newEmoji, setNewEmoji] = useState('🚀')
  const [creatingBiz, setCreatingBiz] = useState(false)

  // Archive + lifecycle (Phase 1)
  const [archived, setArchived] = useState<BusinessCard[]>([])
  const [showArchived, setShowArchived] = useState(false)
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<BusinessCard | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Edit-details modal (Phase 1) — works from hub card menu + dashboard header
  const [editBiz, setEditBiz] = useState<BusinessCard | null>(null)
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editStage, setEditStage] = useState('idea')
  const [editEmoji, setEditEmoji] = useState('🚀')
  const [editPriority, setEditPriority] = useState<string>('active')
  const [editConviction, setEditConviction] = useState<number>(0)
  const [savingEdit, setSavingEdit] = useState(false)

  // Hub search / filter / sort + compare (Phase 4)
  const [hubSearch, setHubSearch] = useState('')
  const [hubStageFilter, setHubStageFilter] = useState<string>('all')
  const [hubSort, setHubSort] = useState<'recent' | 'priority' | 'conviction' | 'name'>('priority')
  const [compareMode, setCompareMode] = useState(false)
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [showCompare, setShowCompare] = useState(false)

  // Business dashboard state
  const [tab, setTab] = useState<Tab>('overview')
  const [canvasTab, setCanvasTab] = useState<CanvasTab>('bmc')

  // Overview
  const [tasks, setTasks] = useState<Task[]>([])
  const [calEvents, setCalEvents] = useState<CalEvent[]>([])
  const [newTask, setNewTask] = useState('')
  const [newTaskPriority, setNewTaskPriority] = useState('medium')
  const [addingTask, setAddingTask] = useState(false)

  // Canvas
  const [bmc, setBmc] = useState<BMC>({})
  const [vpc, setVpc] = useState<VPC>({})
  const [canvasSaving, setCanvasSaving] = useState(false)
  const canvasSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Plan
  const [planContent, setPlanContent] = useState('')
  const [planSaving, setPlanSaving] = useState(false)
  const [planFeedback, setPlanFeedback] = useState('')
  const [planFeedbackLoading, setPlanFeedbackLoading] = useState(false)
  const [planLastSaved, setPlanLastSaved] = useState<string | null>(null)

  // Pitch
  const [pitchSessions, setPitchSessions] = useState<PitchSession[]>([])
  const [pitchType, setPitchType] = useState<PitchType>('elevator')
  const [pitchRecording, setPitchRecording] = useState(false)
  const [pitchCancelling, setPitchCancelling] = useState(false)
  const [pitchProcessing, setPitchProcessing] = useState(false)
  const [pitchSeconds, setPitchSeconds] = useState(0)
  const [pitchError, setPitchError] = useState('')
  const [expandedPitch, setExpandedPitch] = useState<string | null>(null)
  const pitchRecorderRef = useRef<MediaRecorder | null>(null)
  const pitchChunksRef = useRef<BlobPart[]>([])
  const pitchStreamRef = useRef<MediaStream | null>(null)
  const pitchTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Files
  const [files, setFiles] = useState<BusinessFile[]>([])
  const [uploadingFile, setUploadingFile] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Metrics
  type BusinessMetrics = {
    mrr: number; arr: number; cac: number; ltv: number
    customerCount: number; churnRate: number
    interviews: number; signups: number; waitlist: number
    history: { month: string; mrr: number }[]
  }
  const [metrics, setMetrics] = useState<BusinessMetrics>({ mrr: 0, arr: 0, cac: 0, ltv: 0, customerCount: 0, churnRate: 0, interviews: 0, signups: 0, waitlist: 0, history: [] })
  const [metricsInput, setMetricsInput] = useState({ mrr: '', cac: '', ltv: '', customerCount: '', churnRate: '', interviews: '', signups: '', waitlist: '' })
  const [metricsSaving, setMetricsSaving] = useState(false)
  const [revenueModeOverride, setRevenueModeOverride] = useState(false)

  // Phase 4 — milestones, notes, originating brain dumps
  const [milestones, setMilestones] = useState<Milestone[]>([])
  const [newMilestone, setNewMilestone] = useState('')
  const [notes, setNotes] = useState<BizNote[]>([])
  const [originDumps, setOriginDumps] = useState<OriginDump[]>([])

  // Edit business name inline
  const [editingName, setEditingName] = useState(false)
  const [editNameVal, setEditNameVal] = useState('')

  const today = format(new Date(), 'yyyy-MM-dd')

  // ── Load hub ───────────────────────────────────────────────────────────────

  useEffect(() => {
    fetch('/api/businesses')
      .then(r => r.json())
      .then(d => { setBusinesses(Array.isArray(d) ? d : []); setLoadingHub(false) })
      .catch(() => setLoadingHub(false))
  }, [])

  useEffect(() => {
    if (!showArchived) return
    fetch('/api/businesses?archived=true')
      .then(r => r.json())
      .then(d => setArchived(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [showArchived])

  // Close any open card menu on outside click
  useEffect(() => {
    if (!menuOpenId) return
    const close = () => setMenuOpenId(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menuOpenId])

  // ── Load per-business data ─────────────────────────────────────────────────

  useEffect(() => {
    if (!activeBusiness) return
    const id = activeBusiness.id

    // Tasks linked to this venture (Task.businessId)
    fetch(`/api/tasks?businessId=${id}`)
      .then(r => r.json())
      .then(d => setTasks(Array.isArray(d) ? d : []))
      .catch(() => {})

    fetch('/api/google/calendar?days=7')
      .then(r => r.json()).then(d => setCalEvents(Array.isArray(d) ? d.slice(0, 5) : [])).catch(() => {})

    fetch(`/api/businesses/${id}/canvas`)
      .then(r => r.json()).then(d => { setBmc(d.bmc ?? {}); setVpc(d.vpc ?? {}) }).catch(() => {})

    fetch(`/api/businesses/${id}/plan`)
      .then(r => r.json()).then(d => {
        setPlanContent(d.content ?? '')
        if (d.updatedAt) setPlanLastSaved(format(new Date(d.updatedAt), 'MMM d, h:mm a'))
      }).catch(() => {})

    fetch(`/api/businesses/${id}/pitch`)
      .then(r => r.json()).then(d => setPitchSessions(Array.isArray(d) ? d : [])).catch(() => {})

    fetch(`/api/businesses/${id}/files`)
      .then(r => r.json()).then(d => setFiles(Array.isArray(d) ? d : [])).catch(() => {})

    fetch(`/api/businesses/${id}/metrics`)
      .then(r => r.json())
      .then(d => {
        setMetrics(d)
        setMetricsInput({ mrr: String(d.mrr || ''), cac: String(d.cac || ''), ltv: String(d.ltv || ''), customerCount: String(d.customerCount || ''), churnRate: String(d.churnRate || ''), interviews: String(d.interviews || ''), signups: String(d.signups || ''), waitlist: String(d.waitlist || '') })
      }).catch(() => {})

    fetch(`/api/businesses/${id}/milestones`)
      .then(r => r.json()).then(d => setMilestones(Array.isArray(d) ? d : [])).catch(() => {})

    fetch(`/api/businesses/${id}/notes`)
      .then(r => r.json()).then(d => setNotes(Array.isArray(d) ? d : [])).catch(() => {})

    fetch(`/api/businesses/${id}/braindumps`)
      .then(r => r.json()).then(d => setOriginDumps(Array.isArray(d) ? d : [])).catch(() => {})
  }, [activeBusiness])

  // ── Business CRUD ──────────────────────────────────────────────────────────

  const createBusiness = async () => {
    if (!newName.trim()) return
    setCreatingBiz(true)
    try {
      const res = await fetch('/api/businesses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim(), description: newDesc.trim(), stage: newStage, emoji: newEmoji }),
      })
      const biz = await res.json()
      if (!res.ok || biz.error) return
      setBusinesses(prev => [...prev, { ...biz, fileCount: 0, pitchCount: 0, avgPitchScore: null }])
      setShowNewModal(false)
      setNewName(''); setNewDesc(''); setNewStage('idea'); setNewEmoji('🚀')
    } catch { /* ignore */ } finally { setCreatingBiz(false) }
  }

  // ── Archive / restore / permanent delete ───────────────────────────────────

  const archiveBusiness = async (biz: BusinessCard) => {
    setMenuOpenId(null)
    setBusinesses(prev => prev.filter(b => b.id !== biz.id))
    setArchived(prev => [{ ...biz, isActive: false }, ...prev.filter(b => b.id !== biz.id)])
    if (activeBusiness?.id === biz.id) goBack()
    await fetch(`/api/businesses/${biz.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: false }),
    }).catch(() => {})
  }

  const restoreBusiness = async (biz: BusinessCard) => {
    setArchived(prev => prev.filter(b => b.id !== biz.id))
    setBusinesses(prev => [...prev, { ...biz, isActive: true }])
    await fetch(`/api/businesses/${biz.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: true }),
    }).catch(() => {})
  }

  const permanentDelete = async () => {
    if (!confirmDelete) return
    setDeleting(true)
    const id = confirmDelete.id
    try {
      await fetch(`/api/businesses/${id}?permanent=true`, { method: 'DELETE' })
      setBusinesses(prev => prev.filter(b => b.id !== id))
      setArchived(prev => prev.filter(b => b.id !== id))
      setCompareIds(prev => prev.filter(c => c !== id))
      if (activeBusiness?.id === id) goBack()
      setConfirmDelete(null)
    } catch { /* ignore */ } finally { setDeleting(false) }
  }

  // ── Edit metadata (name / emoji / desc / stage / priority / conviction) ─────

  const openEdit = (biz: BusinessCard) => {
    setMenuOpenId(null)
    setEditBiz(biz)
    setEditName(biz.name)
    setEditDesc(biz.description || '')
    setEditStage(biz.stage)
    setEditEmoji(biz.emoji)
    setEditPriority(biz.priority || 'active')
    setEditConviction(biz.conviction ?? 0)
  }

  const saveEdit = async () => {
    if (!editBiz || !editName.trim()) return
    setSavingEdit(true)
    const patch = {
      name: editName.trim(),
      description: editDesc.trim(),
      stage: editStage,
      emoji: editEmoji,
      priority: editPriority,
      conviction: editConviction || null,
    }
    try {
      await fetch(`/api/businesses/${editBiz.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
      })
      const apply = (b: BusinessCard) => b.id === editBiz.id ? { ...b, ...patch } : b
      setBusinesses(prev => prev.map(apply))
      setArchived(prev => prev.map(apply))
      if (activeBusiness?.id === editBiz.id) setActiveBusiness(prev => prev ? { ...prev, ...patch } : prev)
      setEditBiz(null)
    } catch { /* ignore */ } finally { setSavingEdit(false) }
  }

  const saveBusinessName = async () => {
    if (!activeBusiness || !editNameVal.trim()) { setEditingName(false); return }
    await fetch(`/api/businesses/${activeBusiness.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editNameVal.trim() }),
    }).catch(() => {})
    const updated = { ...activeBusiness, name: editNameVal.trim() }
    setActiveBusiness(updated)
    setBusinesses(prev => prev.map(b => b.id === activeBusiness.id ? { ...b, name: editNameVal.trim() } : b))
    setEditingName(false)
  }

  const saveMetrics = async () => {
    if (!activeBusiness) return
    setMetricsSaving(true)
    const mrr = parseFloat(metricsInput.mrr) || 0
    const cac = parseFloat(metricsInput.cac) || 0
    const ltv = parseFloat(metricsInput.ltv) || 0
    const customerCount = parseInt(metricsInput.customerCount) || 0
    const churnRate = parseFloat(metricsInput.churnRate) || 0
    const interviews = parseInt(metricsInput.interviews) || 0
    const signups = parseInt(metricsInput.signups) || 0
    const waitlist = parseInt(metricsInput.waitlist) || 0
    try {
      const res = await fetch(`/api/businesses/${activeBusiness.id}/metrics`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mrr, arr: mrr * 12, cac, ltv, customerCount, churnRate, interviews, signups, waitlist }),
      })
      const d = await res.json()
      setMetrics(d)
    } catch { /* ignore */ } finally { setMetricsSaving(false) }
  }

  const drillIn = (biz: BusinessCard) => {
    setActiveBusiness(biz)
    setTab('overview')
    setBmc({}); setVpc({}); setPlanContent(''); setPlanFeedback('')
    setPitchSessions([]); setFiles([]); setTasks([]); setCalEvents([])
    setMetrics({ mrr: 0, arr: 0, cac: 0, ltv: 0, customerCount: 0, churnRate: 0, interviews: 0, signups: 0, waitlist: 0, history: [] })
    setMetricsInput({ mrr: '', cac: '', ltv: '', customerCount: '', churnRate: '', interviews: '', signups: '', waitlist: '' })
    setMilestones([]); setNotes([]); setOriginDumps([]); setNewMilestone('')
    setRevenueModeOverride(false)
  }

  const reloadPitchSessions = useCallback((businessId: string) => {
    fetch(`/api/businesses/${businessId}/pitch`)
      .then(r => r.json())
      .then(d => setPitchSessions(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [])

  /** Open a venture tab — avoids wiping pitch history when already on the same venture (notepad @-links). */
  const openVentureView = useCallback((biz: BusinessCard, nav?: { tab?: Tab; pitchId?: string }) => {
    const sameVenture = activeBusiness?.id === biz.id
    if (!sameVenture) drillIn(biz)
    if (nav?.tab) setTab(nav.tab)
    if (nav?.pitchId) setExpandedPitch(nav.pitchId)
    else if (nav?.tab === 'pitch') setExpandedPitch(null)
    if (sameVenture && nav?.tab === 'pitch') reloadPitchSessions(biz.id)
  }, [activeBusiness, reloadPitchSessions])

  const goBack = () => {
    setActiveBusiness(null)
    setEditingName(false)
  }

  // Open focus venture / pitch tab when Anima uiCommands set sessionStorage
  useEffect(() => {
    if (loadingHub || businesses.length === 0) return
    try {
      const openId = sessionStorage.getItem('anima-open-venture-id')
      const founderTab = sessionStorage.getItem('anima-founder-tab') as Tab | null
      const expandPitchId = sessionStorage.getItem('anima-expand-pitch-id')
      if (founderTab && ['overview', 'canvas', 'plan', 'pitch', 'files', 'metrics', 'crm', 'tasks', 'notepad'].includes(founderTab)) {
        sessionStorage.removeItem('anima-founder-tab')
        if (openId) {
          sessionStorage.removeItem('anima-open-venture-id')
          const biz = businesses.find(b => b.id === openId)
          if (biz) {
            sessionStorage.removeItem('anima-expand-pitch-id')
            openVentureView(biz, { tab: founderTab, pitchId: expandPitchId || undefined })
            return
          }
        }
        setTab(founderTab)
        if (expandPitchId) {
          sessionStorage.removeItem('anima-expand-pitch-id')
          setExpandedPitch(expandPitchId)
        }
      }
      if (!openId) return
      sessionStorage.removeItem('anima-open-venture-id')
      const biz = businesses.find(b => b.id === openId)
      if (biz) drillIn(biz)
    } catch { /* ignore */ }
  }, [loadingHub, businesses, openVentureView])

  // Notepad @-chip clicks — switch tab without clearing pitch history on same venture
  useEffect(() => {
    const handler = (e: Event) => {
      const { businessId, tab: navTab, pitchId } = (e as CustomEvent<{ businessId: string; tab: Tab; pitchId?: string }>).detail
      if (!businessId) return
      const biz = businesses.find(b => b.id === businessId)
      if (!biz) return
      const tabOk = navTab && ['overview', 'canvas', 'plan', 'pitch', 'files', 'metrics', 'crm', 'tasks', 'notepad'].includes(navTab)
        ? navTab
        : undefined
      openVentureView(biz, { tab: tabOk, pitchId: pitchId?.trim() || undefined })
    }
    window.addEventListener('anima:founder-navigate', handler)
    return () => window.removeEventListener('anima:founder-navigate', handler)
  }, [businesses, openVentureView])

  // Deep links from notepad @refs (?venture=&tab=&pitch=) — e.g. opened from another route
  // Uses window.location.search directly to avoid useSearchParams() Suspense requirement
  useEffect(() => {
    if (loadingHub || businesses.length === 0) return
    const params = new URLSearchParams(window.location.search)
    const ventureFromUrl = params.get('venture')
    const tabFromUrl = params.get('tab')
    const pitchFromUrl = params.get('pitch')?.trim() || undefined
    if (!ventureFromUrl) return
    const biz = businesses.find(b => b.id === ventureFromUrl)
    if (!biz) return
    const tabParam = tabFromUrl && ['overview', 'canvas', 'plan', 'pitch', 'files', 'metrics', 'crm', 'tasks', 'notepad'].includes(tabFromUrl)
      ? (tabFromUrl as Tab)
      : undefined
    openVentureView(biz, { tab: tabParam, pitchId: pitchFromUrl })
    router.replace('/founder')
  }, [loadingHub, businesses, openVentureView, router])

  // Refresh pitch history when voice saves a session (same pipeline as Pitch recorder)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ businessId: string; sessionId: string }>).detail
      if (!detail?.businessId) return
      const biz = businesses.find(b => b.id === detail.businessId)
      if (biz && (!activeBusiness || activeBusiness.id !== biz.id)) drillIn(biz)
      fetch(`/api/businesses/${detail.businessId}/pitch`)
        .then(r => r.json())
        .then(d => {
          setPitchSessions(Array.isArray(d) ? d : [])
          setTab('pitch')
          if (detail.sessionId) setExpandedPitch(detail.sessionId)
        })
        .catch(() => {})
    }
    window.addEventListener('anima:pitch-saved', handler)
    return () => window.removeEventListener('anima:pitch-saved', handler)
  }, [businesses, activeBusiness])

  // Auto-revert pitchCancelling after 5 seconds
  useEffect(() => {
    if (!pitchCancelling) return
    const t = setTimeout(() => setPitchCancelling(false), 5000)
    return () => clearTimeout(t)
  }, [pitchCancelling])

  // Unmount cleanup — stop any live recorder / mic tracks and clear timers so they don't leak
  useEffect(() => () => {
    pitchStreamRef.current?.getTracks().forEach(t => t.stop())
    const rec = pitchRecorderRef.current
    if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.ondataavailable = null; rec.stop() }
    if (pitchTimerRef.current) { clearInterval(pitchTimerRef.current); pitchTimerRef.current = null }
    if (canvasSaveTimer.current) { clearTimeout(canvasSaveTimer.current); canvasSaveTimer.current = null }
  }, [])

  // ── Tasks ──────────────────────────────────────────────────────────────────

  const addTask = async () => {
    if (!newTask.trim() || !activeBusiness) return
    setAddingTask(true)
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTask.trim(),
          category: 'entrepreneurship',
          priority: newTaskPriority,
          date: today,
          type: 'daily',
          recurring: false,
          businessId: activeBusiness.id,
          tags: [activeBusiness.name.toLowerCase().replace(/\s+/g, '-').slice(0, 20), 'entrepreneurship'],
        }),
      })
      const t = await res.json()
      if (!res.ok || t.error) return
      setTasks(prev => [t, ...prev])
      setNewTask('')
    } catch { /* ignore */ } finally { setAddingTask(false) }
  }

  const toggleTask = async (id: string, done: boolean) => {
    setTasks(prev => prev.map(t => t.id === id ? { ...t, completed: done } : t))
    await fetch('/api/tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, completed: done }) }).catch(() => {})
  }

  const deleteTask = async (id: string) => {
    setTasks(prev => prev.filter(t => t.id !== id))
    await fetch(`/api/tasks?id=${id}`, { method: 'DELETE' }).catch(() => {})
  }

  // ── Milestones ─────────────────────────────────────────────────────────────

  const addMilestone = async () => {
    if (!newMilestone.trim() || !activeBusiness) return
    const title = newMilestone.trim()
    setNewMilestone('')
    try {
      const res = await fetch(`/api/businesses/${activeBusiness.id}/milestones`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }),
      })
      const m = await res.json()
      if (!res.ok || m.error) { setNewMilestone(title); return }
      setMilestones(prev => [...prev, m])
    } catch { setNewMilestone(title) }
  }

  const toggleMilestone = async (id: string, done: boolean) => {
    setMilestones(prev => prev.map(m => m.id === id ? { ...m, done } : m))
    await fetch(`/api/businesses/${activeBusiness!.id}/milestones`, { // eslint-disable-line @typescript-eslint/no-non-null-assertion
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ milestoneId: id, done }),
    }).catch(() => {})
  }

  const deleteMilestone = async (id: string) => {
    setMilestones(prev => prev.filter(m => m.id !== id))
    await fetch(`/api/businesses/${activeBusiness!.id}/milestones?milestoneId=${id}`, { method: 'DELETE' }).catch(() => {}) // eslint-disable-line @typescript-eslint/no-non-null-assertion
  }

  // ── Canvas ─────────────────────────────────────────────────────────────────

  const saveCanvas = useCallback((newBmc: BMC, newVpc: VPC) => {
    if (!activeBusiness) return
    if (canvasSaveTimer.current) clearTimeout(canvasSaveTimer.current)
    canvasSaveTimer.current = setTimeout(async () => {
      setCanvasSaving(true)
      await fetch(`/api/businesses/${activeBusiness.id}/canvas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bmc: newBmc, vpc: newVpc }),
      }).catch(() => {})
      setCanvasSaving(false)
    }, 1500)
  }, [activeBusiness])

  const updateBmc = (key: string, val: string) => { const next = { ...bmc, [key]: val }; setBmc(next); saveCanvas(next, vpc) }
  const updateVpc = (key: string, val: string) => { const next = { ...vpc, [key]: val }; setVpc(next); saveCanvas(bmc, next) }

  // ── Plan ───────────────────────────────────────────────────────────────────

  const savePlan = async () => {
    if (!activeBusiness) return
    setPlanSaving(true)
    try {
      const res = await fetch(`/api/businesses/${activeBusiness.id}/plan`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: planContent }),
      })
      const d = await res.json()
      if (d.updatedAt) setPlanLastSaved(format(new Date(d.updatedAt), 'MMM d, h:mm a'))
    } catch { /* ignore */ } finally { setPlanSaving(false) }
  }

  const getPlanFeedback = async () => {
    if (!planContent.trim() || !activeBusiness) return
    setPlanFeedbackLoading(true); setPlanFeedback('')
    try {
      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `Please review my business plan for ${activeBusiness.name} and give specific, actionable feedback. Focus on: clarity of value proposition, market opportunity, revenue model viability, and missing elements.\n\nBUSINESS PLAN:\n${planContent}` }),
      })
      const d = await res.json()
      setPlanFeedback(d.response || d.content || '')
    } catch { /* ignore */ } finally { setPlanFeedbackLoading(false) }
  }

  // ── Pitch ──────────────────────────────────────────────────────────────────

  const startPitch = async () => {
    // Re-entrancy guard — two rapid clicks must not both call getUserMedia and orphan the first stream
    if (pitchRecorderRef.current || pitchRecording) return
    setPitchError('')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } })
    } catch { setPitchError('Microphone access denied.'); return }
    pitchStreamRef.current = stream
    pitchChunksRef.current = []
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m)) || ''
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
    pitchRecorderRef.current = recorder
    recorder.ondataavailable = e => { if (e.data.size > 0) pitchChunksRef.current.push(e.data) }
    recorder.start(250)
    setPitchRecording(true); setPitchSeconds(0)
    pitchTimerRef.current = setInterval(() => setPitchSeconds(s => s + 1), 1000)
  }

  const stopPitch = async () => {
    if (pitchTimerRef.current) { clearInterval(pitchTimerRef.current); pitchTimerRef.current = null }
    setPitchRecording(false); setPitchProcessing(true)
    const recorder = pitchRecorderRef.current
    const stream = pitchStreamRef.current
    const duration = pitchSeconds
    // If already inactive, just clean up mic + refs and bail
    if (!recorder || recorder.state === 'inactive') {
      stream?.getTracks().forEach(t => t.stop())
      pitchRecorderRef.current = null
      pitchStreamRef.current = null
      setPitchProcessing(false)
      return
    }
    recorder.onstop = async () => {
      const mime = (recorder.mimeType || 'audio/webm').split(';')[0]
      const blob = new Blob(pitchChunksRef.current, { type: mime })
      if (blob.size < 500) { setPitchProcessing(false); setPitchError('Recording too short — try again.'); return }
      const reader = new FileReader()
      reader.onload = async () => {
        const audioData = (reader.result as string).split(',')[1]
        try {
          const res = await fetch(`/api/businesses/${activeBusiness!.id}/pitch`, { // eslint-disable-line
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioData, mimeType: mime, duration, pitchType }),
          })
          const data = await res.json()
          if (!res.ok || data.error) { setPitchError(data.error || 'Analysis failed — try again.'); setPitchProcessing(false); return }
          setPitchSessions(prev => [data, ...prev])
          setExpandedPitch(data.id)
        } catch { setPitchError('Analysis failed — try again.') }
        finally { setPitchProcessing(false) }
      }
      reader.readAsDataURL(blob)
    }
    // Stop the recorder BEFORE stopping mic tracks — stopping tracks first can trigger the
    // recorder's async stop and drop the final chunk. onstop uses the local `recorder`, so
    // nulling the refs synchronously here is safe and won't lose the recording.
    recorder.stop()
    stream?.getTracks().forEach(t => t.stop())
    pitchRecorderRef.current = null
    pitchStreamRef.current = null
  }

  const cancelPitch = () => {
    if (pitchTimerRef.current) { clearInterval(pitchTimerRef.current); pitchTimerRef.current = null }
    const recorder = pitchRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null
      // Detach ondataavailable so a final flush on stop() can't push a stale chunk
      recorder.ondataavailable = null
      recorder.stop()
    }
    pitchChunksRef.current = []
    pitchStreamRef.current?.getTracks().forEach(t => t.stop())
    pitchRecorderRef.current = null
    setPitchRecording(false)
    setPitchSeconds(0)
    setPitchCancelling(false)
  }

  // ── Files ──────────────────────────────────────────────────────────────────

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !activeBusiness) return
    setUploadingFile(true); setUploadError('')

    const MAX_BYTES = 2 * 1024 * 1024 // 2 MB limit
    if (file.size > MAX_BYTES) {
      setUploadError('File too large — max 2 MB')
      setUploadingFile(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
    const isPdf = ext === 'pdf'

    try {
      let content = ''
      let base64: string | undefined

      if (isPdf) {
        const arrBuf = await file.arrayBuffer()
        const bytes = new Uint8Array(arrBuf)
        // Chunked base64 — spreading the whole buffer as fn args overflows the call stack (RangeError) on large PDFs
        let binary = ''
        const CHUNK = 8192
        for (let i = 0; i < bytes.length; i += CHUNK) {
          binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
        }
        base64 = btoa(binary)
      } else {
        content = await file.text()
      }

      const res = await fetch(`/api/businesses/${activeBusiness.id}/files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          fileType: isPdf ? 'pdf' : 'text',
          content: isPdf ? '' : content,
          base64: isPdf ? base64 : undefined,
          sizeBytes: file.size,
        }),
      })
      const saved = await res.json()
      if (saved.error) { setUploadError(saved.error); return }
      setFiles(prev => [saved, ...prev])
      setActiveBusiness(prev => prev ? { ...prev, fileCount: prev.fileCount + 1 } : prev)
      setBusinesses(prev => prev.map(b => b.id === activeBusiness.id ? { ...b, fileCount: b.fileCount + 1 } : b))
    } catch { setUploadError('Upload failed — try again.') }
    finally {
      setUploadingFile(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const deleteFile = async (fileId: string) => {
    if (!activeBusiness) return
    setFiles(prev => prev.filter(f => f.id !== fileId))
    setActiveBusiness(prev => prev ? { ...prev, fileCount: Math.max(0, prev.fileCount - 1) } : prev)
    await fetch(`/api/businesses/${activeBusiness.id}/files`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileId }),
    }).catch(() => {})
  }

  const fmtSec = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  const fmtBytes = (b: number) => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`

  const FILE_ICONS: Record<string, string> = { pdf: '📄', text: '📝', md: '📝', docx: '📃' }

  // ── Render: Hub ────────────────────────────────────────────────────────────

  if (!activeBusiness) {
    return (
      <div className="space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-brand text-3xl md:text-4xl tracking-wide" style={{ color: '#C8A048', textShadow: '0 0 24px rgba(200,160,72,0.35)' }}>
              Founder OS
            </h1>
            <p className="text-xs mt-0.5 tracking-widest uppercase font-semibold" style={{ color: 'rgba(200,160,72,0.4)' }}>
              Your portfolio of ventures
            </p>
          </div>
          <div className="flex items-center gap-2">
            {businesses.length > 1 && (
              <button
                onClick={() => { setCompareMode(v => !v); setCompareIds([]) }}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-[11px] font-bold tracking-wider uppercase transition-all"
                style={compareMode
                  ? { background: 'rgba(90,160,200,0.16)', border: '1px solid rgba(90,160,200,0.4)', color: 'rgba(120,180,220,0.95)' }
                  : { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(130,160,200,0.55)' }}
              >
                <GitCompare size={13} />Compare
              </button>
            )}
            <button
              onClick={() => setShowNewModal(true)}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-[11px] font-bold tracking-wider uppercase transition-all hover:scale-105"
              style={{ background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
            >
              <Plus size={13} />New Business
            </button>
          </div>
        </div>

        {/* Toolbar: search / stage filter / sort */}
        {!loadingHub && businesses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-[180px] px-3 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <Search size={13} style={{ color: 'rgba(130,160,200,0.45)' }} />
              <input
                value={hubSearch}
                onChange={e => setHubSearch(e.target.value)}
                placeholder="Search ventures…"
                className="flex-1 bg-transparent text-xs outline-none"
                style={{ color: 'var(--color-espresso-light)' }}
              />
              {hubSearch && <button onClick={() => setHubSearch('')}><X size={12} style={{ color: 'rgba(130,160,200,0.4)' }} /></button>}
            </div>
            <select
              value={hubStageFilter}
              onChange={e => setHubStageFilter(e.target.value)}
              className="px-3 py-2 rounded-xl text-[11px] font-semibold uppercase tracking-wider outline-none cursor-pointer"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(130,160,200,0.7)' }}
            >
              <option value="all">All stages</option>
              {STAGES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select
              value={hubSort}
              onChange={e => setHubSort(e.target.value as typeof hubSort)}
              className="px-3 py-2 rounded-xl text-[11px] font-semibold uppercase tracking-wider outline-none cursor-pointer"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(130,160,200,0.7)' }}
            >
              <option value="priority">Sort: Priority</option>
              <option value="conviction">Sort: Conviction</option>
              <option value="recent">Sort: Recent</option>
              <option value="name">Sort: Name</option>
            </select>
          </div>
        )}

        {loadingHub ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1].map(i => <div key={i} className="card-warm p-5 h-36 animate-pulse" style={{ opacity: 0.5 }} />)}
          </div>
        ) : businesses.length === 0 ? (
          <div className="card-warm flex flex-col items-center justify-center text-center py-16 px-6 gap-3">
            <div className="flex items-center justify-center w-14 h-14 rounded-2xl" style={{ background: 'rgba(200,160,72,0.1)', border: '1px solid rgba(200,160,72,0.25)' }}>
              <Briefcase size={24} style={{ color: 'rgba(200,160,72,0.7)' }} />
            </div>
            <p className="text-sm font-bold" style={{ color: 'var(--color-espresso-light)' }}>No ventures yet</p>
            <p className="text-xs max-w-xs leading-relaxed" style={{ color: 'var(--color-espresso-muted)' }}>
              Spin up your first idea — or just tell Anima &ldquo;I have a new business idea&rdquo; and she&rsquo;ll create one here.
            </p>
            <button
              onClick={() => setShowNewModal(true)}
              className="mt-1 flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-[11px] font-bold tracking-wider uppercase transition-all hover:scale-105"
              style={{ background: 'rgba(200,160,72,0.14)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
            >
              <Plus size={13} />New Business
            </button>
          </div>
        ) : (() => {
          const filtered = businesses
            .filter(b => hubStageFilter === 'all' || b.stage === hubStageFilter)
            .filter(b => {
              const q = hubSearch.trim().toLowerCase()
              return !q || b.name.toLowerCase().includes(q) || (b.description || '').toLowerCase().includes(q)
            })
          const sorted = [...filtered].sort((a, b) => {
            if (hubSort === 'name') return a.name.localeCompare(b.name)
            if (hubSort === 'conviction') return (b.conviction ?? -1) - (a.conviction ?? -1)
            if (hubSort === 'recent') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            const ra = PRIORITY_META[(a.priority || 'active') as VenturePriority]?.rank ?? 1
            const rb = PRIORITY_META[(b.priority || 'active') as VenturePriority]?.rank ?? 1
            return ra - rb
          })
          if (sorted.length === 0) return (
            <p className="text-center text-xs py-10" style={{ color: 'var(--color-espresso-muted)' }}>No ventures match your filters.</p>
          )
          return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sorted.map((biz, idx) => (
                <VentureCard
                  key={biz.id}
                  index={idx}
                  biz={biz}
                  compareMode={compareMode}
                  inCompare={compareIds.includes(biz.id)}
                  menuOpen={menuOpenId === biz.id}
                  onOpen={() => drillIn(biz)}
                  onToggleCompare={() => setCompareIds(prev => prev.includes(biz.id) ? prev.filter(c => c !== biz.id) : [...prev, biz.id])}
                  onMenuToggle={e => { e.stopPropagation(); setMenuOpenId(menuOpenId === biz.id ? null : biz.id) }}
                  onEdit={() => openEdit(biz)}
                  onArchive={() => archiveBusiness(biz)}
                  onDelete={() => { setMenuOpenId(null); setConfirmDelete(biz) }}
                />
              ))}
            </div>
          )
        })()}

        {/* Compare bar */}
        {compareMode && compareIds.length > 0 && (
          <div className="flex items-center justify-between gap-3 card-warm px-4 py-3">
            <p className="text-xs" style={{ color: 'var(--color-espresso-muted)' }}>{compareIds.length} selected</p>
            <button
              onClick={() => setShowCompare(true)}
              disabled={compareIds.length < 2}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-[11px] font-bold tracking-wider uppercase disabled:opacity-40"
              style={{ background: 'rgba(90,160,200,0.16)', border: '1px solid rgba(90,160,200,0.4)', color: 'rgba(120,180,220,0.95)' }}
            >
              <GitCompare size={13} />Compare {compareIds.length}
            </button>
          </div>
        )}

        {/* Archived section */}
        <div className="pt-2">
          <button
            onClick={() => setShowArchived(v => !v)}
            className="flex items-center gap-1.5 text-[11px] font-bold tracking-widest uppercase transition-opacity hover:opacity-80"
            style={{ color: 'rgba(130,160,200,0.5)' }}
          >
            <Archive size={12} />Archived
            {showArchived ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          {showArchived && (
            <div className="mt-3">
              {archived.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--color-espresso-muted)' }}>No archived ventures.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {archived.map(biz => (
                    <div key={biz.id} className="card-warm p-4 flex items-center justify-between gap-3" style={{ opacity: 0.75 }}>
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-xl leading-none">{biz.emoji}</span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold leading-tight truncate" style={{ color: 'var(--color-espresso-light)' }}>{biz.name}</p>
                          <div className="mt-0.5"><StageBadge stage={biz.stage} /></div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          onClick={() => restoreBusiness(biz)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors hover:bg-white/5"
                          style={{ color: 'rgba(90,191,138,0.9)', border: '1px solid rgba(90,191,138,0.3)' }}
                        >
                          <RotateCcw size={11} />Restore
                        </button>
                        <button
                          onClick={() => setConfirmDelete(biz)}
                          className="p-1.5 rounded-lg transition-colors hover:bg-white/5"
                          style={{ color: '#C86070' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* New Business Modal */}
        <AnimatePresence>
          {showNewModal && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.7)' }}
              onClick={e => { if (e.target === e.currentTarget) setShowNewModal(false) }}
            >
              <motion.div
                initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}
                className="card-warm p-6 w-full max-w-md space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold tracking-widest uppercase" style={{ color: '#C8A048' }}>New Venture</h2>
                  <button onClick={() => setShowNewModal(false)}><X size={14} style={{ color: 'var(--color-espresso-muted)' }} /></button>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    value={newEmoji}
                    onChange={e => setNewEmoji(e.target.value)}
                    className="w-12 h-12 text-2xl text-center bg-transparent border rounded-xl outline-none"
                    style={{ borderColor: 'rgba(200,160,72,0.2)' }}
                    maxLength={2}
                  />
                  <input
                    value={newName}
                    onChange={e => setNewName(e.target.value)}
                    placeholder="Business name"
                    className="flex-1 bg-transparent border-b text-sm outline-none py-1.5 font-semibold"
                    style={{ borderColor: 'rgba(200,160,72,0.25)', color: 'var(--color-espresso-light)' }}
                    onKeyDown={e => e.key === 'Enter' && createBusiness()}
                    autoFocus
                  />
                </div>

                <textarea
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  rows={2}
                  className="w-full bg-transparent border-b text-xs outline-none py-1.5 resize-none"
                  style={{ borderColor: 'rgba(200,160,72,0.15)', color: 'var(--color-espresso-muted)' }}
                />

                <div className="flex items-center gap-2 flex-wrap">
                  {STAGES.map(s => (
                    <button
                      key={s}
                      onClick={() => setNewStage(s)}
                      className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all"
                      style={newStage === s
                        ? { background: `${STAGE_COLORS[s].replace('0.85', '0.18')}`, color: STAGE_COLORS[s], border: `1px solid ${STAGE_COLORS[s].replace('0.85', '0.4')}` }
                        : { background: 'rgba(255,255,255,0.03)', color: 'rgba(130,160,200,0.4)', border: '1px solid rgba(255,255,255,0.06)' }
                      }
                    >{s}</button>
                  ))}
                </div>

                <button
                  onClick={createBusiness}
                  disabled={creatingBiz || !newName.trim()}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm tracking-wider uppercase disabled:opacity-40"
                  style={{ background: 'rgba(200,160,72,0.14)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
                >
                  {creatingBiz ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  Create Venture
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Edit Details Modal */}
        <AnimatePresence>
          {editBiz && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.7)' }}
              onClick={e => { if (e.target === e.currentTarget) setEditBiz(null) }}
            >
              <motion.div
                initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}
                className="card-warm p-6 w-full max-w-md space-y-4 max-h-[90vh] overflow-y-auto"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold tracking-widest uppercase" style={{ color: '#C8A048' }}>Edit Venture</h2>
                  <button onClick={() => setEditBiz(null)}><X size={14} style={{ color: 'var(--color-espresso-muted)' }} /></button>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    value={editEmoji}
                    onChange={e => setEditEmoji(e.target.value)}
                    className="w-12 h-12 text-2xl text-center bg-transparent border rounded-xl outline-none"
                    style={{ borderColor: 'rgba(200,160,72,0.2)' }}
                    maxLength={2}
                  />
                  <input
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    placeholder="Business name"
                    className="flex-1 bg-transparent border-b text-sm outline-none py-1.5 font-semibold"
                    style={{ borderColor: 'rgba(200,160,72,0.25)', color: 'var(--color-espresso-light)' }}
                    autoFocus
                  />
                </div>

                <textarea
                  value={editDesc}
                  onChange={e => setEditDesc(e.target.value)}
                  placeholder="Short description"
                  rows={2}
                  className="w-full bg-transparent border-b text-xs outline-none py-1.5 resize-none"
                  style={{ borderColor: 'rgba(200,160,72,0.15)', color: 'var(--color-espresso-muted)' }}
                />

                <div>
                  <p className="text-[9px] font-bold tracking-widest uppercase mb-2" style={{ color: 'rgba(200,160,72,0.5)' }}>Stage</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {STAGES.map(s => (
                      <button
                        key={s}
                        onClick={() => setEditStage(s)}
                        className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all"
                        style={editStage === s
                          ? { background: `${STAGE_COLORS[s].replace('0.85', '0.18')}`, color: STAGE_COLORS[s], border: `1px solid ${STAGE_COLORS[s].replace('0.85', '0.4')}` }
                          : { background: 'rgba(255,255,255,0.03)', color: 'rgba(130,160,200,0.4)', border: '1px solid rgba(255,255,255,0.06)' }
                        }
                      >{s}</button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[9px] font-bold tracking-widest uppercase mb-2" style={{ color: 'rgba(200,160,72,0.5)' }}>Priority</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    {VENTURE_PRIORITIES.map(p => (
                      <button
                        key={p}
                        onClick={() => setEditPriority(p)}
                        className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all"
                        style={editPriority === p
                          ? { background: 'rgba(255,255,255,0.06)', color: PRIORITY_META[p].color, border: `1px solid ${PRIORITY_META[p].color}` }
                          : { background: 'rgba(255,255,255,0.03)', color: 'rgba(130,160,200,0.4)', border: '1px solid rgba(255,255,255,0.06)' }
                        }
                      >{PRIORITY_META[p].label}</button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-[9px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.5)' }}>Conviction</p>
                    <span className="text-xs font-bold" style={{ color: '#C8A048' }}>{editConviction || '—'}{editConviction ? '/10' : ''}</span>
                  </div>
                  <input
                    type="range" min={0} max={10} value={editConviction}
                    onChange={e => setEditConviction(parseInt(e.target.value))}
                    className="w-full accent-[#C8A048]"
                  />
                </div>

                <button
                  onClick={saveEdit}
                  disabled={savingEdit || !editName.trim()}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm tracking-wider uppercase disabled:opacity-40"
                  style={{ background: 'rgba(200,160,72,0.14)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
                >
                  {savingEdit ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Save Changes
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Delete Confirm Modal */}
        <AnimatePresence>
          {confirmDelete && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.7)' }}
              onClick={e => { if (e.target === e.currentTarget) setConfirmDelete(null) }}
            >
              <motion.div
                initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}
                className="card-warm p-6 w-full max-w-sm space-y-4"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center justify-center w-9 h-9 rounded-xl flex-shrink-0" style={{ background: 'rgba(200,90,90,0.12)', border: '1px solid rgba(200,90,90,0.3)' }}>
                    <AlertTriangle size={16} style={{ color: '#C86070' }} />
                  </div>
                  <h2 className="text-sm font-bold" style={{ color: 'var(--color-espresso-light)' }}>Delete {confirmDelete.name}?</h2>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-espresso-muted)' }}>
                  This permanently deletes the venture and <strong>all its data</strong> — canvas, plan, pitches, files, metrics, milestones, notes, and CRM. This cannot be undone. Linked tasks will be unlinked, not deleted.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setConfirmDelete(null)}
                    className="flex-1 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-colors hover:bg-white/5"
                    style={{ border: '1px solid rgba(255,255,255,0.1)', color: 'var(--color-espresso-muted)' }}
                  >Cancel</button>
                  <button
                    onClick={permanentDelete}
                    disabled={deleting}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase disabled:opacity-50"
                    style={{ background: 'rgba(200,90,90,0.16)', border: '1px solid rgba(200,90,90,0.4)', color: '#C86070' }}
                  >
                    {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}Delete
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Compare Modal */}
        <AnimatePresence>
          {showCompare && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.75)' }}
              onClick={e => { if (e.target === e.currentTarget) setShowCompare(false) }}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
                className="card-warm p-6 w-full max-w-3xl space-y-4 max-h-[90vh] overflow-y-auto"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold tracking-widest uppercase" style={{ color: '#C8A048' }}>Compare Ventures</h2>
                  <button onClick={() => setShowCompare(false)}><X size={14} style={{ color: 'var(--color-espresso-muted)' }} /></button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs" style={{ color: 'var(--color-espresso-light)' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid rgba(200,160,72,0.15)' }}>
                        <th className="text-left py-2 pr-3 font-semibold" style={{ color: 'rgba(200,160,72,0.6)' }}>Metric</th>
                        {businesses.filter(b => compareIds.includes(b.id)).map(b => (
                          <th key={b.id} className="text-left py-2 px-3 font-bold whitespace-nowrap">{b.emoji} {b.name}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {([
                        ['Stage', (b: BusinessCard) => b.stage],
                        ['Priority', (b: BusinessCard) => PRIORITY_META[(b.priority || 'active') as VenturePriority]?.label ?? b.priority],
                        ['Conviction', (b: BusinessCard) => b.conviction ? `${b.conviction}/10` : '—'],
                        ['Files', (b: BusinessCard) => b.fileCount],
                        ['Pitches', (b: BusinessCard) => b.pitchCount],
                        ['Avg pitch', (b: BusinessCard) => b.avgPitchScore ?? '—'],
                        ['Created', (b: BusinessCard) => format(new Date(b.createdAt), 'MMM yyyy')],
                      ] as [string, (b: BusinessCard) => React.ReactNode][]).map(([label, fn]) => (
                        <tr key={label} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                          <td className="py-2 pr-3 font-semibold" style={{ color: 'var(--color-espresso-muted)' }}>{label}</td>
                          {businesses.filter(b => compareIds.includes(b.id)).map(b => (
                            <td key={b.id} className="py-2 px-3 capitalize">{fn(b)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }

  // ── Render: Business Dashboard ─────────────────────────────────────────────

  const dashTabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <Briefcase size={13} /> },
    { id: 'notepad',  label: 'Notepad',  icon: <StickyNote size={13} /> },
    { id: 'canvas',   label: 'Canvases', icon: <CheckSquare size={13} /> },
    { id: 'plan',     label: 'Plan',     icon: <Save size={13} /> },
    { id: 'pitch',    label: 'Pitch',    icon: <Mic size={13} /> },
    { id: 'files',    label: 'Files',    icon: <FileText size={13} /> },
    { id: 'metrics',  label: 'Metrics',  icon: <TrendingUp size={13} /> },
    { id: 'crm',      label: 'CRM',      icon: <Network size={13} /> },
    { id: 'tasks',    label: 'Tasks',    icon: <CheckSquare size={13} /> },
  ]

  return (
    <div className="space-y-6">
      {/* Business header */}
      <div className="space-y-3">
        <button onClick={goBack} className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase transition-opacity hover:opacity-80" style={{ color: 'rgba(200,160,72,0.5)' }}>
          <ArrowLeft size={12} />Ventures
        </button>

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-3xl leading-none">{activeBusiness.emoji}</span>
            <div>
              {editingName ? (
                <div className="flex items-center gap-2">
                  <input
                    value={editNameVal}
                    onChange={e => setEditNameVal(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') saveBusinessName(); if (e.key === 'Escape') setEditingName(false) }}
                    className="bg-transparent border-b text-xl font-bold outline-none"
                    style={{ borderColor: 'rgba(200,160,72,0.4)', color: '#C8A048' }}
                    autoFocus
                  />
                  <button onClick={saveBusinessName}><Check size={14} style={{ color: '#5ABF8A' }} /></button>
                  <button onClick={() => setEditingName(false)}><X size={14} style={{ color: 'var(--color-espresso-muted)' }} /></button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <h1 className="font-brand text-2xl md:text-3xl tracking-wide" style={{ color: '#C8A048', textShadow: '0 0 24px rgba(200,160,72,0.35)' }}>
                    {activeBusiness.name}
                  </h1>
                  <button onClick={() => { setEditNameVal(activeBusiness.name); setEditingName(true) }} className="opacity-30 hover:opacity-70 transition-opacity">
                    <Edit2 size={12} style={{ color: 'rgba(200,160,72,0.8)' }} />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-1.5 mt-1">
                <StageBadge stage={activeBusiness.stage} />
                {activeBusiness.priority && activeBusiness.priority !== 'active' && (
                  <span className="text-[8px] font-bold tracking-widest uppercase px-1.5 py-0.5 rounded-full" style={{ color: PRIORITY_META[(activeBusiness.priority || 'active') as VenturePriority].color, background: 'rgba(255,255,255,0.04)', border: `1px solid ${PRIORITY_META[(activeBusiness.priority || 'active') as VenturePriority].color}` }}>
                    {PRIORITY_META[(activeBusiness.priority || 'active') as VenturePriority].label}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Header actions */}
          <div className="flex items-center gap-1">
            <button onClick={() => openEdit(activeBusiness)} title="Edit details" className="p-2 rounded-lg transition-colors hover:bg-white/5" style={{ color: 'rgba(200,160,72,0.7)' }}>
              <Settings2 size={15} />
            </button>
            <button onClick={() => archiveBusiness(activeBusiness)} title="Archive" className="p-2 rounded-lg transition-colors hover:bg-white/5" style={{ color: 'rgba(130,160,200,0.6)' }}>
              <Archive size={15} />
            </button>
            <button onClick={() => setConfirmDelete(activeBusiness)} title="Delete permanently" className="p-2 rounded-lg transition-colors hover:bg-white/5" style={{ color: 'rgba(200,90,90,0.7)' }}>
              <Trash2 size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1.5 flex-wrap">
        {dashTabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold tracking-wider uppercase transition-all"
            style={tab === t.id
              ? { background: 'rgba(200,160,72,0.14)', border: '1px solid rgba(200,160,72,0.32)', color: '#C8A048', boxShadow: '0 0 12px rgba(200,160,72,0.15)' }
              : { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', color: 'rgba(130,160,200,0.45)' }
            }
          >
            {t.icon}{t.label}
            {t.id === 'files' && files.length > 0 && (
              <span className="ml-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(200,160,72,0.15)', color: '#C8A048' }}>{files.length}</span>
            )}
            {t.id === 'notepad' && notes.length > 0 && (
              <span className="ml-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(200,160,72,0.15)', color: '#C8A048' }}>{notes.length}</span>
            )}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">

        {/* ══ OVERVIEW ════════════════════════════════════════════════════════ */}
        {tab === 'overview' && (
          <motion.div key="overview" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }} className="space-y-5">
            <AnimaStatGrid cols={3}>
              <AnimaStatCard label="Open Tasks" value={tasks.filter(t => !t.completed).length} icon={CheckSquare} variant="amber" />
              <AnimaStatCard label="Pitch Sessions" value={pitchSessions.length} icon={Mic} />
              <AnimaStatCard
                label="Avg Score"
                value={pitchSessions.length ? Math.round(pitchSessions.reduce((s, p) => s + p.score, 0) / pitchSessions.length) : '—'}
                icon={Target}
                sublabel={pitchSessions.length ? 'across all sessions' : 'no pitches yet'}
              />
            </AnimaStatGrid>

            <div className="card-warm p-5 space-y-3">
              <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Tasks — {activeBusiness.name}</h2>
              <div className="flex gap-2">
                <input
                  value={newTask}
                  onChange={e => setNewTask(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addTask()}
                  placeholder={`Add a task for ${activeBusiness.name}…`}
                  className="flex-1 bg-transparent border-b text-sm outline-none py-1.5"
                  style={{ borderColor: 'rgba(200,160,72,0.18)', color: 'var(--color-espresso-light)' }}
                />
                <select value={newTaskPriority} onChange={e => setNewTaskPriority(e.target.value)}
                  className="bg-transparent text-[10px] font-bold uppercase tracking-wider outline-none cursor-pointer"
                  style={{ color: PRIORITY_COLORS[newTaskPriority] }}>
                  <option value="high">High</option>
                  <option value="medium">Med</option>
                  <option value="low">Low</option>
                </select>
                <button onClick={addTask} disabled={addingTask || !newTask.trim()}
                  className="p-1.5 rounded-lg transition-opacity hover:opacity-80 disabled:opacity-30"
                  style={{ background: 'rgba(200,160,72,0.12)', color: '#C8A048' }}>
                  {addingTask ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                </button>
              </div>
              <div className="space-y-2">
                {tasks.length === 0 && (
                  <p className="text-xs py-2" style={{ color: 'var(--color-espresso-muted)' }}>No tasks yet — add one above or tell Anima.</p>
                )}
                {tasks.map(t => (
                  <div key={t.id} className="flex items-start gap-2.5 group">
                    <button onClick={() => toggleTask(t.id, !t.completed)} className="mt-0.5 flex-shrink-0">
                      <div className="w-4 h-4 rounded border flex items-center justify-center transition-all"
                        style={{ borderColor: t.completed ? '#5ABF8A' : 'rgba(200,160,72,0.3)', background: t.completed ? 'rgba(90,191,138,0.15)' : 'transparent' }}>
                        {t.completed && <div className="w-2 h-2 rounded-sm" style={{ background: '#5ABF8A' }} />}
                      </div>
                    </button>
                    <span className="flex-1 text-sm leading-relaxed" style={{ color: t.completed ? 'var(--color-espresso-muted)' : 'var(--color-espresso-light)', textDecoration: t.completed ? 'line-through' : 'none' }}>{t.title}</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded flex-shrink-0" style={{ color: PRIORITY_COLORS[t.priority], background: `${PRIORITY_COLORS[t.priority]}18` }}>{t.priority}</span>
                    <button onClick={() => deleteTask(t.id)} className="opacity-0 group-hover:opacity-60 transition-opacity flex-shrink-0">
                      <X size={12} style={{ color: 'var(--color-espresso-muted)' }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Validation milestones */}
            <div className="card-warm p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flag size={13} style={{ color: 'rgba(200,160,72,0.6)' }} />
                  <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Validation Milestones</h2>
                </div>
                <span className="text-[10px] font-bold" style={{ color: '#C8A048' }}>
                  {milestones.filter(m => m.done).length}/{milestones.length}
                </span>
              </div>
              {milestones.length > 0 && (
                <div className="h-1 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                  <div className="h-full rounded-full transition-all" style={{ width: `${Math.round((milestones.filter(m => m.done).length / milestones.length) * 100)}%`, background: '#C8A048' }} />
                </div>
              )}
              <div className="space-y-1.5">
                {milestones.map(m => (
                  <div key={m.id} className="flex items-center gap-2.5 group">
                    <button onClick={() => toggleMilestone(m.id, !m.done)} className="flex-shrink-0">
                      <div className="w-4 h-4 rounded border flex items-center justify-center transition-all"
                        style={{ borderColor: m.done ? '#5ABF8A' : 'rgba(200,160,72,0.3)', background: m.done ? 'rgba(90,191,138,0.15)' : 'transparent' }}>
                        {m.done && <Check size={10} style={{ color: '#5ABF8A' }} />}
                      </div>
                    </button>
                    <span className="flex-1 text-sm" style={{ color: m.done ? 'var(--color-espresso-muted)' : 'var(--color-espresso-light)', textDecoration: m.done ? 'line-through' : 'none' }}>{m.title}</span>
                    <button onClick={() => deleteMilestone(m.id)} className="opacity-0 group-hover:opacity-60 transition-opacity flex-shrink-0">
                      <X size={12} style={{ color: 'var(--color-espresso-muted)' }} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  value={newMilestone}
                  onChange={e => setNewMilestone(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addMilestone()}
                  placeholder="Add a milestone…"
                  className="flex-1 bg-transparent border-b text-xs outline-none py-1"
                  style={{ borderColor: 'rgba(200,160,72,0.18)', color: 'var(--color-espresso-light)' }}
                />
                <button onClick={addMilestone} disabled={!newMilestone.trim()}
                  className="p-1.5 rounded-lg transition-opacity hover:opacity-80 disabled:opacity-30"
                  style={{ background: 'rgba(200,160,72,0.12)', color: '#C8A048' }}>
                  <Plus size={13} />
                </button>
              </div>
            </div>

            {/* Notes → full notepad */}
            <div className="card-warm p-5 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <StickyNote size={13} style={{ color: 'rgba(200,160,72,0.6)' }} />
                  <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Notepad</h2>
                </div>
                <p className="text-xs mt-1" style={{ color: 'var(--color-espresso-muted)' }}>
                  {notes.length ? `${notes.length} note${notes.length !== 1 ? 's' : ''} — rich text, bullets, @links to pitch & tasks` : 'Interview templates, research questions, linked to the rest of Founder OS'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('notepad')}
                className="text-[10px] font-bold tracking-wider uppercase px-3 py-2 rounded-lg shrink-0"
                style={{ background: 'rgba(200,160,72,0.12)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.25)' }}
              >
                Open notepad
              </button>
            </div>

            {/* Originating brain dumps */}
            {originDumps.length > 0 && (
              <div className="card-warm p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Sparkles size={13} style={{ color: 'rgba(200,160,72,0.6)' }} />
                  <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Where this idea came from</h2>
                </div>
                <div className="space-y-2">
                  {originDumps.map(d => (
                    <div key={d.id} className="rounded-lg p-3" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-[10px] font-semibold" style={{ color: 'rgba(200,160,72,0.6)' }}>{d.summary || 'Brain dump'}</p>
                        <span className="text-[9px]" style={{ color: 'rgba(200,160,72,0.4)' }}>{format(new Date(d.createdAt), 'MMM d, yyyy')}</span>
                      </div>
                      <p className="text-xs leading-relaxed line-clamp-3" style={{ color: 'var(--color-espresso-muted)' }}>{d.content}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="card-warm p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Calendar size={13} style={{ color: 'rgba(200,160,72,0.6)' }} />
                <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Upcoming (7 days)</h2>
              </div>
              {calEvents.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--color-espresso-muted)' }}>No upcoming events — or Google Calendar not connected (Settings).</p>
              ) : (
                <div className="space-y-2">
                  {calEvents.map(ev => (
                    <div key={ev.id} className="flex items-start gap-3 py-1.5" style={{ borderBottom: '1px solid rgba(200,160,72,0.06)' }}>
                      <div className="flex-shrink-0 text-center" style={{ minWidth: 40 }}>
                        <p className="text-[10px] font-bold" style={{ color: '#C8A048' }}>{format(new Date(ev.start), 'MMM d')}</p>
                        {!ev.allDay && <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>{format(new Date(ev.start), 'h:mm a')}</p>}
                      </div>
                      <p className="text-sm flex-1" style={{ color: 'var(--color-espresso-light)' }}>{ev.title}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* ══ CANVASES ════════════════════════════════════════════════════════ */}
        {tab === 'canvas' && (
          <motion.div key="canvas" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }} className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex gap-1.5">
                {(['bmc', 'vpc'] as CanvasTab[]).map(ct => (
                  <button key={ct} onClick={() => setCanvasTab(ct)}
                    className="px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all"
                    style={canvasTab === ct ? { background: 'rgba(200,160,72,0.14)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.28)' } : { background: 'rgba(255,255,255,0.03)', color: 'rgba(130,160,200,0.45)', border: '1px solid rgba(255,255,255,0.06)' }}>
                    {ct === 'bmc' ? 'Business Model Canvas' : 'Value Proposition Canvas'}
                  </button>
                ))}
              </div>
              {canvasSaving && <span className="text-[10px]" style={{ color: 'rgba(200,160,72,0.5)' }}>Saving…</span>}
            </div>

            {canvasTab === 'bmc' && (
              <div className="space-y-1">
                <div className="hidden md:grid gap-1 items-start" style={{ gridTemplateColumns: '1fr 1fr 1.2fr 1fr 1fr' }}>
                  <CanvasRichBlock {...BMC_STRUCTURE[0]} value={bmc[BMC_STRUCTURE[0].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[0].key, v)} minH={100} />
                  <div className="flex flex-col gap-1">
                    <CanvasRichBlock {...BMC_STRUCTURE[1]} value={bmc[BMC_STRUCTURE[1].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[1].key, v)} minH={72} />
                    <CanvasRichBlock {...BMC_STRUCTURE[2]} value={bmc[BMC_STRUCTURE[2].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[2].key, v)} minH={72} />
                  </div>
                  <CanvasRichBlock {...BMC_STRUCTURE[3]} value={bmc[BMC_STRUCTURE[3].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[3].key, v)} minH={100} />
                  <div className="flex flex-col gap-1">
                    <CanvasRichBlock {...BMC_STRUCTURE[4]} value={bmc[BMC_STRUCTURE[4].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[4].key, v)} minH={72} />
                    <CanvasRichBlock {...BMC_STRUCTURE[5]} value={bmc[BMC_STRUCTURE[5].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[5].key, v)} minH={72} />
                  </div>
                  <CanvasRichBlock {...BMC_STRUCTURE[6]} value={bmc[BMC_STRUCTURE[6].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[6].key, v)} minH={100} />
                </div>
                <div className="hidden md:grid grid-cols-2 gap-1 items-start">
                  <CanvasRichBlock {...BMC_STRUCTURE[7]} value={bmc[BMC_STRUCTURE[7].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[7].key, v)} minH={72} />
                  <CanvasRichBlock {...BMC_STRUCTURE[8]} value={bmc[BMC_STRUCTURE[8].key] || ''} onChange={v => updateBmc(BMC_STRUCTURE[8].key, v)} minH={72} />
                </div>
                <div className="md:hidden space-y-1.5">
                  {BMC_STRUCTURE.map(({ key, ...rest }) => (
                    <CanvasRichBlock key={key} {...rest} value={bmc[key] || ''} onChange={v => updateBmc(key, v)} minH={72} />
                  ))}
                </div>
              </div>
            )}

            {canvasTab === 'vpc' && (
              <div className="grid md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold tracking-widest uppercase text-center mb-2" style={{ color: 'rgba(200,160,72,0.5)' }}>Value Map</p>
                  {VPC_LEFT.map(({ key, ...rest }) => (
                    <CanvasRichBlock key={key} {...rest} value={vpc[key] || ''} onChange={v => updateVpc(key, v)} minH={72} />
                  ))}
                </div>
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold tracking-widest uppercase text-center mb-2" style={{ color: 'rgba(200,80,60,0.5)' }}>Customer Profile</p>
                  {VPC_RIGHT.map(({ key, ...rest }) => (
                    <CanvasRichBlock key={key} {...rest} value={vpc[key] || ''} onChange={v => updateVpc(key, v)} minH={72} />
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* ══ BUSINESS PLAN ════════════════════════════════════════════════════ */}
        {tab === 'plan' && (
          <motion.div key="plan" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }} className="space-y-4">
            <div className="card-warm p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Business Plan — {activeBusiness.name}</h2>
                <div className="flex items-center gap-2">
                  {planLastSaved && <span className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>Saved {planLastSaved}</span>}
                  <button onClick={savePlan} disabled={planSaving}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-opacity hover:opacity-80 disabled:opacity-40"
                    style={{ background: 'rgba(200,160,72,0.12)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.24)' }}>
                    {planSaving ? <Loader2 size={10} className="animate-spin" /> : <Save size={10} />}Save
                  </button>
                </div>
              </div>
              <textarea
                value={planContent}
                onChange={e => setPlanContent(e.target.value)}
                placeholder={`Write the business plan for ${activeBusiness.name}. Cover: executive summary, problem, solution, market size, business model, traction, team, financials, and ask. Anima can review it when you're ready.`}
                className="w-full resize-none bg-transparent text-sm leading-relaxed outline-none"
                style={{ color: 'var(--color-espresso-light)', minHeight: 360 }}
                rows={18}
              />
            </div>
            <button onClick={getPlanFeedback} disabled={planFeedbackLoading || !planContent.trim()}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm tracking-wider uppercase transition-all disabled:opacity-40"
              style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.24)', color: '#C8A048' }}>
              {planFeedbackLoading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              Get Anima&apos;s Feedback
            </button>
            {planFeedback && (
              <div className="card-warm p-5">
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold" style={{ background: 'rgba(200,160,72,0.18)', color: '#C8A048' }}>A</div>
                  <span className="text-[10px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Anima&apos;s Feedback</span>
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color: 'var(--color-espresso-light)' }}>{planFeedback}</p>
              </div>
            )}
          </motion.div>
        )}

        {/* ══ PITCH ════════════════════════════════════════════════════════════ */}
        {tab === 'pitch' && (
          <motion.div key="pitch" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }} className="space-y-5">

            {/* Type selector */}
            <div className="card-warm p-4 space-y-4">
              <p className="text-[10px] font-bold tracking-widest uppercase text-center" style={{ color: 'rgba(200,160,72,0.5)' }}>Pitch Type</p>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(PITCH_TYPE_META) as PitchType[]).map(type => {
                  const meta = PITCH_TYPE_META[type]
                  const active = pitchType === type
                  return (
                    <button
                      key={type}
                      onClick={() => { if (!pitchRecording) setPitchType(type) }}
                      disabled={pitchRecording}
                      className="flex flex-col items-center gap-1 py-3 px-2 rounded-xl transition-all"
                      style={{
                        background: active ? 'rgba(200,160,72,0.12)' : 'rgba(255,255,255,0.03)',
                        border: `1px solid ${active ? 'rgba(200,160,72,0.4)' : 'rgba(80,120,200,0.12)'}`,
                        opacity: pitchRecording && !active ? 0.4 : 1,
                      }}>
                      <span className="text-[12px] font-bold" style={{ color: active ? '#C8A048' : 'var(--color-espresso-light)' }}>{meta.label}</span>
                      <span className="text-[9px]" style={{ color: 'var(--color-espresso-muted)' }}>{meta.sublabel}</span>
                      <span className="text-[9px] font-mono mt-0.5" style={{ color: active ? 'rgba(200,160,72,0.6)' : 'rgba(130,160,200,0.3)' }}>{meta.target}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Recorder */}
            <div className="card-warm p-6 flex flex-col items-center gap-4">
              <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>
                {PITCH_TYPE_META[pitchType].label} — {activeBusiness.name}
              </h2>
              {!pitchRecording && !pitchProcessing && (
                <p className="text-xs text-center" style={{ color: 'var(--color-espresso-muted)' }}>
                  {pitchType === 'thirty_second' && 'Hook → Problem → Solution → Ask. Every word counts.'}
                  {pitchType === 'elevator'      && 'Hook → Problem → Solution → Market → Traction → Ask.'}
                  {pitchType === 'long'          && 'Full narrative arc. Hook, problem, solution, market, model, traction, team, ask.'}
                </p>
              )}
              {pitchRecording && (
                <div className="flex flex-col items-center gap-1">
                  <div className="flex items-center gap-2 px-4 py-2 rounded-full" style={{ background: 'rgba(200,80,60,0.12)', border: '1px solid rgba(200,80,60,0.3)' }}>
                    <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: '#C86070' }} />
                    <span className="text-sm font-bold font-mono" style={{ color: '#C86070' }}>{fmtSec(pitchSeconds)}</span>
                  </div>
                  <span className="text-[10px]" style={{ color: (() => { const m = PITCH_TYPE_META[pitchType]; return pitchSeconds < m.min ? 'rgba(200,160,72,0.6)' : pitchSeconds <= m.max ? 'rgba(90,191,138,0.7)' : 'rgba(200,80,60,0.7)' })() }}>
                    target {PITCH_TYPE_META[pitchType].target}
                    {pitchSeconds >= PITCH_TYPE_META[pitchType].min && pitchSeconds <= PITCH_TYPE_META[pitchType].max && ' ✓'}
                    {pitchSeconds > PITCH_TYPE_META[pitchType].max && ' — over time'}
                  </span>
                </div>
              )}
              {pitchProcessing && (
                <div className="flex items-center gap-2" style={{ color: 'rgba(200,160,72,0.7)' }}>
                  <Loader2 size={15} className="animate-spin" /><span className="text-xs">Analyzing pitch…</span>
                </div>
              )}
              {pitchError && <p className="text-xs text-center" style={{ color: '#C86070' }}>{pitchError}</p>}
              {!pitchProcessing && (
                pitchRecording ? (
                  pitchCancelling ? (
                    <div className="flex items-center gap-3">
                      <button
                        onClick={cancelPitch}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-sm tracking-wider uppercase"
                        style={{ background: 'rgba(200,80,60,0.15)', border: '1px solid rgba(200,80,60,0.4)', color: '#C86070' }}>
                        Discard recording
                      </button>
                      <button
                        onClick={() => setPitchCancelling(false)}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-full text-sm opacity-50 hover:opacity-80 transition-opacity"
                        style={{ border: '1px solid rgba(130,160,200,0.2)', color: 'var(--color-espresso-muted)' }}>
                        Keep recording
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <button
                        onClick={stopPitch}
                        className="flex items-center gap-2 px-6 py-3 rounded-full font-bold text-sm tracking-wider uppercase"
                        style={{ background: 'rgba(200,80,60,0.15)', border: '1px solid rgba(200,80,60,0.4)', color: '#C86070' }}>
                        <Square size={14} />Stop &amp; Analyze
                      </button>
                      <button
                        onClick={() => setPitchCancelling(true)}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-full text-sm opacity-40 hover:opacity-70 transition-opacity"
                        style={{ border: '1px solid rgba(130,160,200,0.15)', color: 'var(--color-espresso-muted)' }}>
                        Cancel
                      </button>
                    </div>
                  )
                ) : (
                  <button onClick={startPitch}
                    className="flex items-center gap-2 px-6 py-3 rounded-full font-bold text-sm tracking-wider uppercase transition-all hover:scale-105"
                    style={{ background: 'linear-gradient(135deg, #D4B060, #8A6828)', color: 'white', boxShadow: '0 4px 24px rgba(200,160,72,0.4)' }}>
                    <Mic size={14} />Start Pitch
                  </button>
                )
              )}
            </div>

            {pitchSessions.length >= 2 && (
              <div className="card-warm p-4 space-y-2">
                <p className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Score Progression</p>
                <ResponsiveContainer width="100%" height={90}>
                  <LineChart data={[...pitchSessions].reverse().map((s, i) => ({ n: i + 1, score: s.score, label: format(new Date(s.createdAt), 'MMM d') }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(200,160,72,0.07)" />
                    <XAxis dataKey="label" tick={{ fill: 'rgba(130,160,200,0.45)', fontSize: 9 }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fill: 'rgba(130,160,200,0.45)', fontSize: 9 }} axisLine={false} tickLine={false} width={24} />
                    <Tooltip
                      contentStyle={{ background: 'rgba(8,12,28,0.92)', border: '1px solid rgba(200,160,72,0.2)', borderRadius: 8, fontSize: 11 }}
                      labelStyle={{ color: 'rgba(200,160,72,0.7)' }}
                      itemStyle={{ color: '#C8A048' }}
                    />
                    <Line type="monotone" dataKey="score" stroke="#C8A048" strokeWidth={2} dot={{ fill: '#C8A048', r: 3 }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {pitchSessions.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Session History</h2>
                {pitchSessions.map(session => {
                  const fb = session.feedback as PitchFeedback
                  const expanded = expandedPitch === session.id
                  const typeMeta = PITCH_TYPE_META[(session.pitchType as PitchType) || 'elevator']
                  const dims = getPitchDimensions(fb)
                  return (
                    <div key={session.id} className="card-warm overflow-hidden">
                      <div
                        onClick={() => setExpandedPitch(expanded ? null : session.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpandedPitch(expanded ? null : session.id) } }}
                        className="w-full flex items-center gap-4 p-4 cursor-pointer"
                      >
                        <ScoreBadge score={session.score} />
                        <div className="flex-1 text-left">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold" style={{ color: 'var(--color-espresso-light)' }}>{fmtSec(session.duration)}</p>
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full" style={{ background: 'rgba(200,160,72,0.1)', color: 'rgba(200,160,72,0.7)', border: '1px solid rgba(200,160,72,0.2)' }}>{typeMeta.label}</span>
                            {fb.timeAssessment && fb.timeAssessment !== 'on target' && (
                              <span className="text-[9px] px-2 py-0.5 rounded-full" style={{ background: 'rgba(200,80,60,0.1)', color: 'rgba(200,80,60,0.7)', border: '1px solid rgba(200,80,60,0.2)' }}>{fb.timeAssessment}</span>
                            )}
                          </div>
                          <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-espresso-muted)' }}>{format(new Date(session.createdAt), 'MMM d, yyyy · h:mm a')}</p>
                          {fb?.nextStep && <p className="text-[10px] mt-1 italic" style={{ color: 'rgba(200,160,72,0.6)' }}>Next: {fb.nextStep}</p>}
                        </div>
                        <button
                          onClick={async (e) => {
                            e.stopPropagation()
                            setPitchSessions(prev => prev.filter(p => p.id !== session.id))
                            await fetch(`/api/businesses/${activeBusiness.id}/pitch`, {
                              method: 'DELETE',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ sessionId: session.id }),
                            }).catch(() => {})
                          }}
                          aria-label="Delete session"
                          className="p-1 opacity-40 hover:opacity-70 transition-opacity"
                          style={{ color: 'var(--color-espresso-muted)' }}>
                          <Trash2 size={12} />
                        </button>
                        {expanded ? <ChevronUp size={14} style={{ color: 'var(--color-espresso-muted)' }} /> : <ChevronDown size={14} style={{ color: 'var(--color-espresso-muted)' }} />}
                      </div>
                      <AnimatePresence>
                        {expanded && fb && (
                          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
                            <div className="px-4 pb-4 space-y-4" style={{ borderTop: '1px solid rgba(200,160,72,0.08)' }}>
                              <div className="pt-3 space-y-0.5">
                                {dims.map(d => <PitchDim key={d.label} label={d.label} score={d.score} feedback={d.feedback} />)}
                              </div>
                              {fb.strengths?.length > 0 && (
                                <div>
                                  <p className="text-[9px] font-bold tracking-widest uppercase mb-1.5" style={{ color: 'rgba(90,191,138,0.5)' }}>Strengths</p>
                                  {fb.strengths.map((s, i) => <p key={i} className="text-[11px] leading-relaxed" style={{ color: 'rgba(90,191,138,0.8)' }}>+ {s}</p>)}
                                </div>
                              )}
                              {fb.improvements?.length > 0 && (
                                <div>
                                  <p className="text-[9px] font-bold tracking-widest uppercase mb-1.5" style={{ color: 'rgba(200,80,60,0.5)' }}>Improvements</p>
                                  {fb.improvements.map((s, i) => <p key={i} className="text-[11px] leading-relaxed" style={{ color: 'rgba(220,120,100,0.8)' }}>→ {s}</p>)}
                                </div>
                              )}
                              {session.transcript && (
                                <details>
                                  <summary className="text-[10px] font-semibold cursor-pointer" style={{ color: 'var(--color-espresso-muted)' }}>View transcript</summary>
                                  <p className="text-[11px] leading-relaxed mt-2 italic" style={{ color: 'rgba(180,200,220,0.6)' }}>{session.transcript}</p>
                                </details>
                              )}
                              <div className="flex items-center gap-3 pt-1">
                                <button
                                  onClick={() => {
                                    const typeMeta2 = PITCH_TYPE_META[(session.pitchType as PitchType) || 'elevator']
                                    const dims2 = getPitchDimensions(session.feedback as PitchFeedback)
                                    const fb2 = session.feedback as PitchFeedback
                                    const lines = [
                                      `PITCH SESSION — ${activeBusiness.name}`,
                                      `Date: ${format(new Date(session.createdAt), 'MMM d, yyyy · h:mm a')}`,
                                      `Type: ${typeMeta2.label} (${typeMeta2.target})`,
                                      `Duration: ${fmtSec(session.duration)}`,
                                      `Score: ${session.score}/100`,
                                      `Time assessment: ${fb2.timeAssessment || '—'}`,
                                      '',
                                      'TRANSCRIPT',
                                      '──────────',
                                      session.transcript || '(no transcript)',
                                      '',
                                      'DIMENSION SCORES',
                                      '────────────────',
                                      ...dims2.map(d => `${d.label} (${d.score}/10): ${d.feedback}`),
                                      '',
                                      'STRENGTHS',
                                      '─────────',
                                      ...(fb2.strengths || []).map(s => `+ ${s}`),
                                      '',
                                      'IMPROVEMENTS',
                                      '────────────',
                                      ...(fb2.improvements || []).map(s => `→ ${s}`),
                                      '',
                                      'NEXT STEP',
                                      '─────────',
                                      fb2.nextStep || '—',
                                    ]
                                    const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
                                    const url = URL.createObjectURL(blob)
                                    const a = document.createElement('a')
                                    a.href = url
                                    a.download = `pitch-${format(new Date(session.createdAt), 'yyyy-MM-dd-HHmm')}.txt`
                                    a.click()
                                    URL.revokeObjectURL(url)
                                  }}
                                  className="flex items-center gap-1.5 text-[10px] opacity-50 hover:opacity-80 transition-opacity"
                                  style={{ color: '#C8A048' }}>
                                  <Download size={10} />Download transcript
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* ══ FILES ════════════════════════════════════════════════════════════ */}
        {tab === 'files' && (
          <motion.div key="files" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }} className="space-y-4">

            {/* Upload zone */}
            <div
              className="card-warm p-6 flex flex-col items-center gap-4 cursor-pointer transition-all hover:border-opacity-50"
              style={{ border: '2px dashed rgba(200,160,72,0.2)' }}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ background: 'rgba(200,160,72,0.1)' }}>
                {uploadingFile ? <Loader2 size={18} className="animate-spin" style={{ color: '#C8A048' }} /> : <Upload size={18} style={{ color: '#C8A048' }} />}
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold" style={{ color: 'var(--color-espresso-light)' }}>
                  {uploadingFile ? 'Uploading…' : 'Upload a file'}
                </p>
                <p className="text-[11px] mt-1" style={{ color: 'var(--color-espresso-muted)' }}>
                  .txt · .md · .pdf — max 2 MB. Anima can reference these files when you ask about {activeBusiness.name}.
                </p>
              </div>
              {uploadError && <p className="text-xs" style={{ color: '#C86070' }}>{uploadError}</p>}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.pdf"
              className="hidden"
              onChange={handleFileUpload}
            />

            {/* File list */}
            {files.length === 0 ? (
              <p className="text-xs text-center py-4" style={{ color: 'var(--color-espresso-muted)' }}>
                No files yet. Upload your research, plans, or notes — Anima will use them as context.
              </p>
            ) : (
              <div className="space-y-2">
                <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Uploaded Files ({files.length})</h2>
                {files.map(f => (
                  <div key={f.id} className="card-warm flex items-center gap-3 px-4 py-3 group">
                    <span className="text-lg flex-shrink-0">{FILE_ICONS[f.fileType] || '📎'}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate" style={{ color: 'var(--color-espresso-light)' }}>{f.name}</p>
                      <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>
                        {fmtBytes(f.sizeBytes)} · {format(new Date(f.createdAt), 'MMM d, yyyy')}
                      </p>
                    </div>
                    <button
                      onClick={() => deleteFile(f.id)}
                      className="opacity-0 group-hover:opacity-60 transition-opacity flex-shrink-0 p-1"
                    >
                      <Trash2 size={13} style={{ color: 'var(--color-espresso-muted)' }} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
        {/* ══ NOTEPAD ══════════════════════════════════════════════════════════ */}
        {tab === 'notepad' && activeBusiness && (
          <motion.div key="notepad" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }}>
            <VentureNotepad
              businessId={activeBusiness.id}
              businessName={activeBusiness.name}
              pitches={pitchSessions.map(p => ({ id: p.id, score: p.score, createdAt: p.createdAt, pitchType: p.pitchType }))}
              tasks={tasks.map(t => ({ id: t.id, title: t.title }))}
              files={files.map(f => ({ id: f.id, name: f.name }))}
              braindumps={originDumps.map(d => ({ id: d.id, summary: d.summary || 'Brain dump' }))}
              bmc={bmc}
              initialNotes={notes.map(n => ({ ...n, title: n.title || 'Untitled' }))}
              onNotesChange={setNotes}
            />
          </motion.div>
        )}

        {/* ══ METRICS ══════════════════════════════════════════════════════════ */}
        {tab === 'metrics' && (() => {
          const preRevenue = activeBusiness.stage === 'idea' && !revenueModeOverride
          return (
          <motion.div key="metrics" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.15 }} className="space-y-5">

            {/* Mode header + toggle */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>
                  {preRevenue ? 'Validation Signals' : 'Revenue Metrics'}
                </h2>
                <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>
                  {preRevenue ? 'Pre-revenue — track traction, not MRR' : activeBusiness.stage === 'idea' ? 'Showing revenue view for an idea-stage venture' : 'Track the unit economics that matter'}
                </p>
              </div>
              {activeBusiness.stage === 'idea' && (
                <button
                  onClick={() => setRevenueModeOverride(v => !v)}
                  className="text-[10px] font-bold tracking-wider uppercase px-3 py-1.5 rounded-lg transition-colors hover:bg-white/5"
                  style={{ border: '1px solid rgba(130,160,200,0.25)', color: 'rgba(130,160,200,0.7)' }}
                >
                  {preRevenue ? 'Revenue view' : 'Validation view'}
                </button>
              )}
            </div>

            {preRevenue ? (
              <>
                {/* Validation KPI Cards */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: 'Interviews', value: metrics.interviews, icon: Users, color: '#6A8AAA', sublabel: 'Problem interviews' },
                    { label: 'Signups', value: metrics.signups, icon: Check, color: '#5ABF8A', sublabel: 'Early signups' },
                    { label: 'Waitlist', value: metrics.waitlist, icon: Target, color: '#C8A048', sublabel: 'Waitlist size' },
                  ].map(({ label, value, icon: Icon, color, sublabel }) => (
                    <div key={label} className="card-warm p-4 space-y-2" style={{ border: `1px solid ${color}22` }}>
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-bold tracking-widest uppercase" style={{ color: `${color}99` }}>{label}</span>
                        <Icon size={12} style={{ color: `${color}80` }} />
                      </div>
                      <p className="text-2xl font-bold font-mono leading-none" style={{ color }}>{value.toLocaleString()}</p>
                      <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>{sublabel}</p>
                    </div>
                  ))}
                </div>

                {/* Validation input form */}
                <div className="card-warm p-5 space-y-4">
                  <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Update Validation Signals</h2>
                  <div className="grid grid-cols-3 gap-4">
                    {[
                      { key: 'interviews', label: 'Interviews' },
                      { key: 'signups', label: 'Signups' },
                      { key: 'waitlist', label: 'Waitlist' },
                    ].map(({ key, label }) => (
                      <div key={key} className="space-y-1">
                        <label className="text-[10px] font-semibold tracking-wider uppercase" style={{ color: 'var(--color-espresso-muted)' }}>{label}</label>
                        <input
                          type="number"
                          value={metricsInput[key as keyof typeof metricsInput]}
                          onChange={e => setMetricsInput(prev => ({ ...prev, [key]: e.target.value }))}
                          placeholder="0"
                          className="w-full bg-transparent border-b text-sm outline-none py-1.5 font-mono"
                          style={{ borderColor: 'rgba(200,160,72,0.2)', color: 'var(--color-espresso-light)' }}
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={saveMetrics}
                    disabled={metricsSaving}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm tracking-wider uppercase transition-all disabled:opacity-40 hover:scale-105"
                    style={{ background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
                  >
                    {metricsSaving ? <Loader2 size={13} className="animate-spin" /> : <TrendingUp size={13} />}
                    Save Signals
                  </button>
                  <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>Once you move past the idea stage, switch to revenue metrics to track MRR, CAC and LTV.</p>
                </div>
              </>
            ) : (
              <>
            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'MRR', value: metrics.mrr, icon: DollarSign, color: '#5ABF8A', sublabel: 'Monthly Recurring' },
                { label: 'ARR', value: metrics.arr || metrics.mrr * 12, icon: TrendingUp, color: '#C8A048', sublabel: 'Annual Recurring' },
                { label: 'CAC', value: metrics.cac, icon: Users, color: '#6A8AAA', sublabel: 'Customer Acq. Cost' },
                { label: 'LTV', value: metrics.ltv, icon: DollarSign, color: '#A870C8', sublabel: 'Lifetime Value' },
              ].map(({ label, value, icon: Icon, color, sublabel }) => (
                <div key={label} className="card-warm p-4 space-y-2" style={{ border: `1px solid ${color}22` }}>
                  <div className="flex items-center justify-between">
                    <span className="text-[9px] font-bold tracking-widest uppercase" style={{ color: `${color}99` }}>{label}</span>
                    <Icon size={12} style={{ color: `${color}80` }} />
                  </div>
                  <p className="text-2xl font-bold font-mono leading-none" style={{ color }}>${value.toLocaleString('en-CA', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</p>
                  <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>{sublabel}</p>
                </div>
              ))}
            </div>

            {/* LTV:CAC Ratio + Other Stats */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'LTV : CAC', value: metrics.cac > 0 ? `${(metrics.ltv / metrics.cac).toFixed(1)}x` : '—', good: metrics.cac > 0 && (metrics.ltv / metrics.cac) >= 3 },
                { label: 'Customers', value: metrics.customerCount.toLocaleString(), good: metrics.customerCount > 0 },
                { label: 'Churn Rate', value: `${metrics.churnRate}%`, good: metrics.churnRate < 5 },
              ].map(({ label, value, good }) => (
                <div key={label} className="card-warm p-3 text-center">
                  <p className="text-lg font-bold font-mono" style={{ color: good ? '#5ABF8A' : metrics.customerCount === 0 ? 'var(--color-espresso-muted)' : '#C8A048' }}>{value}</p>
                  <p className="text-[10px] tracking-widest uppercase font-semibold mt-0.5" style={{ color: 'var(--color-espresso-muted)' }}>{label}</p>
                </div>
              ))}
            </div>

            {/* MRR Trend Chart */}
            {metrics.history.length > 1 && (
              <div className="card-warm p-5 space-y-3">
                <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>MRR Trend</h2>
                <ResponsiveContainer width="100%" height={180}>
                  <AreaChart data={metrics.history} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
                    <defs>
                      <linearGradient id="mrrGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#5ABF8A" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#5ABF8A" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(200,160,72,0.06)" />
                    <XAxis dataKey="month" tick={{ fill: 'rgba(130,160,200,0.5)', fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'rgba(130,160,200,0.5)', fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `$${v >= 1000 ? `${(v/1000).toFixed(0)}k` : v}`} />
                    <Tooltip contentStyle={{ background: 'rgba(8,12,28,0.95)', border: '1px solid rgba(200,160,72,0.2)', borderRadius: 8, color: '#E8EEF8', fontSize: 11 }} formatter={(v) => [`$${Number(v).toLocaleString()}`, 'MRR']} />
                    <Area type="monotone" dataKey="mrr" stroke="#5ABF8A" strokeWidth={2} fill="url(#mrrGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Input form */}
            <div className="card-warm p-5 space-y-4">
              <h2 className="text-[11px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>Update Metrics</h2>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {[
                  { key: 'mrr', label: 'MRR ($)', placeholder: '0.00' },
                  { key: 'cac', label: 'CAC ($)', placeholder: '0.00' },
                  { key: 'ltv', label: 'LTV ($)', placeholder: '0.00' },
                  { key: 'customerCount', label: 'Customers', placeholder: '0' },
                  { key: 'churnRate', label: 'Churn Rate (%)', placeholder: '0.0' },
                ].map(({ key, label, placeholder }) => (
                  <div key={key} className="space-y-1">
                    <label className="text-[10px] font-semibold tracking-wider uppercase" style={{ color: 'var(--color-espresso-muted)' }}>{label}</label>
                    <input
                      type="number"
                      value={metricsInput[key as keyof typeof metricsInput]}
                      onChange={e => setMetricsInput(prev => ({ ...prev, [key]: e.target.value }))}
                      placeholder={placeholder}
                      className="w-full bg-transparent border-b text-sm outline-none py-1.5 font-mono"
                      style={{ borderColor: 'rgba(200,160,72,0.2)', color: 'var(--color-espresso-light)' }}
                    />
                  </div>
                ))}
              </div>
              <button
                onClick={saveMetrics}
                disabled={metricsSaving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm tracking-wider uppercase transition-all disabled:opacity-40 hover:scale-105"
                style={{ background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
              >
                {metricsSaving ? <Loader2 size={13} className="animate-spin" /> : <TrendingUp size={13} />}
                Save Metrics
              </button>
              <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>ARR is auto-calculated as MRR × 12. Each save snapshots the current MRR for the trend chart.</p>
            </div>
              </>
            )}

          </motion.div>
          )
        })()}

        {/* ══ CRM ═══════════════════════════════════════════════════════════ */}
        {tab === 'crm' && (
          <CrmTab businessId={activeBusiness.id} />
        )}

        {/* ══ TASKS ══════════════════════════════════════════════════════════ */}
        {tab === 'tasks' && (
          <VentureTasksTab businessId={activeBusiness.id} businessName={activeBusiness.name} />
        )}

      </AnimatePresence>
    </div>
  )
}
