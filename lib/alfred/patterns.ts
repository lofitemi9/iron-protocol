import { prisma } from '@/lib/prisma'
import { format, subDays } from 'date-fns'

export interface RollingPatterns {
  sleep7d: number | null
  sleep30d: number | null
  protein7d: number | null
  protein30d: number | null
  calories7d: number | null
  calories30d: number | null
  mood7d: number | null
  mood30d: number | null
  energy7d: number | null
  energy30d: number | null
  workoutsPerWeek7d: number
  workoutsPerWeek30d: number
  longestWorkoutGap: number | null
  habitConsistency: Array<{ name: string; pct30d: number }>
  recurringThemes: string
}

function avg(nums: number[]): number | null {
  const valid = nums.filter(n => n > 0)
  if (valid.length === 0) return null
  return parseFloat((valid.reduce((s, n) => s + n, 0) / valid.length).toFixed(1))
}

export async function computeRollingPatterns(today: string, userId: string): Promise<RollingPatterns> {
  const d7 = format(subDays(new Date(today + 'T12:00:00'), 7), 'yyyy-MM-dd')
  const d30 = format(subDays(new Date(today + 'T12:00:00'), 30), 'yyyy-MM-dd')

  const [logs, workouts, habits, recentDumps] = await Promise.all([
    prisma.dailyLog.findMany({
      where: { userId, date: { gte: d30 } },
      orderBy: { date: 'desc' },
    }),
    prisma.workoutLog.findMany({
      where: { userId, date: { gte: d30 } },
      orderBy: { date: 'desc' },
    }),
    prisma.habit.findMany({ where: { userId } }),
    prisma.brainDump.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { summary: true, tags: true, createdAt: true },
    }),
  ])

  const logs7 = logs.filter(l => l.date >= d7)

  const sleep7d = avg(logs7.map(l => l.sleepHours))
  const sleep30d = avg(logs.map(l => l.sleepHours))
  const protein7d = avg(logs7.map(l => l.proteinGrams))
  const protein30d = avg(logs.map(l => l.proteinGrams))
  const calories7d = avg(logs7.map(l => l.caloriesTotal))
  const calories30d = avg(logs.map(l => l.caloriesTotal))
  const mood7d = avg(logs7.filter(l => l.mood > 0).map(l => l.mood))
  const mood30d = avg(logs.filter(l => l.mood > 0).map(l => l.mood))
  const energy7d = avg(logs7.filter(l => l.energy > 0).map(l => l.energy))
  const energy30d = avg(logs.filter(l => l.energy > 0).map(l => l.energy))

  const workouts7 = workouts.filter(w => w.date >= d7)
  const workoutsPerWeek7d = parseFloat(workouts7.length.toFixed(1))
  const workoutsPerWeek30d = parseFloat((workouts.length / 4.3).toFixed(1))

  let longestWorkoutGap: number | null = null
  if (workouts.length >= 2) {
    const dates = workouts.map(w => w.date).sort().reverse()
    let maxGap = 0
    for (let i = 0; i < dates.length - 1; i++) {
      const gap = Math.floor(
        (new Date(dates[i] + 'T12:00:00').getTime() - new Date(dates[i + 1] + 'T12:00:00').getTime()) / 86400000
      )
      if (gap > maxGap) maxGap = gap
    }
    longestWorkoutGap = maxGap
  }

  const habitConsistency = habits.map(h => {
    const completed = (h.completedDates as string[]).filter(d => d >= d30 && d <= today)
    return { name: h.name, pct30d: Math.round((completed.length / 30) * 100) }
  }).sort((a, b) => a.pct30d - b.pct30d)

  const recurringThemes = recentDumps.length > 0
    ? recentDumps.slice(0, 5)
        .map(d => d.summary || '')
        .filter(Boolean)
        .join(' | ')
    : ''

  return {
    sleep7d, sleep30d,
    protein7d, protein30d,
    calories7d, calories30d,
    mood7d, mood30d,
    energy7d, energy30d,
    workoutsPerWeek7d, workoutsPerWeek30d, longestWorkoutGap,
    habitConsistency,
    recurringThemes,
  }
}

export function formatPatternBlock(p: RollingPatterns): string {
  const lines: string[] = ['[Rolling Patterns — 7d / 30d]']

  if (p.sleep7d !== null || p.sleep30d !== null) {
    lines.push(`Sleep avg: ${p.sleep7d ?? '—'}h (7d) / ${p.sleep30d ?? '—'}h (30d)`)
  }
  if (p.protein7d !== null || p.protein30d !== null) {
    lines.push(`Protein avg: ${p.protein7d ?? '—'}g (7d) / ${p.protein30d ?? '—'}g (30d)`)
  }
  if (p.mood7d !== null || p.mood30d !== null) {
    lines.push(`Mood avg: ${p.mood7d ?? '—'}/10 (7d) / ${p.mood30d ?? '—'}/10 (30d)`)
  }
  if (p.energy7d !== null || p.energy30d !== null) {
    lines.push(`Energy avg: ${p.energy7d ?? '—'}/5 (7d) / ${p.energy30d ?? '—'}/5 (30d)`)
  }

  lines.push(
    `Training: ${p.workoutsPerWeek7d} sessions this week / ${p.workoutsPerWeek30d}/wk avg (30d)${p.longestWorkoutGap !== null ? ` | longest gap: ${p.longestWorkoutGap}d` : ''}`
  )

  if (p.habitConsistency.length > 0) {
    const worst = p.habitConsistency.filter(h => h.pct30d < 60)
    const strong = p.habitConsistency.filter(h => h.pct30d >= 85)
    if (worst.length > 0) {
      lines.push(`Habit gaps (30d): ${worst.slice(0, 3).map(h => `${h.name} ${h.pct30d}%`).join(', ')}`)
    }
    if (strong.length > 0) {
      lines.push(`Habit strong (30d): ${strong.slice(0, 3).map(h => `${h.name} ${h.pct30d}%`).join(', ')}`)
    }
  }

  if (p.recurringThemes) {
    lines.push(`Recent thought themes: ${p.recurringThemes}`)
  }

  return lines.join('\n')
}

export function detectThemeEcho(
  userMsg: string,
  dumps: Array<{ summary: string; tags: unknown; createdAt: Date | string }>
): string {
  if (!userMsg || !dumps.length) return ''

  const stopWords = new Set(['about', 'after', 'again', 'before', 'being', 'could', 'doing', 'every', 'other', 'their', 'there', 'these', 'thing', 'think', 'those', 'today', 'under', 'where', 'which', 'while', 'would'])
  const msgWords = new Set(
    userMsg.toLowerCase().split(/\W+/).filter(w => w.length > 4 && !stopWords.has(w))
  )
  if (msgWords.size === 0) return ''

  let best: { score: number; summary: string; date: string } | null = null

  for (const dump of dumps) {
    if (!dump.summary) continue
    const tags = Array.isArray(dump.tags) ? (dump.tags as string[]).join(' ') : ''
    const dumpText = (dump.summary + ' ' + tags).toLowerCase()
    const dumpWords = dumpText.split(/\W+/).filter(w => w.length > 4 && !stopWords.has(w))
    let overlap = 0
    for (const w of dumpWords) {
      if (msgWords.has(w)) overlap++
    }
    if (overlap >= 2 && (!best || overlap > best.score)) {
      const d = dump.createdAt instanceof Date ? dump.createdAt : new Date(dump.createdAt)
      best = {
        score: overlap,
        summary: dump.summary,
        date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      }
    }
  }

  return best ? `Pennyworth callback: this echoes a ${best.date} brain dump — "${best.summary}"` : ''
}
