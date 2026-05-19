import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { isGoogleConnected, getAuthenticatedClient } from '@/lib/google-client'
import { google } from 'googleapis'
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns'
import { getCurrentUserId } from '@/lib/auth'
import { today as localToday } from '@/lib/utils'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

async function createCalendarEvent(userId: string, title: string, date: string, startTime?: string, endTime?: string, description?: string) {
  const connected = await isGoogleConnected(userId)
  if (!connected) return null
  const client = await getAuthenticatedClient(userId)
  if (!client) return null
  const cal = google.calendar({ version: 'v3', auth: client })
  const allDay = !startTime
  const event = allDay
    ? { summary: title, description, start: { date }, end: { date } }
    : {
        summary: title, description,
        start: { dateTime: `${date}T${startTime}:00`, timeZone: 'America/Toronto' },
        end: { dateTime: `${date}T${endTime || startTime}:00`, timeZone: 'America/Toronto' },
      }
  const res = await cal.events.insert({ calendarId: 'primary', requestBody: event })
  return res.data.id ?? null
}

async function deleteCalendarEvent(userId: string, eventId: string) {
  try {
    const client = await getAuthenticatedClient(userId)
    if (!client) return
    await google.calendar({ version: 'v3', auth: client }).events.delete({ calendarId: 'primary', eventId })
  } catch { /* ignore if already deleted */ }
}

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)

  // Cross-system: all tasks linked to a specific venture (any type)
  const businessId = searchParams.get('businessId')
  if (businessId) {
    const tasks = await prisma.task.findMany({
      where: { userId, businessId },
      orderBy: [{ completed: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
    })
    return NextResponse.json(tasks)
  }

  const type = searchParams.get('type') || 'daily'
  const fetchAll = searchParams.get('all') === 'true'
  const now = new Date()
  const today = localToday()

  // all=true: return every task for client-side filtering (used by revamped Tasks page)
  if (fetchAll) {
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') ?? '500') || 500, 1), 2000)
    const tasks = await prisma.task.findMany({
      where: { userId },
      orderBy: [{ completed: 'asc' }, { date: 'asc' }, { createdAt: 'desc' }],
      take: limit,
    })
    return NextResponse.json(tasks)
  }

  let where: Record<string, unknown> = { userId, type }

  if (type === 'daily') {
    where = {
      userId, type: 'daily',
      OR: [
        { date: today },
        { date: { lt: today }, completed: false },
      ],
    }
  } else if (type === 'weekly') {
    const weekStart = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd')
    const weekEnd = format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd')
    where = {
      userId, type: 'weekly',
      OR: [
        { completed: false },
        { date: { gte: weekStart, lte: weekEnd }, completed: true },
      ],
    }
  } else if (type === 'monthly') {
    const monthStart = format(startOfMonth(now), 'yyyy-MM-dd')
    const monthEnd = format(endOfMonth(now), 'yyyy-MM-dd')
    where = {
      userId, type: 'monthly',
      OR: [
        { completed: false },
        { date: { gte: monthStart, lte: monthEnd }, completed: true },
      ],
    }
  } else if (type === 'mission') {
    where = { userId, type: 'mission' }
  }

  const tasks = await prisma.task.findMany({
    where,
    orderBy: [{ completed: 'asc' }, { priority: 'desc' }, { date: 'asc' }, { createdAt: 'desc' }],
  })
  return NextResponse.json(tasks)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { addToCalendar, calendarDate, calendarStartTime, calendarEndTime, ...taskData } = body

  let calendarEventId: string | null = null

  if (addToCalendar && calendarDate) {
    try {
      calendarEventId = await createCalendarEvent(
        userId,
        taskData.title,
        calendarDate,
        calendarStartTime || undefined,
        calendarEndTime || undefined,
        taskData.description || undefined,
      )
    } catch { /* Google unavailable */ }
  }

  const task = await prisma.task.create({
    data: { ...taskData, businessId: taskData.businessId || null, userId, calendarEventId },
  })
  return NextResponse.json(task)
}

export async function PATCH(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { id, ...data } = body
  if (data.completed && !data.completedAt) data.completedAt = new Date().toISOString()
  if (data.businessId === '') data.businessId = null
  const existing = await prisma.task.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const task = await prisma.task.update({ where: { id }, data })
  return NextResponse.json(task)
}

export async function DELETE(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  const task = await prisma.task.findFirst({ where: { id, userId } })
  if (!task) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (task.calendarEventId) {
    await deleteCalendarEvent(userId, task.calendarEventId)
  }
  await prisma.task.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
