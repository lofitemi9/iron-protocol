'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { format } from 'date-fns'
import { Plus, Dumbbell, Scale, Flame, Trash2 } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import { Input, Textarea } from '@/components/ui/Input'
import type { WorkoutLog, BodyStat } from '@/lib/types'

type WorkoutMood = 'brutal' | 'great' | 'good' | 'okay' | 'tough'
const MOODS: WorkoutMood[] = ['brutal', 'great', 'good', 'okay', 'tough']
const moodEmoji: Record<WorkoutMood, string> = { brutal: '🔥', great: '💪', good: '👍', okay: '😐', tough: '😤' }

export default function FitnessPage() {
  const [logs, setLogs] = useState<WorkoutLog[]>([])
  const [bodyStats, setBodyStats] = useState<BodyStat[]>([])
  const [tab, setTab] = useState<'log' | 'weight'>('log')
  const [logOpen, setLogOpen] = useState(false)
  const [weightOpen, setWeightOpen] = useState(false)

  const [form, setForm] = useState({ name: '', duration: '', mood: 'good' as WorkoutMood, notes: '' })
  const [weightForm, setWeightForm] = useState({ weight: '', bodyFat: '' })

  const today = format(new Date(), 'yyyy-MM-dd')

  useEffect(() => {
    Promise.all([
      fetch('/api/workout').then(r => r.json()),
      fetch('/api/body-stats').then(r => r.json()),
    ]).then(([w, b]) => { setLogs(Array.isArray(w) ? w : []); setBodyStats(Array.isArray(b) ? b : []) })
  }, [])

  const logWorkout = async () => {
    if (!form.name) return
    const payload = { name: form.name, duration: parseInt(form.duration) || 0, mood: form.mood, notes: form.notes, date: today, exercises: [] }
    const res = await fetch('/api/workout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const log = await res.json()
    setLogs(p => [log, ...p])
    setForm({ name: '', duration: '', mood: 'good', notes: '' })
    setLogOpen(false)
  }

  const logWeight = async () => {
    if (!weightForm.weight) return
    const payload = { date: today, weight: parseFloat(weightForm.weight), bodyFat: weightForm.bodyFat ? parseFloat(weightForm.bodyFat) : null }
    const res = await fetch('/api/body-stats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    const stat = await res.json()
    setBodyStats(p => [...p, stat])
    setWeightForm({ weight: '', bodyFat: '' })
    setWeightOpen(false)
  }

  const deleteLog = async (id: string) => {
    setLogs(p => p.filter(l => l.id !== id))
    await fetch(`/api/workout?id=${id}`, { method: 'DELETE' })
  }

  const thisWeek = logs.filter(l => Math.abs(new Date().getTime() - new Date(l.date).getTime()) < 7 * 86400000).length
  const chartData = bodyStats.slice(-20).map(s => ({ date: s.date.slice(5), weight: s.weight, fat: s.bodyFat }))
  const latestWeight = bodyStats[bodyStats.length - 1]

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-title text-3xl">Fitness</h1>
          <p className="text-espresso-muted text-sm mt-1">{logs.length} sessions logged · use Lyfta for exercise detail</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setWeightOpen(true)}><Scale size={15} /> Log Weight</Button>
          <Button onClick={() => setLogOpen(true)}><Plus size={15} /> Log Session</Button>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="text-center">
          <Dumbbell size={18} className="text-terracotta mx-auto mb-2" />
          <p className="font-display text-2xl text-espresso font-semibold">{logs.length}</p>
          <p className="text-xs text-espresso-muted">total sessions</p>
        </Card>
        <Card className="text-center">
          <Flame size={18} className="text-gold mx-auto mb-2" />
          <p className="font-display text-2xl text-espresso font-semibold">{thisWeek}</p>
          <p className="text-xs text-espresso-muted">this week</p>
        </Card>
        <Card className="text-center">
          <Scale size={18} className="text-olive mx-auto mb-2" />
          <p className="font-display text-2xl text-espresso font-semibold">{latestWeight ? `${latestWeight.weight}` : '—'}</p>
          <p className="text-xs text-espresso-muted">kg</p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-sand/60 rounded-xl w-fit">
        {(['log', 'weight'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${tab === t ? 'tab-active-amber' : 'text-espresso-muted hover:text-espresso'}`}>
            {t === 'log' ? 'Session Log' : 'Weight Chart'}
          </button>
        ))}
      </div>

      {tab === 'log' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
          {logs.slice(0, 15).map(log => (
            <Card key={log.id} className="group">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{moodEmoji[log.mood as WorkoutMood] || '💪'}</span>
                  <div>
                    <p className="font-medium text-espresso-light">{log.name}</p>
                    <p className="text-xs text-espresso-muted mt-0.5">{log.date} · {log.duration}min</p>
                    {log.notes && <p className="text-xs text-espresso-muted/70 mt-0.5 italic">{log.notes}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="terracotta">{log.mood}</Badge>
                  <button onClick={() => deleteLog(log.id)} className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-rose p-1 transition-all">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </Card>
          ))}
          {logs.length === 0 && (
            <div className="text-center py-16 text-espresso-muted">
              <Dumbbell size={40} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No sessions logged yet.</p>
              <p className="text-sm mt-1">Log your first session. Use voice — say &quot;did chest day, 60 minutes&quot;.</p>
            </div>
          )}
        </motion.div>
      )}

      {tab === 'weight' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <Card>
            <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-4">Weight Progress</p>
            {chartData.length > 1 ? (
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-sand)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--color-espresso-muted)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--color-espresso-muted)' }} domain={['auto', 'auto']} />
                  <Tooltip />
                  <Line type="monotone" dataKey="weight" stroke="var(--color-terracotta)" strokeWidth={2} dot={{ r: 3, fill: 'var(--color-terracotta)' }} name="Weight (kg)" />
                  {chartData.some(d => d.fat) && (
                    <Line type="monotone" dataKey="fat" stroke="var(--color-olive)" strokeWidth={2} dot={{ r: 3, fill: 'var(--color-olive)' }} name="Body Fat %" />
                  )}
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-48 flex items-center justify-center text-espresso-muted text-sm">
                Log at least 2 weigh-ins to see your progress chart.
              </div>
            )}
          </Card>

          <div className="grid grid-cols-2 gap-3">
            {bodyStats.slice(-5).reverse().map(s => (
              <Card key={s.id} className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-espresso-light">{s.weight} kg</p>
                  <p className="text-xs text-espresso-muted">{s.date}</p>
                </div>
                {s.bodyFat && <Badge variant="olive">{s.bodyFat}% fat</Badge>}
              </Card>
            ))}
          </div>
        </motion.div>
      )}

      {/* Log Session Modal */}
      <Modal open={logOpen} onClose={() => setLogOpen(false)} title="Log Session">
        <div className="space-y-4">
          <Input label="Session name" placeholder="e.g. Push Day, 5K Run, Upper Body" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
          <Input label="Duration (minutes)" type="number" value={form.duration} onChange={e => setForm(p => ({ ...p, duration: e.target.value }))} placeholder="60" />
          <div>
            <label className="block text-xs font-medium text-espresso-muted mb-1.5">How did it feel?</label>
            <div className="flex gap-2">
              {MOODS.map(m => (
                <button key={m} onClick={() => setForm(p => ({ ...p, mood: m }))}
                  className={`flex-1 py-2 rounded-xl text-xl transition-all ${form.mood === m ? 'bg-terracotta/20 ring-1 ring-terracotta' : 'bg-sand hover:bg-sand-dark'}`}
                  title={m}>{moodEmoji[m]}</button>
              ))}
            </div>
          </div>
          <Textarea label="Notes (optional)" placeholder="PR? Tough set? Recovery day?" rows={2} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
          <div className="flex gap-3">
            <Button onClick={logWorkout} className="flex-1">Save Session</Button>
            <Button variant="ghost" onClick={() => setLogOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Log Weight Modal */}
      <Modal open={weightOpen} onClose={() => setWeightOpen(false)} title="Log Weight">
        <div className="space-y-4">
          <Input label="Weight (kg)" type="number" step="0.1" placeholder="75.5" value={weightForm.weight} onChange={e => setWeightForm(p => ({ ...p, weight: e.target.value }))} />
          <Input label="Body Fat % (optional)" type="number" step="0.1" placeholder="15.0" value={weightForm.bodyFat} onChange={e => setWeightForm(p => ({ ...p, bodyFat: e.target.value }))} />
          <div className="flex gap-3">
            <Button onClick={logWeight} className="flex-1">Save</Button>
            <Button variant="ghost" onClick={() => setWeightOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
