import Anthropic from '@anthropic-ai/sdk'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { isGoogleConnected, getAuthenticatedClient } from '@/lib/google-client'
import { google } from 'googleapis'
import { format } from 'date-fns'
import { buildProactiveChips } from '@/lib/anima/ui-commands'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

function torontoDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
}

async function getTodayCalendarEvents(today: string): Promise<string[]> {
  try {
    const connected = await isGoogleConnected()
    if (!connected) return []
    const client = await getAuthenticatedClient()
    if (!client) return []
    const res = await google.calendar({ version: 'v3', auth: client }).events.list({
      calendarId: 'primary',
      timeMin: new Date(today + 'T00:00:00').toISOString(),
      timeMax: new Date(today + 'T23:59:59').toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 8,
    })
    return (res.data.items || []).map(e => {
      const start = e.start?.dateTime
        ? format(new Date(e.start.dateTime), 'h:mm a')
        : 'All day'
      return `${start} — ${e.summary}`
    })
  } catch {
    return []
  }
}

export async function runMorningBriefing(): Promise<string> {
  const today = torontoDate()
  const yesterday = (() => {
    const d = new Date(today + 'T12:00:00')
    d.setDate(d.getDate() - 1)
    return format(d, 'yyyy-MM-dd')
  })()
  const dayOfWeek = format(new Date(today + 'T12:00:00'), 'EEEE')

  const [user, yesterdayLog, todayTasks, habits, calendarEvents] = await Promise.all([
    prisma.user.findUnique({ where: { id: ANIMA_USER_ID } }),
    prisma.dailyLog.findUnique({ where: { userId_date: { userId: ANIMA_USER_ID, date: yesterday } } }),
    prisma.task.findMany({
      where: { userId: ANIMA_USER_ID, date: today },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.habit.findMany({ where: { userId: ANIMA_USER_ID } }),
    getTodayCalendarEvents(today),
  ])

  const u = user as Record<string, unknown>
  const pendingTasks = todayTasks.filter(t => !t.completed)
  const criticalTasks = pendingTasks.filter(t => t.priority === 'critical' || t.priority === 'high')
  const pendingHabits = habits.filter(h => !(h.completedDates as string[]).includes(today))
  const sleepHours = yesterdayLog?.sleepHours ?? null
  const sleepQuality = yesterdayLog?.sleepQuality ?? null
  const streak = (u?.streak as number) ?? 0
  const score = (u?.disciplineScore as number) ?? 0

  let memorySnippet = ''
  if (process.env.ANIMA_MEMORY_ENABLED === 'true') {
    try {
      const { buildInjectedMemoryContext } = await import('@/lib/anima/memory-context')
      memorySnippet = await buildInjectedMemoryContext(ANIMA_USER_ID)
    } catch { /* proceed without memory */ }
  }
  const proactiveChips = buildProactiveChips(calendarEvents, memorySnippet)
  const proactiveLine = proactiveChips.length
    ? `\n\nMemory note: if relevant, end with one short line offering "${proactiveChips[0].label}" as the suggested first action before the event.`
    : ''

  const prompt = `You are Anima — Temi's personal intelligence system. Generate a morning briefing in Anima's voice: composed, precise, dry wit. Address Temi as "sir". Plain prose only — no markdown, no bullet points, no hyphens as lists. 3-5 sentences maximum.

${dayOfWeek}, ${today}
Sleep last night: ${sleepHours !== null ? `${sleepHours}h, quality ${sleepQuality}/5` : 'not logged'}
Tasks today: ${pendingTasks.length} pending${criticalTasks.length > 0 ? `, ${criticalTasks.length} high-priority (${criticalTasks.slice(0, 2).map(t => t.title).join(', ')})` : ''}
Calendar: ${calendarEvents.length > 0 ? calendarEvents.join('; ') : 'Nothing scheduled'}
Habits pending: ${pendingHabits.length}/${habits.length}${pendingHabits.length > 0 ? ` — ${pendingHabits.slice(0, 3).map(h => h.name).join(', ')}` : ''}
Streak: ${streak} days | Score: ${score}${proactiveLine}

Lead with what matters most today. If there's a critical task or important event, open with that. End with one specific, actionable nudge — not generic motivation.`

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 400,
    messages: [{ role: 'user', content: prompt }],
  })

  const content = response.content[0].type === 'text' ? response.content[0].text.trim() : ''

  await prisma.dailyBrief.upsert({
    where: { userId_date_type: { userId: ANIMA_USER_ID, date: today, type: 'morning' } },
    update: { content },
    create: { userId: ANIMA_USER_ID, date: today, type: 'morning', content },
  })

  return content
}

export async function runEveningClose(): Promise<string> {
  const today = torontoDate()
  const tomorrowDate = (() => {
    const d = new Date(today + 'T12:00:00')
    d.setDate(d.getDate() + 1)
    return format(d, 'yyyy-MM-dd')
  })()

  const [user, todayLog, todayTasks, habits, nutrition, workouts, urgeLogs, tomorrowTasks] = await Promise.all([
    prisma.user.findUnique({ where: { id: ANIMA_USER_ID } }),
    prisma.dailyLog.findUnique({ where: { userId_date: { userId: ANIMA_USER_ID, date: today } } }),
    prisma.task.findMany({ where: { userId: ANIMA_USER_ID, date: today } }),
    prisma.habit.findMany({ where: { userId: ANIMA_USER_ID } }),
    prisma.nutritionDay.findUnique({ where: { userId_date: { userId: ANIMA_USER_ID, date: today } } }),
    prisma.workoutLog.findMany({ where: { userId: ANIMA_USER_ID, date: today } }),
    prisma.urgeLog.findMany({ where: { userId: ANIMA_USER_ID, date: today } }),
    prisma.task.findMany({
      where: { userId: ANIMA_USER_ID, date: tomorrowDate, completed: false },
      orderBy: [{ priority: 'asc' }],
      take: 3,
    }),
  ])

  const u = user as Record<string, unknown>
  const doneTasks = todayTasks.filter(t => t.completed)
  const pendingTasks = todayTasks.filter(t => !t.completed)
  const doneHabits = habits.filter(h => (h.completedDates as string[]).includes(today))
  const missedHabits = habits.filter(h => !(h.completedDates as string[]).includes(today))
  const resisted = urgeLogs.filter(u => u.actionTaken === 'resisted').length
  const relapsed = urgeLogs.filter(u => u.actionTaken === 'relapsed').length

  const prompt = `You are Anima. Generate a concise evening close for Temi: composed, measured, honest. Address as "sir". Plain prose, no markdown. 3-5 sentences.

${today} — Day summary:
Tasks: ${doneTasks.length} done, ${pendingTasks.length} pending${pendingTasks.length > 0 ? ` (${pendingTasks.slice(0, 2).map(t => t.title).join(', ')})` : ''}
Habits: ${doneHabits.length}/${habits.length}${missedHabits.length > 0 ? ` — missed: ${missedHabits.slice(0, 3).map(h => h.name).join(', ')}` : ' — full compliance'}
Training: ${workouts.length > 0 ? workouts.map(w => `${w.name} (${w.duration}min)`).join(', ') : 'no session'}
Nutrition: ${nutrition?.calories ?? 0} kcal, ${nutrition?.protein ?? 0}g protein
Dopamine: ${urgeLogs.length} urge(s)${resisted > 0 ? `, ${resisted} resisted` : ''}${relapsed > 0 ? `, ${relapsed} relapse` : ''}
Streak: ${(u?.streak as number) ?? 0} days
Tomorrow's top task: ${tomorrowTasks.length > 0 ? tomorrowTasks[0].title : 'nothing scheduled yet'}

Summarise the day honestly. Acknowledge what was done. Flag what slipped without dwelling. End with one thing that should happen before bed or first thing tomorrow.`

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 400,
    messages: [{ role: 'user', content: prompt }],
  })

  const content = response.content[0].type === 'text' ? response.content[0].text.trim() : ''

  await prisma.dailyBrief.upsert({
    where: { userId_date_type: { userId: ANIMA_USER_ID, date: today, type: 'evening' } },
    update: { content },
    create: { userId: ANIMA_USER_ID, date: today, type: 'evening', content },
  })

  return content
}
