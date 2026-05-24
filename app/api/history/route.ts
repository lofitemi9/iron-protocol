import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const [dailyLogs, nutritionDays, workouts, habits] = await Promise.all([
    prisma.dailyLog.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      take: 90,
    }),
    prisma.nutritionDay.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      take: 90,
    }),
    prisma.workoutLog.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      take: 90,
    }),
    prisma.habit.findMany({
      where: { userId },
    }),
  ])

  // Build a map of all dates that have any data
  const dateMap = new Map<string, {
    date: string
    log?: (typeof dailyLogs)[0]
    nutrition?: (typeof nutritionDays)[0]
    workouts: (typeof workouts)
    habitsCompleted: number
    habitsTotal: number
  }>()

  const ensure = (date: string) => {
    if (!dateMap.has(date)) {
      dateMap.set(date, {
        date,
        workouts: [],
        habitsCompleted: 0,
        habitsTotal: habits.length,
      })
    }
    return dateMap.get(date)!
  }

  for (const log of dailyLogs) {
    const entry = ensure(log.date)
    entry.log = log
  }
  for (const n of nutritionDays) {
    const entry = ensure(n.date)
    entry.nutrition = n
  }
  for (const w of workouts) {
    const entry = ensure(w.date)
    entry.workouts.push(w)
  }

  // Count habits completed per date
  for (const habit of habits) {
    for (const date of habit.completedDates as string[]) {
      if (dateMap.has(date)) {
        dateMap.get(date)!.habitsCompleted++
      } else {
        const entry = ensure(date)
        entry.habitsCompleted = 1
      }
    }
  }

  const days = Array.from(dateMap.values()).sort((a, b) => b.date.localeCompare(a.date))
  return NextResponse.json({ days, habitsTotal: habits.length })
}
