'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Heart, CheckCircle2, Circle, Plus, Trash2, Sun, Moon, Clock, Pencil } from 'lucide-react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import type { RoutineItem, RoutineType } from '@/lib/types'
import { format } from 'date-fns'

const KEGEL_PROGRAM = [
  { week: 1, sets: 3, reps: 10, hold: 3, rest: 5, description: 'Identify and engage the pelvic floor. Slow, deliberate contractions.' },
  { week: 2, sets: 3, reps: 12, hold: 5, rest: 5, description: 'Increase hold time. Focus on full relaxation between reps.' },
  { week: 3, sets: 4, reps: 12, hold: 7, rest: 5, description: 'Add a fourth set. Quality over speed.' },
  { week: 4, sets: 4, reps: 15, hold: 10, rest: 5, description: 'Full hold time. Add quick-flick exercises at the end.' },
]

const STRETCHES = [
  { name: 'Hip Flexor Stretch', duration: '60s each side', desc: 'Kneeling lunge position. Push hips forward gently. Essential if you sit for long periods.' },
  { name: 'Thoracic Rotation', duration: '10 reps each side', desc: 'Seated, hands behind head. Rotate slowly. Builds spinal mobility and posture.' },
  { name: 'Dead Hang', duration: '30-60s', desc: 'Hang from a bar with full dead weight. Decompresses spine, builds grip strength.' },
  { name: 'Child\'s Pose', duration: '90s', desc: 'Arms extended forward, hips back. Full lower back release.' },
  { name: 'Pigeon Pose', duration: '90s each side', desc: 'Deep hip opener. Releases tension from training and sitting.' },
  { name: 'Neck Rolls', duration: '2 min total', desc: 'Slow circles. Releases tech-neck tension from phone and computer use.' },
]

const POSTURE_TIPS = [
  'Roll shoulders back and down — not pulled up. Shoulder blades tucked toward spine.',
  'Head neutral: ears over shoulders, not forward. Think: tall, not tense.',
  'Set a 30-minute phone reminder during desk work to reset your posture.',
  'Walk with intention: heel-to-toe, arms swinging naturally, eyes forward.',
  'Strengthen your mid-back (rows, face pulls) — this is what holds good posture.',
]

export default function WellnessPage() {
  const [routines, setRoutines] = useState<RoutineItem[]>([])
  const [addOpen, setAddOpen] = useState(false)
  const [tab, setTab] = useState<'routines' | 'kegel' | 'stretch' | 'posture'>('routines')
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set())
  const [dailyFlags, setDailyFlags] = useState<{ morning: boolean; evening: boolean }>({ morning: false, evening: false })
  const [form, setForm] = useState({ title: '', duration: '', type: 'morning' as RoutineType, icon: '⭕' })
  const [editingItem, setEditingItem] = useState<RoutineItem | null>(null)
  const [editForm, setEditForm] = useState({ title: '', duration: '', type: 'morning' as RoutineType, icon: '⭕' })
  const [kegelWeek, setKegelWeek] = useState(1)
  const [kegelActive, setKegelActive] = useState(false)
  const [kegelPhase, setKegelPhase] = useState<'hold' | 'rest'>('hold')
  const [kegelCount, setKegelCount] = useState(0)
  const [kegelTimer, setKegelTimer] = useState(0)

  const today = format(new Date(), 'yyyy-MM-dd')

  useEffect(() => {
    fetch('/api/routines').then(r => r.json()).then(d => setRoutines(Array.isArray(d) ? d : []))
    const saved = localStorage.getItem(`wellness-completed-${today}`)
    if (saved) setCompletedIds(new Set(JSON.parse(saved)))
    // Reconcile with DailyLog so voice ("done my morning routine") and UI agree
    fetch(`/api/daily?date=${today}`)
      .then(r => r.json())
      .then(log => { if (log) setDailyFlags({ morning: !!log.morningRoutineDone, evening: !!log.eveningRoutineDone }) })
      .catch(() => {})
  }, [today])

  // When Anima has marked a routine done, reflect it by checking that block's items
  useEffect(() => {
    if (!routines.length) return
    setCompletedIds(prev => {
      const next = new Set(prev)
      if (dailyFlags.morning) routines.filter(r => r.type === 'morning').forEach(r => next.add(r.id))
      if (dailyFlags.evening) routines.filter(r => r.type === 'evening').forEach(r => next.add(r.id))
      return next
    })
  }, [routines, dailyFlags])

  const syncRoutineFlag = (type: RoutineType, completed: Set<string>) => {
    const itemsOfType = routines.filter(r => r.type === type)
    const allDone = itemsOfType.length > 0 && itemsOfType.every(r => completed.has(r.id))
    const field = type === 'morning' ? 'morningRoutineDone' : 'eveningRoutineDone'
    setDailyFlags(f => ({ ...f, [type]: allDone }))
    fetch('/api/daily', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: today, [field]: allDone }),
    }).catch(() => {})
  }

  const toggleItem = (id: string) => {
    const next = new Set(completedIds)
    next.has(id) ? next.delete(id) : next.add(id)
    setCompletedIds(next)
    localStorage.setItem(`wellness-completed-${today}`, JSON.stringify([...next]))
    const item = routines.find(r => r.id === id)
    if (item) syncRoutineFlag(item.type, next)
  }

  const addRoutineItem = async () => {
    if (!form.title) return
    const res = await fetch('/api/routines', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, duration: parseInt(form.duration) || 5 }) })
    const item = await res.json()
    setRoutines(p => [...p, item])
    setForm({ title: '', duration: '', type: 'morning', icon: '⭕' })
    setAddOpen(false)
  }

  const deleteItem = async (id: string) => {
    setRoutines(p => p.filter(r => r.id !== id))
    await fetch(`/api/routines?id=${id}`, { method: 'DELETE' })
  }

  const openEdit = (item: RoutineItem) => {
    setEditingItem(item)
    setEditForm({ title: item.title, duration: String(item.duration), type: item.type, icon: item.icon })
  }

  const saveEdit = async () => {
    if (!editingItem || !editForm.title) return
    const updated = { id: editingItem.id, ...editForm, duration: parseInt(editForm.duration) || 5 }
    const res = await fetch('/api/routines', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated) })
    const item = await res.json()
    setRoutines(p => p.map(r => r.id === item.id ? item : r))
    setEditingItem(null)
  }

  const morningItems = routines.filter(r => r.type === 'morning')
  const eveningItems = routines.filter(r => r.type === 'evening')
  const morningDone = morningItems.filter(r => completedIds.has(r.id)).length
  const eveningDone = eveningItems.filter(r => completedIds.has(r.id)).length

  const prog = KEGEL_PROGRAM[kegelWeek - 1]

  // Kegel timer
  useEffect(() => {
    if (!kegelActive) return
    const interval = setInterval(() => {
      setKegelTimer(t => {
        const limit = kegelPhase === 'hold' ? prog.hold : prog.rest
        if (t >= limit - 1) {
          if (kegelPhase === 'hold') {
            setKegelPhase('rest')
            return 0
          } else {
            setKegelCount(c => c + 1)
            if (kegelCount + 1 >= prog.reps) { setKegelActive(false); return 0 }
            setKegelPhase('hold')
            return 0
          }
        }
        return t + 1
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [kegelActive, kegelPhase, kegelCount, prog])

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-title text-3xl">Wellness</h1>
          <p className="text-espresso-muted text-sm mt-1">Routines · Mobility · Pelvic Health</p>
        </div>
        {tab === 'routines' && <Button onClick={() => setAddOpen(true)}><Plus size={15} /> Add Item</Button>}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-sand/60 rounded-xl w-fit">
        {(['routines', 'kegel', 'stretch', 'posture'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium capitalize transition-all ${tab === t ? 'tab-active-amber' : 'text-espresso-muted hover:text-espresso'}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'routines' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
          {/* Morning */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Sun size={16} className="text-gold" />
              <p className="text-xs uppercase tracking-widest text-espresso-muted font-semibold">Morning Routine</p>
              <Badge variant="gold">{morningDone}/{morningItems.length}</Badge>
            </div>
            <div className="space-y-2.5">
              {morningItems.map(item => (
                <Card key={item.id} className={`flex items-center gap-3 group cursor-pointer transition-all ${completedIds.has(item.id) ? 'opacity-60' : ''}`}
                  onClick={() => toggleItem(item.id)} padding="sm">
                  {completedIds.has(item.id)
                    ? <CheckCircle2 size={20} className="text-olive flex-shrink-0" />
                    : <Circle size={20} className="text-sand-dark flex-shrink-0 group-hover:text-terracotta transition-colors" />}
                  <span className="text-xl">{item.icon}</span>
                  <div className="flex-1">
                    <p className={`text-sm font-medium ${completedIds.has(item.id) ? 'line-through text-espresso-muted' : 'text-espresso-light'}`}>{item.title}</p>
                    {item.duration > 0 && <p className="text-xs text-espresso-muted">{item.duration} min</p>}
                  </div>
                  <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-all">
                    <button onClick={e => { e.stopPropagation(); openEdit(item) }}
                      className="text-espresso-muted hover:text-terracotta p-1">
                      <Pencil size={13} />
                    </button>
                    <button onClick={e => { e.stopPropagation(); deleteItem(item.id) }}
                      className="text-espresso-muted hover:text-rose p-1">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          {/* Evening */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Moon size={16} className="text-espresso-muted" />
              <p className="text-xs uppercase tracking-widest text-espresso-muted font-semibold">Evening Routine</p>
              <Badge variant="sand">{eveningDone}/{eveningItems.length}</Badge>
            </div>
            <div className="space-y-2.5">
              {eveningItems.map(item => (
                <Card key={item.id} className={`flex items-center gap-3 group cursor-pointer transition-all ${completedIds.has(item.id) ? 'opacity-60' : ''}`}
                  onClick={() => toggleItem(item.id)} padding="sm">
                  {completedIds.has(item.id)
                    ? <CheckCircle2 size={20} className="text-olive flex-shrink-0" />
                    : <Circle size={20} className="text-sand-dark flex-shrink-0 group-hover:text-terracotta transition-colors" />}
                  <span className="text-xl">{item.icon}</span>
                  <div className="flex-1">
                    <p className={`text-sm font-medium ${completedIds.has(item.id) ? 'line-through text-espresso-muted' : 'text-espresso-light'}`}>{item.title}</p>
                    {item.duration > 0 && <p className="text-xs text-espresso-muted">{item.duration} min</p>}
                  </div>
                  <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-all">
                    <button onClick={e => { e.stopPropagation(); openEdit(item) }}
                      className="text-espresso-muted hover:text-terracotta p-1">
                      <Pencil size={13} />
                    </button>
                    <button onClick={e => { e.stopPropagation(); deleteItem(item.id) }}
                      className="text-espresso-muted hover:text-rose p-1">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </motion.div>
      )}

      {tab === 'kegel' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <Card>
            <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-2">Why Kegel Exercises</p>
            <p className="text-sm text-espresso-muted leading-relaxed">Pelvic floor strength supports sexual health, bladder control, core stability, and confidence. This is a core part of physical recovery and masculinity. It takes 8–12 weeks to see significant results. Consistency is everything.</p>
          </Card>

          {/* Week Selector */}
          <div className="flex gap-2 flex-wrap">
            {[1,2,3,4].map(w => (
              <button key={w} onClick={() => { setKegelWeek(w); setKegelActive(false); setKegelCount(0); setKegelTimer(0); setKegelPhase('hold') }}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition-all border ${kegelWeek === w ? 'bg-terracotta text-white border-terracotta' : 'border-sand text-espresso-muted hover:border-terracotta/40'}`}>
                Week {w}
              </button>
            ))}
          </div>

          <Card className="text-center">
            <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-1">Week {kegelWeek} Protocol</p>
            <p className="text-sm text-espresso-muted mb-4">{prog.description}</p>
            <div className="grid grid-cols-3 gap-3 mb-6">
              <div><p className="font-display text-2xl text-espresso font-bold">{prog.sets}</p><p className="text-xs text-espresso-muted">Sets</p></div>
              <div><p className="font-display text-2xl text-espresso font-bold">{prog.reps}</p><p className="text-xs text-espresso-muted">Reps</p></div>
              <div><p className="font-display text-2xl text-espresso font-bold">{prog.hold}s</p><p className="text-xs text-espresso-muted">Hold</p></div>
            </div>

            {/* Timer Display */}
            <div className="flex flex-col items-center gap-4 mb-6">
              <div className={`w-32 h-32 rounded-full flex items-center justify-center text-center transition-all duration-500 ${kegelPhase === 'hold' && kegelActive ? 'gradient-terracotta' : 'bg-sand'}`}>
                <div>
                  <p className={`font-display text-3xl font-bold ${kegelPhase === 'hold' && kegelActive ? 'text-white' : 'text-espresso'}`}>{kegelPhase === 'hold' ? prog.hold - kegelTimer : prog.rest - kegelTimer}</p>
                  <p className={`text-xs capitalize mt-1 ${kegelPhase === 'hold' && kegelActive ? 'text-white/80' : 'text-espresso-muted'}`}>{kegelActive ? kegelPhase : 'ready'}</p>
                </div>
              </div>
              <p className="text-sm text-espresso-muted">Rep {Math.min(kegelCount + 1, prog.reps)} / {prog.reps}</p>
            </div>

            <div className="flex gap-3 justify-center">
              <Button onClick={() => setKegelActive(a => !a)} size="lg" variant={kegelActive ? 'ghost' : 'primary'}>
                {kegelActive ? 'Pause' : kegelCount === 0 ? 'Start Session' : 'Resume'}
              </Button>
              <Button variant="ghost" size="lg" onClick={() => { setKegelActive(false); setKegelCount(0); setKegelTimer(0); setKegelPhase('hold') }}>Reset</Button>
            </div>
          </Card>
        </motion.div>
      )}

      {tab === 'stretch' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
          <p className="text-sm text-espresso-muted">Daily mobility is recovery insurance. 10 minutes of these stretches prevents injury and improves posture more than most people realize.</p>
          {STRETCHES.map(stretch => (
            <Card key={stretch.name} className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl gradient-olive flex items-center justify-center flex-shrink-0">
                <Heart size={16} className="text-white" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <p className="font-medium text-espresso-light">{stretch.name}</p>
                  <Badge variant="sand" className="text-[10px]">
                    <Clock size={9} className="inline mr-0.5" />{stretch.duration}
                  </Badge>
                </div>
                <p className="text-xs text-espresso-muted leading-relaxed">{stretch.desc}</p>
              </div>
            </Card>
          ))}
        </motion.div>
      )}

      {tab === 'posture' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <Card variant="espresso">
            <p className="text-xs uppercase tracking-widest text-gold/70 font-semibold mb-2">Posture = Silent Communication</p>
            <p className="text-espresso-muted text-sm leading-relaxed">How you carry yourself signals everything about how you see yourself. Good posture isn't just physical — it changes your hormones, your confidence, and how others perceive you. It's a discipline, like any other.</p>
          </Card>
          {POSTURE_TIPS.map((tip, i) => (
            <Card key={i} className="flex items-start gap-3">
              <span className="text-terracotta font-display text-xl font-bold">{i + 1}.</span>
              <p className="text-sm text-espresso-light leading-relaxed">{tip}</p>
            </Card>
          ))}
        </motion.div>
      )}

      {/* Edit Routine Modal */}
      <Modal open={!!editingItem} onClose={() => setEditingItem(null)} title="Edit Routine Item">
        <div className="space-y-4">
          <Input label="Item" placeholder="e.g. Cold shower" value={editForm.title} onChange={e => setEditForm(p => ({ ...p, title: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Duration (minutes)" type="number" placeholder="5" value={editForm.duration} onChange={e => setEditForm(p => ({ ...p, duration: e.target.value }))} />
            <Input label="Icon (emoji)" placeholder="🚿" value={editForm.icon} onChange={e => setEditForm(p => ({ ...p, icon: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['morning', 'evening'] as const).map(type => (
              <button key={type} onClick={() => setEditForm(p => ({ ...p, type }))}
                className={`py-2.5 rounded-xl text-sm font-medium capitalize transition-all border ${editForm.type === type ? 'bg-terracotta text-white border-terracotta' : 'border-sand text-espresso-muted'}`}>
                {type}
              </button>
            ))}
          </div>
          <div className="flex gap-3">
            <Button onClick={saveEdit} className="flex-1">Save Changes</Button>
            <Button variant="ghost" onClick={() => setEditingItem(null)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Add Routine Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Routine Item">
        <div className="space-y-4">
          <Input label="Item" placeholder="e.g. Cold shower" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Duration (minutes)" type="number" placeholder="5" value={form.duration} onChange={e => setForm(p => ({ ...p, duration: e.target.value }))} />
            <Input label="Icon (emoji)" placeholder="🚿" value={form.icon} onChange={e => setForm(p => ({ ...p, icon: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['morning', 'evening'] as const).map(type => (
              <button key={type} onClick={() => setForm(p => ({ ...p, type }))}
                className={`py-2.5 rounded-xl text-sm font-medium capitalize transition-all border ${form.type === type ? 'bg-terracotta text-white border-terracotta' : 'border-sand text-espresso-muted'}`}>
                {type}
              </button>
            ))}
          </div>
          <div className="flex gap-3">
            <Button onClick={addRoutineItem} className="flex-1">Add Item</Button>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
