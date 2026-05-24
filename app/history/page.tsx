'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { format, parseISO } from 'date-fns'
import { ChevronDown, Moon, Droplets, Beef, Flame, Dumbbell, Utensils, TrendingUp, Mail, Check, Loader2 } from 'lucide-react'
import Card from '@/components/ui/Card'
import { formatWater } from '@/lib/utils'

type DayEntry = {
  date: string
  log?: {
    mood: number; energy: number; sleepHours: number; sleepQuality: number
    hydrationGlasses: number; proteinGrams: number; caloriesTotal: number
    focusMinutes: number; morningRoutineDone: boolean; eveningRoutineDone: boolean; dayRating: number
  }
  nutrition?: {
    calories: number; protein: number; carbs: number; fat: number
    meals: Array<{ id: string; name: string; type: string; calories: number; protein: number; carbs: number; fat: number; time: string }>
  }
  workouts: Array<{ id: string; name: string; duration: number; mood: string }>
  habitsCompleted: number
  habitsTotal: number
}

const MOOD_LABELS: Record<number, string> = { 1: 'Terrible', 2: 'Bad', 3: 'Low', 4: 'Meh', 5: 'Okay', 6: 'Fine', 7: 'Good', 8: 'Great', 9: 'Excellent', 10: 'Amazing' }
const MOOD_COLOR = (m: number) => m >= 8 ? 'text-olive-light' : m >= 6 ? 'text-gold' : m >= 4 ? 'text-espresso-muted' : 'text-rose'

export default function HistoryPage() {
  const [days, setDays] = useState<DayEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [sendingReport, setSendingReport] = useState<string | null>(null)
  const [sentReport, setSentReport] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/history')
      .then(r => r.json())
      .then(d => { setDays(d.days || []); setLoading(false) })
  }, [])

  const toggle = (date: string) => setExpanded(prev => prev === date ? null : date)

  const sendReport = async (date: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (sendingReport) return
    setSendingReport(date)
    setSentReport(null)
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'daily', date }),
      })
      if (res.ok) {
        setSentReport(date)
        setTimeout(() => setSentReport(null), 3000)
      }
    } finally {
      setSendingReport(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="w-8 h-8 rounded-full border-2 border-terracotta border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title text-3xl">History</h1>
        <p className="text-espresso-muted text-sm mt-1">{days.length} days on record</p>
      </div>

      {days.length === 0 && (
        <Card>
          <p className="text-center text-espresso-muted py-8">No history yet. Start logging to see your days here.</p>
        </Card>
      )}

      <div className="space-y-2">
        {days.map((day, i) => {
          const isOpen = expanded === day.date
          const dateObj = parseISO(day.date)
          const isToday = day.date === format(new Date(), 'yyyy-MM-dd')

          return (
            <motion.div
              key={day.date}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
            >
              <Card className="overflow-hidden">
                {/* Row summary — always visible */}
                <button
                  onClick={() => toggle(day.date)}
                  className="w-full flex items-center gap-4 text-left"
                >
                  {/* Date */}
                  <div className="w-14 flex-shrink-0 text-center">
                    <p className="text-[10px] uppercase tracking-wider text-espresso-muted font-semibold">
                      {format(dateObj, 'EEE')}
                    </p>
                    <p className="text-xl font-bold text-espresso leading-none mt-0.5">
                      {format(dateObj, 'd')}
                    </p>
                    <p className="text-[10px] text-espresso-muted mt-0.5">
                      {format(dateObj, 'MMM')}
                    </p>
                    {isToday && (
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-terracotta mt-1" />
                    )}
                  </div>

                  {/* Stats row */}
                  <div className="flex-1 grid grid-cols-2 md:grid-cols-5 gap-x-4 gap-y-1">
                    {day.log ? (
                      <>
                        <Stat icon={<Moon size={11} />} label="Sleep" value={`${day.log.sleepHours}h`} dim={day.log.sleepHours < 6} />
                        <Stat icon={<Droplets size={11} />} label="Water" value={formatWater(day.log.hydrationGlasses)} dim={day.log.hydrationGlasses < 1000} />
                        <Stat icon={<Beef size={11} />} label="Protein" value={`${Math.round(day.log.proteinGrams)}g`} dim={day.log.proteinGrams < 80} />
                        <Stat
                          icon={<span className="text-[11px]">{day.log.mood >= 7 ? '😊' : day.log.mood >= 5 ? '😐' : '😔'}</span>}
                          label="Mood"
                          value={MOOD_LABELS[day.log.mood] || String(day.log.mood)}
                          colorClass={MOOD_COLOR(day.log.mood)}
                        />
                        <Stat icon={<Flame size={11} />} label="Habits" value={`${day.habitsCompleted}/${day.habitsTotal}`} dim={day.habitsCompleted < day.habitsTotal * 0.5} />
                      </>
                    ) : (
                      <>
                        {day.workouts.length > 0 && <Stat icon={<Dumbbell size={11} />} label="Workout" value={day.workouts[0].name} />}
                        {day.nutrition && <Stat icon={<Utensils size={11} />} label="Meals" value={`${(day.nutrition.meals || []).length} logged`} />}
                        {day.habitsCompleted > 0 && <Stat icon={<Flame size={11} />} label="Habits" value={`${day.habitsCompleted}/${day.habitsTotal}`} />}
                        {day.workouts.length === 0 && !day.nutrition && day.habitsCompleted === 0 && (
                          <p className="text-xs text-espresso-muted col-span-2 md:col-span-5">Partial data</p>
                        )}
                      </>
                    )}
                  </div>

                  {/* Send report */}
                  <button
                    onClick={(e) => sendReport(day.date, e)}
                    className="flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center transition-all"
                    style={{
                      background: sentReport === day.date ? 'rgba(106,154,106,0.15)' : 'rgba(200,160,72,0.06)',
                      border: `1px solid ${sentReport === day.date ? 'rgba(106,154,106,0.3)' : 'rgba(200,160,72,0.15)'}`,
                    }}
                    title="Email daily report"
                  >
                    {sendingReport === day.date
                      ? <Loader2 size={12} className="animate-spin" style={{ color: '#C8A048' }} />
                      : sentReport === day.date
                      ? <Check size={12} style={{ color: '#6A9A6A' }} />
                      : <Mail size={12} style={{ color: 'rgba(200,160,72,0.55)' }} />
                    }
                  </button>

                  {/* Expand arrow */}
                  <motion.div animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: 0.2 }} className="flex-shrink-0">
                    <ChevronDown size={16} className="text-espresso-muted" />
                  </motion.div>
                </button>

                {/* Expanded detail */}
                <AnimatePresence>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-sand mt-4 pt-4 space-y-4">
                        {/* Daily log details */}
                        {day.log && (
                          <div>
                            <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold mb-3">Daily Log</p>
                            <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
                              <DetailStat label="Sleep" value={`${day.log.sleepHours}h`} sub={`Quality ${day.log.sleepQuality}/5`} />
                              <DetailStat label="Mood" value={MOOD_LABELS[day.log.mood] || String(day.log.mood)} sub={`Energy ${day.log.energy}/5`} />
                              <DetailStat label="Water" value={formatWater(day.log.hydrationGlasses)} />
                              <DetailStat label="Protein" value={`${Math.round(day.log.proteinGrams)}g`} />
                              <DetailStat label="Calories" value={`${day.log.caloriesTotal}`} sub="kcal" />
                              <DetailStat label="Focus" value={`${day.log.focusMinutes}m`} />
                            </div>
                          </div>
                        )}

                        {/* Meals */}
                        {day.nutrition && (day.nutrition.meals || []).length > 0 && (
                          <div>
                            <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold mb-3">Meals</p>
                            <div className="space-y-1.5">
                              {(day.nutrition.meals || []).map((meal, mi) => (
                                <div key={mi} className="flex items-center justify-between bg-sand/40 rounded-xl px-3 py-2">
                                  <div>
                                    <p className="text-xs font-medium text-espresso-light capitalize">{meal.name}</p>
                                    <p className="text-[10px] text-espresso-muted capitalize">{meal.type} · {meal.time}</p>
                                  </div>
                                  <div className="flex gap-3 text-right">
                                    <span className="text-xs text-terracotta font-medium">{meal.protein}g</span>
                                    <span className="text-xs text-espresso-muted">{meal.calories} kcal</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Workouts */}
                        {day.workouts.length > 0 && (
                          <div>
                            <p className="text-[10px] uppercase tracking-widest text-espresso-muted font-semibold mb-3">Workouts</p>
                            <div className="space-y-1.5">
                              {day.workouts.map(w => (
                                <div key={w.id} className="flex items-center justify-between bg-sand/40 rounded-xl px-3 py-2">
                                  <p className="text-xs font-medium text-espresso-light">{w.name}</p>
                                  <div className="flex items-center gap-3">
                                    <span className="text-xs text-espresso-muted">{w.duration}m</span>
                                    <span className="text-xs capitalize text-olive-light">{w.mood}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Nothing to show */}
                        {!day.log && (day.nutrition?.meals || []).length === 0 && day.workouts.length === 0 && (
                          <p className="text-xs text-espresso-muted">No detailed data for this day.</p>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Card>
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}

function Stat({ icon, label, value, dim, colorClass }: { icon: React.ReactNode; label: string; value: string; dim?: boolean; colorClass?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={dim ? 'text-espresso-muted/50' : 'text-espresso-muted'}>{icon}</span>
      <div>
        <p className={`text-xs font-semibold leading-none ${colorClass || (dim ? 'text-espresso-muted' : 'text-espresso-light')}`}>{value}</p>
      </div>
    </div>
  )
}

function DetailStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-sand/30 rounded-xl p-2.5 text-center">
      <p className="text-[10px] uppercase tracking-wider text-espresso-muted font-semibold">{label}</p>
      <p className="text-sm font-bold text-espresso mt-1">{value}</p>
      {sub && <p className="text-[10px] text-espresso-muted mt-0.5">{sub}</p>}
    </div>
  )
}
