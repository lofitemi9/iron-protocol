import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { format } from 'date-fns'
import { isGoogleConnected, getAuthenticatedClient } from '@/lib/google-client'
import { google } from 'googleapis'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const today = searchParams.get('date') || format(new Date(), 'yyyy-MM-dd')

  try {
    const [user, dailyLog, habits, tasks, workouts, recentTx] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { streak: true, disciplineScore: true, level: true, detoxStartDate: true } }),
      prisma.dailyLog.findUnique({ where: { userId_date: { userId, date: today } }, select: { mood: true, energy: true, sleepHours: true, proteinGrams: true, hydrationGlasses: true } }),
      prisma.habit.findMany({ where: { userId }, select: { completedDates: true } }),
      prisma.task.findMany({ where: { userId, date: today }, select: { completed: true } }),
      prisma.workoutLog.findMany({ where: { userId }, orderBy: { date: 'desc' }, take: 1, select: { date: true } }),
      prisma.transaction.findMany({ where: { userId }, orderBy: { date: 'desc' }, take: 60, select: { type: true, amount: true, date: true } }),
    ])

    const m = format(new Date(), 'yyyy-MM')
    const inc = (recentTx as { type: string; amount: number; date: string }[]).filter(t => t.type === 'income' && t.date.startsWith(m)).reduce((s, t) => s + t.amount, 0)
    const exp = (recentTx as { type: string; amount: number; date: string }[]).filter(t => t.type === 'expense' && t.date.startsWith(m)).reduce((s, t) => s + t.amount, 0)
    const net = inc - exp
    const netStr = `${net >= 0 ? '+' : ''}$${Math.round(net)}`

    const streak = (() => {
      const d = user?.detoxStartDate
      if (!d) return null
      return Math.max(0, Math.floor((Date.now() + 30 * 60 * 1000 - new Date(d + 'T00:00:00').getTime()) / 86400000))
    })()

    let nextEvent: string | null = null
    try {
      if (await isGoogleConnected(userId)) {
        const client = await getAuthenticatedClient(userId)
        if (client) {
          const cal = await google.calendar({ version: 'v3', auth: client }).events.list({
            calendarId: 'primary',
            timeMin: new Date().toISOString(),
            timeMax: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            singleEvents: true,
            orderBy: 'startTime',
            maxResults: 1,
          })
          const ev = cal.data.items?.[0]
          if (ev) {
            const raw  = ev.start?.dateTime || ev.start?.date || ''
            const time = raw.includes('T')
              ? new Date(raw).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' })
              : raw.slice(0, 10)
            nextEvent = `${ev.summary} — ${time}`
          }
        }
      }
    } catch { /* Google unavailable */ }

    return NextResponse.json({
      mood:            dailyLog?.mood ?? null,
      energy:          dailyLog?.energy ?? null,
      sleep:           dailyLog?.sleepHours ?? null,
      protein:         dailyLog?.proteinGrams ?? null,
      hydration:       dailyLog?.hydrationGlasses ?? null,
      tasksTotal:      tasks.length,
      tasksDone:       tasks.filter(t => t.completed).length,
      habitsTotal:     habits.length,
      habitsDone:      habits.filter(h => (h.completedDates as string[]).includes(today)).length,
      streak,
      disciplineScore: user?.disciplineScore ?? 0,
      level:           user?.level ?? 1,
      financeNet:      netStr,
      nextEvent,
    })
  } catch (e) {
    console.error('[alfred/dash]', e)
    return NextResponse.json({ error: 'unavailable' }, { status: 500 })
  }
}
