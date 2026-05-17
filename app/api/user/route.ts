import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { subDays, format } from 'date-fns'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

async function recalcScore(userId: string): Promise<{ score: number; level: number; streak: number; longestStreak: number }> {
  const today = format(new Date(), 'yyyy-MM-dd')
  const days30 = Array.from({ length: 30 }, (_, i) => format(subDays(new Date(), i), 'yyyy-MM-dd'))

  const [habits, tasks, workouts, dailyLogs] = await Promise.all([
    prisma.habit.findMany({ where: { userId } }),
    prisma.task.findMany({ where: { userId, date: { in: days30 } } }),
    prisma.workoutLog.findMany({ where: { userId, date: { in: days30 } } }),
    prisma.dailyLog.findMany({ where: { userId, date: { in: days30 } } }),
  ])

  // ── Habits: 350 pts ──────────────────────────────────────────
  let habitScore = 0
  if (habits.length > 0) {
    const completions = habits.map(h => {
      const done = days30.filter(d => (h.completedDates as string[]).includes(d)).length
      return done / 30
    })
    const avgCompletion = completions.reduce((a, b) => a + b, 0) / habits.length
    habitScore = Math.round(avgCompletion * 350)
  }

  // ── Tasks: 200 pts ───────────────────────────────────────────
  let taskScore = 0
  if (tasks.length > 0) {
    const ratio = tasks.filter(t => t.completed).length / tasks.length
    taskScore = Math.round(ratio * 200)
  }

  // ── Workouts: 150 pts (10 pts each, max 15) ──────────────────
  const workoutScore = Math.min(150, workouts.length * 10)

  // ── Sleep: 100 pts (≥7h = good day) ─────────────────────────
  const goodSleepDays = dailyLogs.filter(l => l.sleepHours >= 7).length
  const sleepScore = Math.round((goodSleepDays / 30) * 100)

  // ── Nutrition: 100 pts (protein ≥120g) ──────────────────────
  const goodProteinDays = dailyLogs.filter(l => l.proteinGrams >= 120).length
  const nutritionScore = Math.round((goodProteinDays / 30) * 100)

  // ── Streak: calculate consecutive days with any activity ─────
  let streak = 0
  for (let i = 0; i < 365; i++) {
    const d = format(subDays(new Date(), i), 'yyyy-MM-dd')
    const hasHabit = habits.some(h => (h.completedDates as string[]).includes(d))
    const hasTask = tasks.some(t => t.date === d && t.completed)
    const hasWorkout = workouts.some(w => w.date === d)
    if (hasHabit || hasTask || hasWorkout) {
      streak++
    } else if (i > 0) {
      break
    }
  }

  // Fetch existing longest streak to preserve it
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { longestStreak: true } })
  const longestStreak = Math.max(streak, user?.longestStreak || 0)

  // ── Streak bonus: up to 100 pts ─────────────────────────────
  const streakBonus = Math.min(100, streak * 3)

  const total = Math.min(1000, habitScore + taskScore + workoutScore + sleepScore + nutritionScore + streakBonus)
  const level = total < 200 ? 1 : total < 400 ? 2 : total < 600 ? 3 : total < 800 ? 4 : 5

  return { score: total, level, streak, longestStreak }
}

export async function GET() {
  try {
    const userId = await uid()
    let user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) {
      user = await prisma.user.create({
        data: { id: userId, name: 'Temi', level: 1, disciplineScore: 0, streak: 0, longestStreak: 0 },
      })
      await seedDefaultData(userId)
    }

    const { score, level, streak, longestStreak } = await recalcScore(userId)
    user = await prisma.user.update({
      where: { id: userId },
      data: { disciplineScore: score, level, streak, longestStreak },
    })

    return NextResponse.json(user)
  } catch (e) {
    console.error(e)
    return NextResponse.json({ error: 'Database error' }, { status: 500 })
  }
}

export async function PATCH(req: Request) {
  try {
    const userId = await uid()
    const body = await req.json()
    const user = await prisma.user.update({ where: { id: userId }, data: body })
    return NextResponse.json(user)
  } catch (e) {
    console.error(e)
    return NextResponse.json({ error: 'Update failed' }, { status: 500 })
  }
}

async function seedDefaultData(userId: string) {
  const today = new Date().toISOString().split('T')[0]
  await prisma.habit.createMany({
    data: [
      { userId, name: 'Morning Workout', icon: '💪', category: 'fitness', completedDates: [], streak: 0, targetDaysPerWeek: 5, order: 0 },
      { userId, name: 'Drink 2L Water', icon: '💧', category: 'health', completedDates: [], streak: 0, targetDaysPerWeek: 7, order: 1 },
      { userId, name: 'Read 20 Minutes', icon: '📖', category: 'learning', completedDates: [], streak: 0, targetDaysPerWeek: 7, order: 2 },
      { userId, name: 'No Junk Food', icon: '🥗', category: 'health', completedDates: [], streak: 0, targetDaysPerWeek: 7, order: 3 },
      { userId, name: 'Journal Entry', icon: '✍️', category: 'mental', completedDates: [], streak: 0, targetDaysPerWeek: 7, order: 4 },
      { userId, name: 'No Impulse Spending', icon: '💶', category: 'finance', completedDates: [], streak: 0, targetDaysPerWeek: 7, order: 5 },
      { userId, name: 'Cold Shower', icon: '🚿', category: 'discipline', completedDates: [], streak: 0, targetDaysPerWeek: 7, order: 6 },
    ]
  })
  await prisma.routineItem.createMany({
    data: [
      { userId, title: 'Wake up & make bed', duration: 5, type: 'morning', icon: '🛏️', order: 0 },
      { userId, title: 'Cold shower', duration: 10, type: 'morning', icon: '🚿', order: 1 },
      { userId, title: 'Drink 500ml water', duration: 2, type: 'morning', icon: '💧', order: 2 },
      { userId, title: 'High-protein breakfast', duration: 15, type: 'morning', icon: '🍳', order: 3 },
      { userId, title: 'Review day intentions', duration: 5, type: 'morning', icon: '📋', order: 4 },
      { userId, title: 'Prepare tomorrow\'s meals', duration: 15, type: 'evening', icon: '🍱', order: 0 },
      { userId, title: 'Journal reflection', duration: 10, type: 'evening', icon: '✍️', order: 1 },
      { userId, title: 'No screens after 10pm', duration: 0, type: 'evening', icon: '📵', order: 2 },
      { userId, title: 'Sleep by 11pm', duration: 0, type: 'evening', icon: '😴', order: 3 },
    ]
  })
  await prisma.savingsGoal.createMany({
    data: [
      { userId, name: 'Emergency Fund', targetAmount: 1000, currentAmount: 0, deadline: new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0], icon: '🛡️' },
      { userId, name: 'New Gym Kit', targetAmount: 150, currentAmount: 0, deadline: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0], icon: '👟' },
    ]
  })
  await prisma.task.createMany({
    data: [
      { userId, title: 'Complete morning routine', category: 'discipline', priority: 'high', completed: false, date: today, type: 'daily', recurring: true },
      { userId, title: 'Train at the gym', category: 'fitness', priority: 'high', completed: false, date: today, type: 'daily', recurring: false },
      { userId, title: 'Cook a high-protein meal', category: 'health', priority: 'medium', completed: false, date: today, type: 'daily', recurring: false },
      { userId, title: 'Review this week\'s spending', category: 'finance', priority: 'medium', completed: false, date: today, type: 'weekly', recurring: true },
    ]
  })
}
