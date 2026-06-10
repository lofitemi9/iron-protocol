'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { Clapperboard, Music2, Link2, Coffee, Sparkles, X, Loader2, ChevronLeft, ChevronRight, Check, ChevronDown, Hash, Flame, Lightbulb, ArrowRight, Send, Save, BookMarked, Trash2 } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { SC as C } from '@/lib/sc-theme'
import LinkedInImageGenerator from '@/components/sc/LinkedInImageGenerator'
import AutoTextarea from '@/components/ui/AutoTextarea'

type RulesTemplate = { id: string; name: string; topic: string; rules: string }

const STATUS_CFG = {
  planned:   { label: 'Planned',   color: 'rgba(148,163,184,0.55)',  bg: 'rgba(148,163,184,0.06)' },
  draft:     { label: 'Draft',     color: C.gold,                    bg: C.goldFaint },
  published: { label: 'Published', color: C.green,                   bg: 'rgba(34,197,94,0.08)' },
  rest:      { label: 'Rest',      color: 'rgba(100,116,139,0.45)',  bg: 'transparent' },
}

const TYPE_CFG = {
  'instagram-reel': { label: 'IG Reel',  Icon: Clapperboard, color: '#E1559C', dimColor: 'rgba(225,85,156,0.60)' },
  tiktok:           { label: 'TikTok',   Icon: Music2,    color: '#4DD8D2', dimColor: 'rgba(77,216,210,0.60)' },
  linkedin:         { label: 'LinkedIn', Icon: Link2,     color: C.blue,    dimColor: 'rgba(96,165,250,0.55)' },
  rest:             { label: 'Rest',     Icon: Coffee,    color: C.textDim, dimColor: C.textDim },
}

const PLATFORMS = ['instagram-reel', 'tiktok', 'linkedin', 'rest'] as const
type Platform = typeof PLATFORMS[number]

const POST_TYPES = [
  { id: 'financial-tip',   label: 'Financial Tip' },
  { id: 'market-insight',  label: 'Market Insight' },
  { id: 'story',           label: 'Story / Lesson' },
  { id: 'how-to',          label: 'How-To Guide' },
  { id: 'qa',              label: 'Q&A' },
]

const DAY_TONE: Record<number, string> = {
  1: 'Motivational — new week mindset',
  3: 'Educational — deep-dive tip',
  5: 'Reflection — story or insight',
}

type ContentDay = {
  date: string; dayLabel: string; type: Platform
  status: string; topic: string | null; scriptDraft: string | null
  linkedinDraft: string | null; rules: string | null; id: string | null
}

function getWeekAnchor(date = new Date()): string {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  d.setDate(diff)
  return d.toISOString().split('T')[0]!
}

function shiftWeek(weekOf: string, n: number): string {
  const d = new Date(weekOf + 'T12:00:00')
  d.setDate(d.getDate() + n * 7)
  return d.toISOString().split('T')[0]!
}

// ── Day editor side panel ─────────────────────────────────────────────────────
function DayEditor({ day, onClose, onSaved }: {
  day: ContentDay; onClose: () => void; onSaved: (updated: ContentDay) => void
}) {
  const draft = day.type === 'linkedin' ? day.linkedinDraft : day.scriptDraft
  const [type, setType]       = useState<Platform>(day.type)
  const [content, setContent] = useState(draft ?? '')
  const [topic, setTopic]     = useState(day.topic ?? '')
  const [rules, setRules]     = useState(day.rules ?? '')
  const [postType, setPostType] = useState('financial-tip')
  const [generating, setGenerating] = useState(false)
  const [captioning, setCaptioning] = useState(false)
  const [refineInput, setRefineInput] = useState('')
  const [refining, setRefining] = useState(false)
  const [saving, setSaving]   = useState(false)
  const [copied, setCopied]   = useState(false)
  // Reusable Topic + Rules presets
  const [templates, setTemplates] = useState<RulesTemplate[]>([])
  const [showTpls, setShowTpls]   = useState(false)
  const [tplName, setTplName]     = useState('')

  useEffect(() => {
    fetch('/api/sc/content/templates').then(r => r.ok ? r.json() : null)
      .then(d => { if (Array.isArray(d?.templates)) setTemplates(d.templates) }).catch(() => {})
  }, [])

  const dayOfWeek = new Date(day.date + 'T12:00:00').getDay()
  const typeCfg = TYPE_CFG[type]
  const tone = type === 'linkedin' ? DAY_TONE[dayOfWeek] : null
  const isShortForm = type === 'instagram-reel' || type === 'tiktok'

  const generate = async () => {
    if (!topic.trim()) return
    setGenerating(true)
    try {
      const res = await fetch('/api/sc/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, topic, dayOfWeek, postType, rules: rules.trim() || undefined }),
      })
      if (!res.ok) return
      const data = await res.json() as { draft?: string; error?: string }
      if (data.draft) setContent(data.draft)
    } finally {
      setGenerating(false)
    }
  }

  const generateCaption = async () => {
    if (!topic.trim()) return
    setCaptioning(true)
    try {
      const res = await fetch('/api/sc/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: day.date, mode: 'caption', topic, rules: rules.trim() || undefined }),
      })
      if (!res.ok) return
      const data = await res.json() as { draft?: string; error?: string }
      if (data.draft) {
        setContent(prev => prev.trim()
          ? `${prev.trim()}\n\n— CAPTION —\n${data.draft}`
          : data.draft!)
      }
    } finally {
      setCaptioning(false)
    }
  }

  // Back-and-forth: revise the current script with a feedback instruction
  const refine = async () => {
    if (!content.trim() || !refineInput.trim()) return
    setRefining(true)
    try {
      const res = await fetch('/api/sc/content', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'refine', type, topic, rules: rules.trim() || undefined, draft: content, feedback: refineInput.trim() }),
      })
      if (!res.ok) return
      const data = await res.json() as { draft?: string }
      if (data.draft) setContent(data.draft)
      setRefineInput('')
    } finally {
      setRefining(false)
    }
  }

  // Save the current Topic + Rules as a reusable preset
  const saveTemplate = async () => {
    const name = tplName.trim() || (topic.trim() ? topic.trim().slice(0, 40) : 'Untitled template')
    const res = await fetch('/api/sc/content/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, topic, rules }),
    })
    const d = await res.json() as { templates?: RulesTemplate[] }
    if (Array.isArray(d.templates)) setTemplates(d.templates)
    setTplName('')
  }

  const applyTemplate = (tpl: RulesTemplate) => {
    setTopic(tpl.topic)
    setRules(tpl.rules)
    setShowTpls(false)
  }

  const deleteTemplate = async (id: string) => {
    const res = await fetch(`/api/sc/content/templates?id=${id}`, { method: 'DELETE' })
    const d = await res.json() as { templates?: RulesTemplate[] }
    if (Array.isArray(d.templates)) setTemplates(d.templates)
  }

  const save = async (markPublished = false) => {
    setSaving(true)
    const res = await fetch('/api/sc/content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: day.date,
        type,
        topic,
        rules: rules.trim() || null,
        status: markPublished ? 'published' : (content.trim() ? 'draft' : 'planned'),
        scriptDraft: isShortForm ? content : day.scriptDraft,
        linkedinDraft: type === 'linkedin' ? content : day.linkedinDraft,
      }),
    })
    const saved = await res.json() as { row?: Partial<ContentDay> }
    setSaving(false)
    if (saved.row) onSaved({ ...day, ...saved.row })
    if (markPublished) onClose()
  }

  const copy = () => {
    navigator.clipboard.writeText(content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <motion.div
      initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      className="fixed right-0 top-12 bottom-0 z-40 w-full max-w-md flex flex-col"
      style={{ background: C.panel, backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', borderLeft: `1px solid ${C.border}` }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${C.border}` }}>
        <div className="flex items-center gap-2.5">
          <typeCfg.Icon size={15} style={{ color: typeCfg.color }} />
          <div>
            <p className="text-sm font-bold" style={{ color: C.text }}>{day.dayLabel}</p>
            {tone && <p className="text-[10px] mt-0.5" style={{ color: C.goldDim }}>{tone}</p>}
          </div>
        </div>
        <button onClick={onClose} className="hover:opacity-70 transition-opacity"><X size={16} style={{ color: C.textDim }} /></button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {/* Type selector — put any kind of content on any day */}
        <div>
          <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1.5" style={{ color: C.goldDim }}>Type</label>
          <div className="grid grid-cols-2 gap-1.5">
            {PLATFORMS.map(t => {
              const cfg = TYPE_CFG[t]
              const on = type === t
              return (
                <button
                  key={t}
                  onClick={() => setType(t)}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all"
                  style={on
                    ? { background: `${cfg.color}1A`, border: `1px solid ${cfg.color}55`, color: cfg.color }
                    : { background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
                >
                  <cfg.Icon size={12} /> {cfg.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Topic */}
        <div>
          <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1.5" style={{ color: C.goldDim }}>Topic</label>
          <input
            type="text"
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder={type === 'linkedin' ? 'e.g. Roth IRA contribution mistakes' : 'e.g. 3 money habits that build wealth in your 20s'}
            className="w-full bg-transparent outline-none text-sm rounded-lg px-3 py-2"
            style={{ border: `1px solid ${C.border}`, color: C.text }}
            onKeyDown={e => e.key === 'Enter' && generate()}
          />
        </div>

        {/* Rules */}
        {type !== 'rest' && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[10px] font-bold tracking-[0.15em] uppercase" style={{ color: C.goldDim }}>Rules</label>
              <button
                onClick={() => setShowTpls(v => !v)}
                className="flex items-center gap-1 text-[10px] font-semibold transition-all hover:opacity-75"
                style={{ color: C.goldDim }}
              >
                <BookMarked size={11} /> Templates{templates.length > 0 ? ` (${templates.length})` : ''}
              </button>
            </div>
            <AutoTextarea
              value={rules}
              onChange={e => setRules(e.target.value)}
              placeholder="Posting rules for this piece — e.g. no jargon, mention the free consultation, keep under 45 seconds…"
              minRows={2}
              className="w-full bg-transparent outline-none text-xs leading-relaxed rounded-lg px-3 py-2"
              style={{ border: `1px solid ${C.border}`, color: C.text }}
            />

            {/* Topic + Rules templates */}
            <AnimatePresence>
              {showTpls && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="rounded-lg p-2.5 mt-2 space-y-2" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
                    {templates.length === 0 && (
                      <p className="text-[11px]" style={{ color: C.textDim }}>No templates yet. Save the current Topic + Rules below to reuse them.</p>
                    )}
                    {templates.map(tpl => (
                      <div key={tpl.id} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                        <span className="flex-1 text-[11px] font-medium truncate" style={{ color: C.text }}>{tpl.name}</span>
                        <button onClick={() => applyTemplate(tpl)} className="text-[10px] px-2 py-0.5 rounded font-medium hover:opacity-70" style={{ background: C.goldFaint, color: C.gold, border: `1px solid ${C.border}` }}>Apply</button>
                        <button onClick={() => deleteTemplate(tpl.id)} className="p-1 rounded hover:opacity-70" style={{ color: 'rgba(239,68,68,0.6)' }}><Trash2 size={11} /></button>
                      </div>
                    ))}
                    <div className="flex items-center gap-2 pt-1" style={{ borderTop: `1px solid ${C.border}` }}>
                      <input
                        value={tplName}
                        onChange={e => setTplName(e.target.value)}
                        placeholder="Template name…"
                        className="flex-1 text-[11px] rounded-lg px-2 py-1.5 outline-none"
                        style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.text }}
                      />
                      <button
                        onClick={saveTemplate}
                        disabled={!topic.trim() && !rules.trim()}
                        className="flex items-center gap-1 text-[10px] px-2 py-1.5 rounded-lg font-medium hover:opacity-70 disabled:opacity-40"
                        style={{ background: C.goldFaint, color: C.gold, border: `1px solid ${C.border}` }}
                      >
                        <Save size={11} /> Save
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Post type (LinkedIn only) */}
        {type === 'linkedin' && (
          <div>
            <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1.5" style={{ color: C.goldDim }}>Post Type</label>
            <div className="relative">
              <select
                value={postType}
                onChange={e => setPostType(e.target.value)}
                className="w-full appearance-none bg-transparent outline-none text-sm rounded-lg px-3 py-2 pr-8"
                style={{ border: `1px solid ${C.border}`, color: C.text, background: C.surfaceAlt, colorScheme: 'dark' }}
              >
                {POST_TYPES.map(t => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
              <ChevronDown size={12} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.textDim }} />
            </div>
          </div>
        )}

        {/* Generate */}
        <div className="flex gap-2">
          <button
            onClick={generate}
            disabled={generating || !topic.trim() || type === 'rest'}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold tracking-wide transition-all disabled:opacity-40 hover:opacity-85"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            {generating ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            {generating ? 'Generating…' : content ? 'Regenerate Script' : 'Generate Script'}
          </button>
          {isShortForm && (
            <button
              onClick={generateCaption}
              disabled={captioning || !topic.trim()}
              className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold tracking-wide transition-all disabled:opacity-40 hover:opacity-85"
              style={{ background: `${typeCfg.color}14`, border: `1px solid ${typeCfg.color}45`, color: typeCfg.color }}
            >
              {captioning ? <Loader2 size={13} className="animate-spin" /> : <Hash size={13} />}
              {captioning ? 'Writing…' : 'Caption'}
            </button>
          )}
        </div>

        {/* Content editor */}
        <div>
          <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1.5" style={{ color: C.goldDim }}>
            {type === 'instagram-reel' ? 'Reel Script' : type === 'tiktok' ? 'TikTok Script' : type === 'linkedin' ? 'LinkedIn Post' : 'Notes'}
          </label>
          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder={isShortForm ? 'Script will appear here — hook, beats, on-screen text, CTA…' : type === 'linkedin' ? 'Post will appear here…' : 'Notes for this day…'}
            rows={12}
            className="w-full bg-transparent outline-none text-sm leading-relaxed resize-none rounded-xl px-4 py-3"
            style={{ border: `1px solid ${C.border}`, color: C.text, background: C.surfaceAlt }}
          />
          {/* Back-and-forth refine */}
          {content.trim() && type !== 'rest' && (
            <div className="flex gap-2 mt-2">
              <input
                value={refineInput}
                onChange={e => setRefineInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && refine()}
                placeholder="Refine — e.g. punchier hook, add a stat, shorten beat 2…"
                className="flex-1 bg-transparent outline-none text-xs rounded-lg px-3 py-2"
                style={{ border: `1px solid ${C.border}`, color: C.text, background: C.surfaceAlt }}
              />
              <button
                onClick={refine}
                disabled={refining || !refineInput.trim()}
                className="flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition-all disabled:opacity-40 hover:opacity-85"
                style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
              >
                {refining ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                {refining ? 'Refining…' : 'Refine'}
              </button>
            </div>
          )}
        </div>

        {/* LinkedIn branded image generator */}
        {type === 'linkedin' && (
          <div className="rounded-xl p-4" style={{ border: `1px solid ${C.border}`, background: C.surfaceAlt }}>
            <LinkedInImageGenerator defaultHeadline={topic} />
          </div>
        )}
      </div>

      {/* Footer actions */}
      <div className="px-5 py-4 flex gap-2 flex-wrap" style={{ borderTop: `1px solid ${C.border}` }}>
        {content && (
          <button
            onClick={copy}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all hover:opacity-75"
            style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
          >
            {copied ? <Check size={12} /> : null}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
        <button
          onClick={() => save(false)}
          disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-all hover:opacity-85 disabled:opacity-40"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
        >
          {saving ? <Loader2 size={12} className="animate-spin" /> : null}
          Save Draft
        </button>
        <button
          onClick={() => save(true)}
          disabled={saving || !content.trim()}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-all hover:opacity-85 disabled:opacity-40 ml-auto"
          style={{ background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.25)', color: C.green }}
        >
          <Check size={12} />
          Mark Published
        </button>
      </div>
    </motion.div>
  )
}

// ── Day row ───────────────────────────────────────────────────────────────────
function DayRow({ day, isToday, onClick }: { day: ContentDay; isToday: boolean; onClick: () => void }) {
  const typeCfg = TYPE_CFG[day.type]
  const statusCfg = STATUS_CFG[day.status as keyof typeof STATUS_CFG] ?? STATUS_CFG.planned
  const preview = day.type === 'linkedin' ? day.linkedinDraft : day.scriptDraft
  const previewText = preview ? preview.replace(/\n/g, ' ').slice(0, 80) : null

  if (day.type === 'rest') {
    return (
      <button onClick={onClick} className="w-full flex items-center gap-4 px-4 py-3 text-left opacity-50 hover:opacity-90 transition-opacity">
        <div className="w-1 self-stretch rounded-full my-1.5 shrink-0" style={{ background: C.borderDim }} />
        <div className="w-24 shrink-0">
          <p className="text-xs font-semibold" style={{ color: C.textDim }}>{day.dayLabel}</p>
        </div>
        <Coffee size={13} style={{ color: C.textDim }} />
        <span className="text-xs" style={{ color: C.textDim }}>Rest</span>
        <span className="ml-auto text-[10px]" style={{ color: C.textDim }}>+ add</span>
      </button>
    )
  }

  return (
    <motion.button
      onClick={onClick}
      whileHover={{ x: 3 }}
      className="w-full flex items-center gap-4 pr-4 pl-3 py-3.5 text-left transition-colors hover:bg-white/[0.025] rounded-xl"
      style={isToday ? { background: 'rgba(201,168,76,0.04)', boxShadow: `inset 0 0 0 1px ${C.border}` } : {}}
    >
      {/* Platform accent bar */}
      <div
        className="w-1 self-stretch rounded-full shrink-0"
        style={{ background: typeCfg.color, opacity: day.status === 'published' ? 0.9 : 0.4 }}
      />

      {/* Date */}
      <div className="w-24 shrink-0">
        <p className="text-xs font-bold" style={{ color: isToday ? C.gold : C.text }}>{day.dayLabel}</p>
        {isToday && <p className="text-[9px] mt-0.5 font-semibold tracking-wide uppercase" style={{ color: C.goldDim }}>Today</p>}
      </div>

      {/* Platform */}
      <div className="flex items-center gap-1.5 w-28 shrink-0">
        <span className="flex items-center justify-center w-6 h-6 rounded-lg shrink-0" style={{ background: `${typeCfg.color}14` }}>
          <typeCfg.Icon size={12} style={{ color: typeCfg.color }} />
        </span>
        <span className="text-[11px] font-semibold" style={{ color: typeCfg.dimColor }}>{typeCfg.label}</span>
      </div>

      {/* Status */}
      <div className="w-20 shrink-0 flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: statusCfg.color }} />
        <span className="text-[10px] font-semibold" style={{ color: statusCfg.color }}>{statusCfg.label}</span>
      </div>

      {/* Preview */}
      <div className="flex-1 min-w-0">
        {day.topic
          ? <p className="text-[11px] font-medium truncate" style={{ color: C.text }}>{day.topic}</p>
          : <p className="text-[11px] italic truncate" style={{ color: 'rgba(148,163,184,0.3)' }}>No topic yet</p>}
        {previewText && <p className="text-[11px] truncate mt-0.5" style={{ color: 'rgba(148,163,184,0.35)' }}>{previewText}…</p>}
      </div>

      {/* Arrow */}
      <ChevronRight size={14} style={{ color: C.textDim }} className="shrink-0" />
    </motion.button>
  )
}

// ── AI topic ideas ────────────────────────────────────────────────────────────
type TopicIdea = { topic: string; hook: string; platform: Platform }

function IdeasPanel({ ideas, loading, error, onUse, onClose }: {
  ideas: TopicIdea[]; loading: boolean; error: string
  onUse: (idea: TopicIdea) => void; onClose: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
      className="mb-5 rounded-2xl overflow-hidden"
      style={{ border: `1px solid ${C.border}`, background: C.surface }}
    >
      <div className="px-4 py-3 flex items-center justify-between" style={{ borderBottom: `1px solid ${C.border}` }}>
        <div className="flex items-center gap-2">
          <Lightbulb size={13} style={{ color: C.gold }} />
          <p className="text-xs font-bold" style={{ color: C.text }}>Topic ideas for this week</p>
        </div>
        <button onClick={onClose} className="hover:opacity-70 transition-opacity"><X size={14} style={{ color: C.textDim }} /></button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-8" style={{ color: C.textDim }}>
          <Loader2 size={14} className="animate-spin" />
          <span className="text-xs">Reading the room — tax season, market mood, what your audience needs…</span>
        </div>
      ) : error ? (
        <p className="text-xs text-center py-6" style={{ color: C.textDim }}>{error}</p>
      ) : (
        <div className="divide-y" style={{ borderColor: C.borderDim }}>
          {ideas.map((idea, i) => {
            const cfg = TYPE_CFG[idea.platform] ?? TYPE_CFG.linkedin
            return (
              <div key={i} className="flex items-center gap-3 px-4 py-3 group">
                <span className="flex items-center justify-center w-7 h-7 rounded-lg shrink-0" style={{ background: `${cfg.color}14` }}>
                  <cfg.Icon size={13} style={{ color: cfg.color }} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold truncate" style={{ color: C.text }}>{idea.topic}</p>
                  <p className="text-[11px] truncate mt-0.5" style={{ color: C.textDim }}>“{idea.hook}”</p>
                </div>
                <button
                  onClick={() => onUse(idea)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 transition-all hover:opacity-85"
                  style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
                >
                  Use <ArrowRight size={11} />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </motion.div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
type ContentStats = { monthPublished: number; streakWeeks: number; mix: Record<string, number> }

export default function ContentPage() {
  const today = new Date().toISOString().split('T')[0]!
  const [weekOf, setWeekOf] = useState(getWeekAnchor())
  const [grid, setGrid] = useState<ContentDay[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<ContentDay | null>(null)
  const [schedule, setSchedule] = useState<Record<string, string>>({})
  const [schedEditing, setSchedEditing] = useState(false)
  const [savingSched, setSavingSched] = useState(false)
  const [stats, setStats] = useState<ContentStats | null>(null)
  const [ideas, setIdeas] = useState<TopicIdea[]>([])
  const [ideasOpen, setIdeasOpen] = useState(false)
  const [ideasLoading, setIdeasLoading] = useState(false)
  const [ideasError, setIdeasError] = useState('')
  const loadSeqRef = useRef(0)

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current
    setLoading(true)
    try {
      const res = await fetch(`/api/sc/content?weekOf=${weekOf}`)
      if (!res.ok) return
      const data = await res.json() as { grid: ContentDay[] }
      // Ignore out-of-order week responses — only the latest week applies.
      if (seq !== loadSeqRef.current) return
      setGrid(data.grid ?? [])
    } finally {
      if (seq === loadSeqRef.current) setLoading(false)
    }
  }, [weekOf])

  useEffect(() => { load() }, [load])

  const loadStats = useCallback(() => {
    fetch('/api/sc/content/stats').then(r => r.json()).then(d => {
      if (typeof d.monthPublished === 'number') setStats(d)
    }).catch(() => {})
  }, [])

  useEffect(() => { loadStats() }, [loadStats])

  useEffect(() => {
    fetch('/api/sc/content/schedule').then(r => r.json()).then(d => setSchedule(d.schedule ?? {})).catch(() => {})
  }, [])

  const saveSchedule = async () => {
    setSavingSched(true)
    await fetch('/api/sc/content/schedule', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schedule }),
    })
    setSavingSched(false)
    setSchedEditing(false)
    load()
  }

  const handleSaved = (updated: ContentDay) => {
    setGrid(prev => prev.map(d => d.date === updated.date ? updated : d))
    setSelected(updated)
    loadStats()
  }

  const suggestTopics = async () => {
    setIdeasOpen(true)
    setIdeasLoading(true)
    setIdeasError('')
    try {
      const res = await fetch('/api/sc/content/ideas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weekOf }),
      })
      const d = await res.json() as { ideas?: TopicIdea[]; error?: string }
      if (d.ideas?.length) setIdeas(d.ideas)
      else setIdeasError(d.error ?? 'Could not generate ideas — try again in a moment.')
    } catch {
      setIdeasError('Could not generate ideas — try again in a moment.')
    }
    setIdeasLoading(false)
  }

  // Apply an idea to the most sensible day: same platform still untopiced,
  // else any day of that platform, else the first unplanned working day.
  const useIdea = (idea: TopicIdea) => {
    const target =
      grid.find(g => g.type === idea.platform && g.status !== 'published' && !g.topic) ??
      grid.find(g => g.type === idea.platform && g.status !== 'published') ??
      grid.find(g => g.type !== 'rest' && g.status === 'planned') ??
      grid[0]
    if (target) setSelected({ ...target, type: idea.platform, topic: idea.topic })
  }

  const isCurrentWeek = weekOf === getWeekAnchor()
  const published = grid.filter(d => d.status === 'published').length
  const drafted = grid.filter(d => d.status === 'draft').length
  const active = grid.filter(d => d.type !== 'rest')

  const formatWeek = (w: string) => {
    const d = new Date(w + 'T12:00:00')
    return 'Week of ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }
  const monthName = new Date().toLocaleDateString('en-US', { month: 'long' })

  return (
    <div className="max-w-3xl sc-page">
      {/* Header */}
      <div className="flex items-start justify-between mb-5 flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Clapperboard size={20} style={{ color: C.gold }} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: C.text }}>Content Studio</h1>
            <p className="text-xs mt-0.5" style={{ color: C.textDim }}>Plan, script, and publish — IG Reels, TikTok, LinkedIn</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setWeekOf(shiftWeek(weekOf, -1))}
            className="p-1.5 rounded-lg hover:opacity-70 transition-all"
            style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}>
            <ChevronLeft size={15} />
          </button>
          <span className="text-xs font-semibold px-3 py-1.5 rounded-lg"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
            {formatWeek(weekOf)}{isCurrentWeek ? ' (now)' : ''}
          </span>
          <button onClick={() => setWeekOf(shiftWeek(weekOf, 1))} disabled={isCurrentWeek}
            className="p-1.5 rounded-lg hover:opacity-70 transition-all disabled:opacity-30"
            style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}>
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      {/* Stat strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        <div className="rounded-xl p-3.5" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
          <p className="text-[10px] uppercase tracking-widest font-bold mb-1" style={{ color: C.goldDim }}>This week</p>
          <p className="text-lg font-bold tabular-nums" style={{ color: C.text }}>
            {published}<span className="text-xs font-semibold" style={{ color: C.textDim }}> / {active.length} published</span>
          </p>
          <div className="h-1 rounded-full overflow-hidden mt-2" style={{ background: 'rgba(255,255,255,0.06)' }}>
            <div className="h-full rounded-full transition-all duration-500"
              style={{ width: `${active.length ? (published / active.length) * 100 : 0}%`, background: C.green }} />
          </div>
        </div>
        <div className="rounded-xl p-3.5" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
          <p className="text-[10px] uppercase tracking-widest font-bold mb-1" style={{ color: C.goldDim }}>Drafts ready</p>
          <p className="text-lg font-bold tabular-nums" style={{ color: C.gold }}>{drafted}</p>
          <p className="text-[10px] mt-1" style={{ color: C.textDim }}>waiting to ship</p>
        </div>
        <div className="rounded-xl p-3.5" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
          <p className="text-[10px] uppercase tracking-widest font-bold mb-1" style={{ color: C.goldDim }}>{monthName}</p>
          <p className="text-lg font-bold tabular-nums" style={{ color: C.green }}>{stats?.monthPublished ?? 0}</p>
          <p className="text-[10px] mt-1" style={{ color: C.textDim }}>pieces published</p>
        </div>
        <div className="rounded-xl p-3.5" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
          <p className="text-[10px] uppercase tracking-widest font-bold mb-1" style={{ color: C.goldDim }}>Streak</p>
          <p className="text-lg font-bold tabular-nums flex items-center gap-1.5" style={{ color: (stats?.streakWeeks ?? 0) > 0 ? C.amber : C.textDim }}>
            {(stats?.streakWeeks ?? 0) > 0 && <Flame size={15} />}
            {stats?.streakWeeks ?? 0}<span className="text-xs font-semibold" style={{ color: C.textDim }}> wk{(stats?.streakWeeks ?? 0) === 1 ? '' : 's'}</span>
          </p>
          <p className="text-[10px] mt-1" style={{ color: C.textDim }}>consecutive publishing</p>
        </div>
      </div>

      {/* Actions row */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <button
          onClick={suggestTopics}
          disabled={ideasLoading}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all hover:opacity-85 disabled:opacity-50"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
        >
          {ideasLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          Suggest this week’s topics
        </button>
        <button
          onClick={() => setSchedEditing(v => !v)}
          className="text-xs hover:opacity-80 transition-opacity"
          style={{ color: C.goldDim }}
        >
          Customize weekly schedule →
        </button>
      </div>

      {/* AI topic ideas */}
      <AnimatePresence>
        {ideasOpen && (
          <IdeasPanel
            ideas={ideas}
            loading={ideasLoading}
            error={ideasError}
            onUse={useIdea}
            onClose={() => setIdeasOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Schedule editor */}
      <AnimatePresence>
        {schedEditing && (
          <motion.div
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="mb-5 rounded-2xl overflow-hidden"
            style={{ border: `1px solid ${C.border}`, background: C.surface }}
          >
            <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.border}` }}>
              <p className="text-xs font-bold" style={{ color: C.text }}>Weekly schedule</p>
              <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>Set what each day defaults to — you can still override any single day from its editor.</p>
            </div>
            <div className="px-4 py-3 space-y-2">
              {[1, 2, 3, 4, 5, 6, 0].map(d => {
                const label = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]
                const cur = schedule[String(d)] ?? 'rest'
                return (
                  <div key={d} className="flex items-center gap-3">
                    <span className="w-10 text-xs font-semibold" style={{ color: C.textDim }}>{label}</span>
                    <div className="flex gap-1.5 flex-1">
                      {PLATFORMS.map(t => {
                        const cfg = TYPE_CFG[t]
                        const on = cur === t
                        return (
                          <button
                            key={t}
                            onClick={() => setSchedule(s => ({ ...s, [String(d)]: t }))}
                            className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10px] font-semibold transition-all"
                            style={on
                              ? { background: `${cfg.color}1A`, border: `1px solid ${cfg.color}55`, color: cfg.color }
                              : { background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
                          >
                            <cfg.Icon size={10} /> {cfg.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="px-4 py-3 flex justify-end gap-2" style={{ borderTop: `1px solid ${C.border}` }}>
              <button onClick={() => setSchedEditing(false)} className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ color: C.textDim }}>Cancel</button>
              <button onClick={saveSchedule} disabled={savingSched} className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold disabled:opacity-50" style={{ background: C.gold, color: '#0a0e1a' }}>
                {savingSched ? <Loader2 size={12} className="animate-spin" /> : null} Save schedule
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Day list */}
      {loading ? (
        <div className="flex items-center justify-center py-16 gap-2" style={{ color: C.textDim }}>
          <Loader2 size={15} className="animate-spin" />
          <span className="text-sm">Loading…</span>
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}`, background: C.surface }}>
          {grid.map((day, i) => (
            <div key={day.date}>
              {i > 0 && <div style={{ height: 1, background: C.border, margin: '0 16px' }} />}
              <DayRow
                day={day}
                isToday={day.date === today}
                onClick={() => setSelected(day)}
              />
            </div>
          ))}
        </div>
      )}

      {/* Side panel */}
      <AnimatePresence>
        {selected && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-30"
              style={{ background: 'rgba(0,0,0,0.45)' }}
              onClick={() => setSelected(null)}
            />
            <DayEditor
              day={selected}
              onClose={() => setSelected(null)}
              onSaved={handleSaved}
            />
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
