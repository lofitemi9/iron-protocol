'use client'

import { useEffect, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { format } from 'date-fns'
import { BookOpen, ChevronLeft, ChevronRight, Plus, Trash2, Star } from 'lucide-react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import { formatDate } from '@/lib/utils'
import type { JournalEntry } from '@/lib/types'

const MOOD_LABELS = ['', 'Terrible', 'Very Bad', 'Bad', 'Low', 'Neutral', 'Decent', 'Good', 'Great', 'Excellent', 'Perfect']

const PROMPTS = {
  gratitude: ['What three things am I grateful for today?', 'Who helped me recently?', 'What small thing made today better?'],
  focus: ['What would make today truly meaningful?', 'What is the ONE thing that matters most today?', 'What would I regret not doing today?'],
  reflection: ['What distracted me today?', 'What would my future self think of today?', 'What am I avoiding — and why?', 'Where did I show up with discipline?'],
  vision: ['Who do I want to become?', 'What does my ideal day look like in 2 years?', 'What would I do if I knew I couldn\'t fail?'],
}

export default function JournalPage() {
  const [entry, setEntry] = useState<Partial<JournalEntry>>({
    gratitude: ['', '', ''],
    todaysFocus: '',
    brainDump: '',
    futureVision: '',
    mood: 5,
    reflection: '',
    wins: [''],
    challenges: '',
    tomorrowIntention: '',
  })
  const [pastEntries, setPastEntries] = useState<JournalEntry[]>([])
  const [viewMode, setViewMode] = useState<'write' | 'history'>('write')
  const [selectedEntry, setSelectedEntry] = useState<JournalEntry | null>(null)
  const [saved, setSaved] = useState(false)

  const today = format(new Date(), 'yyyy-MM-dd')

  const loadData = useCallback(async () => {
    const [todayEntry, all] = await Promise.all([
      fetch(`/api/journal?date=${today}`).then(r => r.json()),
      fetch('/api/journal').then(r => r.json()),
    ])
    if (todayEntry) setEntry(todayEntry)
    setPastEntries(Array.isArray(all) ? all.filter((e: JournalEntry) => e.date !== today) : [])
  }, [today])

  useEffect(() => { loadData() }, [loadData])

  const save = async () => {
    await fetch('/api/journal', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...entry, date: today }),
    })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const updateGratitude = (i: number, val: string) => {
    const g = [...(entry.gratitude || ['', '', ''])]
    g[i] = val
    setEntry(p => ({ ...p, gratitude: g }))
  }

  const updateWin = (i: number, val: string) => {
    const w = [...(entry.wins || [''])]
    w[i] = val
    setEntry(p => ({ ...p, wins: w }))
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-title text-3xl">Journal</h1>
          <p className="text-espresso-muted text-sm mt-1">{format(new Date(), 'EEEE, MMMM d')}</p>
        </div>
        <div className="flex gap-2 items-center">
          <div className="flex gap-1 p-1 bg-sand/60 rounded-xl">
            {(['write', 'history'] as const).map(m => (
              <button key={m} onClick={() => setViewMode(m)} className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-all ${viewMode === m ? 'tab-active-amber' : 'text-espresso-muted'}`}>{m}</button>
            ))}
          </div>
          {viewMode === 'write' && (
            <Button onClick={save} variant={saved ? 'gold' : 'primary'} size="sm">
              {saved ? '✓ Saved' : 'Save Entry'}
            </Button>
          )}
        </div>
      </div>

      {viewMode === 'write' ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-5">
          {/* Mood */}
          <Card>
            <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-3">How are you today?</p>
            <div className="flex items-center gap-3">
              <input type="range" min={1} max={10} value={entry.mood || 5} onChange={e => setEntry(p => ({ ...p, mood: parseInt(e.target.value) }))}
                className="flex-1 accent-terracotta" />
              <div className="text-center w-20">
                <p className="font-display text-2xl text-espresso font-bold">{entry.mood || 5}</p>
                <p className="text-xs text-espresso-muted">{MOOD_LABELS[entry.mood || 5]}</p>
              </div>
            </div>
          </Card>

          {/* Gratitude */}
          <Card>
            <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-1">Gratitude</p>
            <p className="text-xs text-espresso-muted mb-4 italic">"{PROMPTS.gratitude[0]}"</p>
            <div className="space-y-3">
              {[0, 1, 2].map(i => (
                <div key={i} className="flex items-start gap-3">
                  <span className="text-terracotta font-display text-xl mt-0.5">{i + 1}.</span>
                  <textarea
                    value={(entry.gratitude || ['', '', ''])[i] || ''}
                    onChange={e => updateGratitude(i, e.target.value)}
                    placeholder="I'm grateful for..."
                    rows={1}
                    className="journal-textarea flex-1 resize-none"
                    style={{ minHeight: 36 }}
                  />
                </div>
              ))}
            </div>
          </Card>

          {/* Today's Focus */}
          <Card>
            <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-1">Today's Intention</p>
            <p className="text-xs text-espresso-muted mb-4 italic">"{PROMPTS.focus[0]}"</p>
            <textarea value={entry.todaysFocus || ''} onChange={e => setEntry(p => ({ ...p, todaysFocus: e.target.value }))}
              placeholder="Today I intend to..." rows={3} className="journal-textarea w-full resize-none" />
          </Card>

          {/* Brain Dump */}
          <Card>
            <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-1">Brain Dump</p>
            <p className="text-xs text-espresso-muted mb-4 italic">Anything on your mind. Thoughts, worries, ideas. No filter.</p>
            <textarea value={entry.brainDump || ''} onChange={e => setEntry(p => ({ ...p, brainDump: e.target.value }))}
              placeholder="Everything in my head right now..." rows={5} className="journal-textarea w-full resize-none" />
          </Card>

          {/* Reflection */}
          <Card>
            <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-1">End of Day Reflection</p>
            <p className="text-xs text-espresso-muted mb-4 italic">"{PROMPTS.reflection[0]}"</p>
            <textarea value={entry.reflection || ''} onChange={e => setEntry(p => ({ ...p, reflection: e.target.value }))}
              placeholder="Today I noticed..." rows={4} className="journal-textarea w-full resize-none" />
          </Card>

          {/* Wins */}
          <Card>
            <div className="flex items-center gap-2 mb-1">
              <Star size={14} className="text-gold" />
              <p className="text-xs uppercase tracking-widest text-terracotta font-semibold">Today's Wins</p>
            </div>
            <p className="text-xs text-espresso-muted mb-4">Even small ones count.</p>
            <div className="space-y-2.5">
              {(entry.wins || ['']).map((win, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="text-gold mt-0.5">✦</span>
                  <input value={win} onChange={e => updateWin(i, e.target.value)}
                    placeholder="I showed up for..."
                    className="flex-1 bg-transparent border-0 border-b border-sand focus:border-terracotta outline-none text-sm text-espresso-light py-1 transition-colors" />
                </div>
              ))}
              <button onClick={() => setEntry(p => ({ ...p, wins: [...(p.wins || ['']), ''] }))}
                className="text-xs text-terracotta hover:underline flex items-center gap-1 mt-2">
                <Plus size={12} /> Add win
              </button>
            </div>
          </Card>

          {/* Challenges + Tomorrow */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-3">What challenged me?</p>
              <textarea value={entry.challenges || ''} onChange={e => setEntry(p => ({ ...p, challenges: e.target.value }))}
                placeholder="Where did I struggle?" rows={3} className="journal-textarea w-full resize-none" />
            </Card>
            <Card>
              <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-3">Tomorrow's Intention</p>
              <textarea value={entry.tomorrowIntention || ''} onChange={e => setEntry(p => ({ ...p, tomorrowIntention: e.target.value }))}
                placeholder="Tomorrow I will..." rows={3} className="journal-textarea w-full resize-none" />
            </Card>
          </div>

          {/* Future Vision */}
          <Card variant="espresso">
            <p className="text-xs uppercase tracking-widest text-gold/70 font-semibold mb-1">Future Vision</p>
            <p className="text-xs text-espresso-muted mb-4 italic">"{PROMPTS.vision[0]}"</p>
            <textarea value={entry.futureVision || ''} onChange={e => setEntry(p => ({ ...p, futureVision: e.target.value }))}
              placeholder="In the future I see myself..." rows={4}
              className="w-full bg-transparent text-espresso-light placeholder:text-espresso-muted/60 outline-none resize-none font-display text-sm leading-relaxed" />
          </Card>

          <div className="flex justify-end">
            <Button onClick={save} variant={saved ? 'gold' : 'primary'} size="lg">
              {saved ? '✓ Entry Saved' : 'Save Today\'s Entry'}
            </Button>
          </div>
        </motion.div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
          {pastEntries.length === 0 ? (
            <div className="text-center py-16 text-espresso-muted">
              <BookOpen size={40} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No past entries yet.</p>
              <p className="text-sm mt-1">Your journal will build here over time.</p>
            </div>
          ) : pastEntries.map(e => (
            <Card key={e.id} className="cursor-pointer hover:shadow-md transition-all" onClick={() => setSelectedEntry(e)}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-medium text-espresso-light">{formatDate(e.date)}</p>
                  <p className="text-xs text-espresso-muted mt-1 line-clamp-2">{e.todaysFocus || e.reflection || e.brainDump || '(No content)'}</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 ml-4">
                  <span className="text-xs text-espresso-muted">Mood {e.mood}/10</span>
                  <Badge variant={e.mood >= 7 ? 'olive' : e.mood >= 5 ? 'sand' : 'rose'}>{MOOD_LABELS[e.mood]}</Badge>
                </div>
              </div>
            </Card>
          ))}

          {/* View past entry overlay */}
          <AnimatePresence>
            {selectedEntry && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(3,6,14,0.75)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
                onClick={() => setSelectedEntry(null)}>
                <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }}
                  className="card-warm w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6"
                  onClick={e => e.stopPropagation()}>
                  <div className="flex justify-between items-center mb-5">
                    <h2 className="font-display text-2xl text-espresso">{formatDate(selectedEntry.date)}</h2>
                    <button onClick={() => setSelectedEntry(null)} className="text-espresso-muted hover:text-espresso p-1">✕</button>
                  </div>
                  {selectedEntry.todaysFocus && <div className="mb-4"><p className="text-xs text-terracotta uppercase tracking-widest font-semibold mb-1">Intention</p><p className="text-espresso-light">{selectedEntry.todaysFocus}</p></div>}
                  {selectedEntry.reflection && <div className="mb-4"><p className="text-xs text-terracotta uppercase tracking-widest font-semibold mb-1">Reflection</p><p className="text-espresso-light">{selectedEntry.reflection}</p></div>}
                  {selectedEntry.wins.filter(Boolean).length > 0 && <div className="mb-4"><p className="text-xs text-terracotta uppercase tracking-widest font-semibold mb-2">Wins</p>{selectedEntry.wins.filter(Boolean).map((w, i) => <p key={i} className="text-espresso-light text-sm">✦ {w}</p>)}</div>}
                  {selectedEntry.futureVision && <div className="mb-4"><p className="text-xs text-terracotta uppercase tracking-widest font-semibold mb-1">Future Vision</p><p className="text-espresso-light italic font-display">{selectedEntry.futureVision}</p></div>}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </div>
  )
}
