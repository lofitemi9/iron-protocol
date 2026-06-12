import { NextResponse } from 'next/server'
import { google } from 'googleapis'
import { getAuthenticatedClient } from '@/lib/google-client'
import { getCurrentUserId } from '@/lib/auth'

async function userClient() {
  try {
    const userId = await getCurrentUserId()
    return await getAuthenticatedClient(userId)
  } catch {
    return null
  }
}

export async function GET(req: Request) {
  const client = await userClient()
  if (!client) return NextResponse.json({ error: 'Google not connected' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const days = parseInt(searchParams.get('days') || '7')

  const calendar = google.calendar({ version: 'v3', auth: client })
  const now = new Date()
  const end = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)

  const res = await calendar.events.list({
    calendarId: 'primary',
    timeMin: now.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 20,
  })

  const events = (res.data.items || []).map(e => ({
    id: e.id,
    title: e.summary,
    description: e.description,
    start: e.start?.dateTime || e.start?.date,
    end: e.end?.dateTime || e.end?.date,
    location: e.location,
    allDay: !e.start?.dateTime,
  }))

  return NextResponse.json(events)
}

export async function POST(req: Request) {
  const client = await userClient()
  if (!client) return NextResponse.json({ error: 'Google not connected' }, { status: 401 })

  const body = await req.json()
  const { title, description, date, start_time, end_time, all_day } = body

  const calendar = google.calendar({ version: 'v3', auth: client })

  let startObj: { dateTime?: string; date?: string; timeZone?: string }
  let endObj: { dateTime?: string; date?: string; timeZone?: string }

  if (all_day || (!start_time && !end_time)) {
    startObj = { date }
    endObj = { date }
  } else {
    startObj = { dateTime: `${date}T${start_time || '09:00'}:00`, timeZone: 'America/Toronto' }
    endObj = { dateTime: `${date}T${end_time || '10:00'}:00`, timeZone: 'America/Toronto' }
  }

  const event = await calendar.events.insert({
    calendarId: 'primary',
    requestBody: { summary: title, description, start: startObj, end: endObj },
  })

  return NextResponse.json({ id: event.data.id, title: event.data.summary, start: event.data.start })
}
