'use client'

import { useEffect, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { format } from 'date-fns'
import { Shield, Flame, Wind, Zap, CheckCircle, RotateCcw, Calendar, Pencil, Plus, X as XIcon, BookOpen } from 'lucide-react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import { Input, Textarea } from '@/components/ui/Input'
import type { UrgeLog, UrgeAction } from '@/lib/types'

const TRIGGERS = ['Boredom', 'Stress', 'Loneliness', 'Procrastination', 'Late night', 'Social media', 'Tiredness', 'Anxiety', 'Other']
const ACTIONS: { val: UrgeAction; label: string; color: string }[] = [
  { val: 'resisted', label: 'Resisted fully', color: 'olive' },
  { val: 'delayed', label: 'Delayed 15+ min', color: 'gold' },
  { val: 'relapsed', label: 'Gave in', color: 'rose' },
]

const EDUCATION = [
  { title: 'Why discipline protects dopamine', body: 'Constant dopamine hits from porn, social media and junk food blunt your reward system. The gym, cold shower, and delayed gratification rebuild your baseline. Every urge resisted rewires your brain back toward health.' },
  { title: 'The 15-minute delay rule', body: "You don't have to say no forever. Say no for 15 minutes. Do something physical — push-ups, a walk, cold water. 90% of urges pass in that window. Use it every single time." },
  { title: 'Sleep and testosterone', body: 'Poor sleep (under 7h) drops testosterone by 10–15%. Every night of quality sleep is direct investment in energy, drive, and physical results. Protect it like training.' },
  { title: 'Confidence is rebuilt through action', body: "Confidence doesn't come from affirmations. It comes from doing hard things — and remembering that you did. Every urge resisted, every session completed, every meal prepped is a vote for your new identity." },
  { title: 'The dopamine baseline reset', body: 'After 30 days of reduced dopamine stimulation (less social media, no porn, limited junk food), your baseline dopamine rises. Real pleasures — food, music, connection — become vivid again. This is the goal.' },
]

const DISTRACTIONS = [
  { label: '20 Push-Ups Now', icon: '💪', action: 'Do 20 push-ups immediately. Go.' },
  { label: '5-Minute Walk', icon: '🚶', action: 'Step outside. Walk for exactly 5 minutes. No phone.' },
  { label: 'Cold Water on Face', icon: '💧', action: 'Splash cold water on your face 10 times. Done.' },
  { label: 'Breathe (4-7-8)', icon: '🌬️', action: 'Inhale 4s → Hold 7s → Exhale 8s. Repeat 4 times.' },
  { label: 'Text a friend', icon: '📱', action: 'Send a genuine message to one person you respect.' },
  { label: 'Journal it', icon: '✍️', action: "Write exactly what you're feeling right now. No judgment." },
]

// Day boundary at 23:30 — same logic as server
function calcCleanDays(startDate: string): number {
  if (!startDate) return 0
  // Anchor to midnight ET (UTC-4 EDT). Tick-over at 11:30 PM ET via +30 min offset.
  const start = new Date(startDate + 'T04:00:00Z').getTime()
  const now = Date.now() + 30 * 60 * 1000
  return Math.max(0, Math.floor((now - start) / 86400000))
}

const DEFAULT_MILESTONES = [1, 3, 7, 14, 21, 30, 60, 90]
function nextMilestone(days: number, milestones: number[]): number {
  return milestones.find(m => m > days) ?? days + 30
}

export default function DopaminePage() {
  const [logs, setLogs] = useState<UrgeLog[]>([])
  const [cleanSinceDate, setCleanSinceDate] = useState('')
  const [cleanDays, setCleanDays] = useState(0)
  const [milestones, setMilestones] = useState<number[]>(DEFAULT_MILESTONES)
  const [milestoneOpen, setMilestoneOpen] = useState(false)
  const [newMilestone, setNewMilestone] = useState('')
  const [logOpen, setLogOpen] = useState(false)
  const [breathOpen, setBreathOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [breathPhase, setBreathPhase] = useState<'inhale' | 'hold' | 'exhale'>('inhale')
  const [breathCount, setBreathCount] = useState(0)
  const [breathActive, setBreathActive] = useState(false)
  const [resetDate, setResetDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [form, setForm] = useState({ trigger: 'Boredom', intensity: 5, actionTaken: 'resisted' as UrgeAction, notes: '' })

  const today = format(new Date(), 'yyyy-MM-dd')

  // Load data
  useEffect(() => {
    Promise.all([
      fetch('/api/dopamine').then(r => r.json()),
      fetch('/api/dopamine/streak').then(r => r.json()),
    ]).then(([urges, streak]) => {
      setLogs(Array.isArray(urges) ? urges : [])
      setCleanSinceDate(streak.cleanSinceDate || '')
      setCleanDays(streak.cleanDays ?? 0)
      if (streak.milestones) setMilestones(streak.milestones)
    })
  }, [])

  // Live counter — recalculates every minute so it ticks at 23:30
  useEffect(() => {
    if (!cleanSinceDate) return
    const tick = () => setCleanDays(calcCleanDays(cleanSinceDate))
    const id = setInterval(tick, 60_000)
    return () => clearInterval(id)
  }, [cleanSinceDate])

  // Breathing cycle
  useEffect(() => {
    if (!breathActive) return
    const phases: { phase: 'inhale' | 'hold' | 'exhale'; dur: number }[] = [
      { phase: 'inhale', dur: 4000 }, { phase: 'hold', dur: 7000 }, { phase: 'exhale', dur: 8000 }
    ]
    let idx = 0
    setBreathPhase(phases[0].phase)
    const next = () => {
      idx = (idx + 1) % 3
      setBreathPhase(phases[idx].phase)
      if (idx === 0) setBreathCount(c => c + 1)
    }
    let t = setTimeout(function loop() {
      next()
      t = setTimeout(loop, phases[idx].dur)
    }, phases[0].dur)
    return () => clearTimeout(t)
  }, [breathActive])

  const todayResisted = logs.filter(l => l.date === today && l.actionTaken === 'resisted').length
  const todayRelapsed = logs.filter(l => l.date === today && l.actionTaken === 'relapsed').length
  const next = nextMilestone(cleanDays, milestones)
  const pctToNext = Math.min(100, Math.round((cleanDays / next) * 100))

  const saveMilestones = async (updated: number[]) => {
    const sorted = [...new Set(updated)].filter(n => n > 0).sort((a, b) => a - b)
    setMilestones(sorted)
    await fetch('/api/dopamine/streak', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ milestones: sorted }),
    })
  }

  const addMilestone = () => {
    const val = parseInt(newMilestone)
    if (!val || val < 1 || milestones.includes(val)) return
    saveMilestones([...milestones, val])
    setNewMilestone('')
  }

  const removeMilestone = (m: number) => saveMilestones(milestones.filter(x => x !== m))

  const saveStreak = useCallback(async (date: string) => {
    const res = await fetch('/api/dopamine/streak', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cleanSinceDate: date }),
    })
    const data = await res.json()
    setCleanSinceDate(data.cleanSinceDate)
    setCleanDays(data.cleanDays)
    setResetOpen(false)
  }, [])

  const logUrge = async () => {
    const payload = { ...form, date: today, time: format(new Date(), 'HH:mm') }
    const res = await fetch('/api/dopamine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const log = await res.json()
    setLogs(p => [log, ...p])
    // If they relapsed, offer to reset the streak
    if (form.actionTaken === 'relapsed') {
      setResetDate(today)
      setResetOpen(true)
    }
    setForm({ trigger: 'Boredom', intensity: 5, actionTaken: 'resisted', notes: '' })
    setLogOpen(false)
  }

  // Flame colour by milestone bracket
  const flameColor = cleanDays >= 30 ? '#C8A048' : cleanDays >= 7 ? '#D4894A' : '#C86070'

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-title text-3xl">Detox & Focus</h1>
          <p className="text-espresso-muted text-sm mt-1">Rebuilding your baseline. Poco a poco.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setBreathOpen(true)}><Wind size={15} /> Breathe</Button>
          <Button onClick={() => setLogOpen(true)}><Shield size={15} /> Log Urge</Button>
        </div>
      </div>

      {/* Clean Streak — hero card */}
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-2xl border p-6"
        style={{ background: 'linear-gradient(135deg, rgba(200,160,72,0.08) 0%, rgba(74,106,90,0.06) 100%)', borderColor: `${flameColor}25` }}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: `${flameColor}18`, border: `1px solid ${flameColor}35` }}>
              <Flame size={22} style={{ color: flameColor }} />
            </div>
            <div>
              <p className="text-xs uppercase tracking-widest font-semibold" style={{ color: flameColor }}>Clean Streak</p>
              {cleanSinceDate && (
                <p className="text-xs text-espresso-muted mt-0.5">since {cleanSinceDate}</p>
              )}
            </div>
          </div>
          <button onClick={() => { setResetDate(today); setResetOpen(true) }}
            className="flex items-center gap-1.5 text-xs text-espresso-muted hover:text-espresso-light transition-colors p-1.5">
            <RotateCcw size={13} /> Reset
          </button>
        </div>

        <div className="flex items-end gap-3 mb-4">
          <p className="font-brand leading-none" style={{ fontSize: 72, color: flameColor }}>{cleanDays}</p>
          <div className="pb-3">
            <p className="text-lg text-espresso-light font-medium">day{cleanDays !== 1 ? 's' : ''}</p>
            <p className="text-xs text-espresso-muted">clean</p>
          </div>
        </div>

        {/* Progress to next milestone */}
        <div>
          <div className="flex justify-between text-xs text-espresso-muted mb-1.5">
            <span>{cleanDays} days</span>
            <span>Next milestone: {next} days</span>
          </div>
          <div className="h-1.5 rounded-full bg-sand overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${pctToNext}%` }}
              transition={{ duration: 1, ease: 'easeOut' }}
              className="h-full rounded-full"
              style={{ background: flameColor }}
            />
          </div>
          <div className="flex items-center justify-between mt-1.5">
            <p className="text-xs text-espresso-muted">{pctToNext}% to {next}-day milestone</p>
            <button
              onClick={() => setMilestoneOpen(true)}
              className="flex items-center gap-1 text-[10px] opacity-40 hover:opacity-80 transition-opacity"
              style={{ color: 'var(--color-espresso-muted)' }}
            >
              <Pencil size={9} /> edit
            </button>
          </div>
        </div>

        {/* Milestone achieved banner */}
        <AnimatePresence>
          {milestones.includes(cleanDays) && (
            <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="mt-4 p-3 rounded-xl text-xs font-medium text-center"
              style={{ background: `${flameColor}15`, border: `1px solid ${flameColor}30`, color: flameColor }}>
              {cleanDays}-day milestone reached. Well done, sir.
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Resisted Today', val: todayResisted, color: 'text-olive', icon: CheckCircle },
          { label: 'Total Logged', val: logs.length, color: 'text-terracotta', icon: Shield },
          { label: 'Resistance Rate', val: logs.length > 0 ? `${Math.round((logs.filter(l => l.actionTaken !== 'relapsed').length / logs.length) * 100)}%` : '—', color: 'text-espresso', icon: Zap },
        ].map(({ label, val, color, icon: Icon }) => (
          <Card key={label} className="text-center">
            <Icon size={16} className={`${color} mx-auto mb-2`} />
            <p className={`font-display text-2xl font-bold ${color}`}>{val}</p>
            <p className="text-xs text-espresso-muted mt-1">{label}</p>
          </Card>
        ))}
      </div>

      {/* Recovery message if relapsed today */}
      {todayRelapsed > 0 && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          className="p-4 bg-terracotta/10 border border-terracotta/25 rounded-xl">
          <p className="font-semibold text-espresso-light mb-1">You slipped. That's part of the path.</p>
          <p className="text-sm text-espresso-muted">"Fall seven times, rise eight." You don't have to be perfect today. You have to not give up. Close the tab, get up, do one push-up. Rebuild from this moment — not from yesterday.</p>
        </motion.div>
      )}

      {/* Emergency Tools */}
      <Card>
        <div className="flex items-center gap-2 mb-4">
          <Zap size={15} className="text-terracotta" />
          <p className="text-xs uppercase tracking-widest text-terracotta font-semibold">Quick Actions</p>
        </div>
        <p className="text-xs text-espresso-muted mb-3">Feeling an urge right now — pick one of these immediately:</p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
          {DISTRACTIONS.map(d => (
            <div key={d.label} className="p-3 bg-sand/60 hover:bg-sand border border-sand rounded-xl cursor-pointer transition-all group">
              <p className="text-xl mb-1">{d.icon}</p>
              <p className="text-xs font-semibold text-espresso-light">{d.label}</p>
              <p className="text-[10px] text-espresso-muted mt-1 opacity-0 group-hover:opacity-100 transition-opacity">{d.action}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Urge Log */}
        <div className="space-y-3">
          <p className="text-xs uppercase tracking-widest text-espresso-muted font-semibold">Urge Log</p>
          {logs.slice(0, 8).map(log => (
            <div key={log.id} className="flex items-center gap-3 p-3.5 card-warm">
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${log.actionTaken === 'resisted' ? 'bg-olive' : log.actionTaken === 'delayed' ? 'bg-gold' : 'bg-rose'}`} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-espresso-light">{log.trigger}</p>
                <p className="text-xs text-espresso-muted">{log.date} {log.time} · Intensity {log.intensity}/10</p>
              </div>
              <Badge variant={log.actionTaken === 'resisted' ? 'olive' : log.actionTaken === 'delayed' ? 'gold' : 'rose'}>
                {log.actionTaken}
              </Badge>
            </div>
          ))}
          {logs.length === 0 && (
            <div className="text-center py-8 text-espresso-muted">
              <Shield size={28} className="mx-auto mb-2 opacity-30" />
              <p className="text-sm">No urges logged yet.</p>
            </div>
          )}
        </div>

        {/* Education */}
        <div className="space-y-3">
          <p className="text-xs uppercase tracking-widest text-espresso-muted font-semibold">Understanding Yourself</p>
          {EDUCATION.map(e => (
            <div key={e.title} className="p-4 card-warm">
              <div className="flex items-center gap-2 mb-2">
                <BookOpen size={13} className="text-terracotta" />
                <p className="text-xs font-semibold text-espresso-light">{e.title}</p>
              </div>
              <p className="text-xs text-espresso-muted leading-relaxed">{e.body}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Reset / Set Streak Modal */}
      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Set Clean Start Date">
        <div className="space-y-4">
          <p className="text-sm text-espresso-muted">
            Set the date your current streak began. The counter will calculate days automatically from midnight, ticking over each night at 11:30 PM.
          </p>
          <Input label="Clean Since (date)" type="date" value={resetDate} onChange={e => setResetDate(e.target.value)} />
          <p className="text-xs text-espresso-muted">
            From <span className="text-espresso-light font-medium">{resetDate}</span> to today = <span className="font-semibold text-espresso-light">{calcCleanDays(resetDate)} days</span> clean.
          </p>
          <div className="flex gap-3">
            <Button onClick={() => saveStreak(resetDate)} className="flex-1">
              <Calendar size={14} /> Confirm
            </Button>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Milestone Editor Modal */}
      <Modal open={milestoneOpen} onClose={() => setMilestoneOpen(false)} title="Edit Milestones">
        <div className="space-y-4">
          <p className="text-sm text-espresso-muted">
            Milestones mark days worth celebrating. Add or remove any target.
          </p>
          <div className="flex flex-wrap gap-2">
            {milestones.map(m => (
              <span
                key={m}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold"
                style={{ background: 'rgba(200,160,72,0.12)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.25)' }}
              >
                {m}d
                <button onClick={() => removeMilestone(m)} className="opacity-60 hover:opacity-100">
                  <XIcon size={10} />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              label=""
              type="number"
              placeholder="Add days (e.g. 45)"
              value={newMilestone}
              onChange={e => setNewMilestone(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && addMilestone()}
            />
            <Button onClick={addMilestone} className="shrink-0 mt-auto">
              <Plus size={14} /> Add
            </Button>
          </div>
          <Button variant="ghost" onClick={() => setMilestoneOpen(false)} className="w-full">Done</Button>
        </div>
      </Modal>

      {/* Breathing Modal */}
      <Modal open={breathOpen} onClose={() => { setBreathOpen(false); setBreathActive(false); setBreathCount(0) }} title="4-7-8 Breathing">
        <div className="flex flex-col items-center gap-6 py-4">
          <p className="text-sm text-espresso-muted text-center">Inhale 4s → Hold 7s → Exhale 8s. Repeat 4 cycles. This activates your parasympathetic nervous system and dissolves urges.</p>
          <div className="relative flex items-center justify-center">
            <motion.div
              animate={breathActive ? {
                scale: breathPhase === 'inhale' ? 1.4 : breathPhase === 'hold' ? 1.4 : 1,
                backgroundColor: breathPhase === 'inhale' ? 'var(--color-olive-light)' : breathPhase === 'hold' ? 'var(--color-gold)' : 'var(--color-terracotta)',
              } : { scale: 1 }}
              transition={{ duration: breathPhase === 'inhale' ? 4 : breathPhase === 'hold' ? 7 : 8, ease: 'easeInOut' }}
              className="w-32 h-32 rounded-full bg-sand flex items-center justify-center"
            >
              <p className="font-display text-center text-espresso capitalize leading-tight">
                {breathActive ? breathPhase : 'Start'}
              </p>
            </motion.div>
          </div>
          <p className="font-display text-3xl text-espresso">{breathCount} / 4</p>
          <div className="flex gap-3">
            <Button onClick={() => setBreathActive(a => !a)} variant="primary" size="lg">
              {breathActive ? 'Pause' : 'Begin'}
            </Button>
            <Button variant="ghost" size="lg" onClick={() => { setBreathActive(false); setBreathCount(0) }}>Reset</Button>
          </div>
        </div>
      </Modal>

      {/* Log Urge Modal */}
      <Modal open={logOpen} onClose={() => setLogOpen(false)} title="Log an Urge">
        <div className="space-y-4">
          <p className="text-sm text-espresso-muted">Logging urges with honesty is one of the most powerful tools for change. What triggered it?</p>
          <div>
            <label className="block text-xs font-medium text-espresso-muted mb-2">Trigger</label>
            <div className="flex flex-wrap gap-2">
              {TRIGGERS.map(t => (
                <button key={t} onClick={() => setForm(p => ({ ...p, trigger: t }))}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-all ${form.trigger === t ? 'bg-terracotta text-white border-terracotta' : 'border-sand text-espresso-muted hover:border-terracotta/40'}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-espresso-muted mb-2">Intensity (1-10): {form.intensity}</label>
            <input type="range" min={1} max={10} value={form.intensity} onChange={e => setForm(p => ({ ...p, intensity: parseInt(e.target.value) }))} className="w-full accent-terracotta" />
          </div>
          <div>
            <label className="block text-xs font-medium text-espresso-muted mb-2">What did you do?</label>
            <div className="flex flex-col gap-2">
              {ACTIONS.map(a => (
                <button key={a.val} onClick={() => setForm(p => ({ ...p, actionTaken: a.val }))}
                  className={`p-3 text-left rounded-xl border text-sm transition-all ${form.actionTaken === a.val ? `border-${a.color} bg-${a.color}/10 text-${a.color}-dark` : 'border-sand text-espresso-muted hover:border-sand-dark'}`}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
          <Textarea label="Notes (optional)" placeholder="What were you thinking? What helped?" rows={2} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          <div className="flex gap-3">
            <Button onClick={logUrge} className="flex-1">Log It</Button>
            <Button variant="ghost" onClick={() => setLogOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
