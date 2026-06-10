import { NextResponse } from 'next/server'
import { google } from 'googleapis'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { getAuthenticatedClient, isGoogleConnected } from '@/lib/google-client'

type UpcomingMeeting = {
  id: string
  title: string
  startTime: string
  durationMin?: number
  source: 'calendar'
  joinUrl?: string
}

type HistoryMeeting = {
  id: string
  clientName: string
  contactId: string | null
  date: string
  summary: string
}

/**
 * GET /api/sc/meetings/list
 *
 * Returns upcoming meetings from Google Calendar plus logged meeting history
 * from CRM interactions. Each source is independently try/caught — a failing
 * source never 500s the route.
 *
 * Response shape:
 * {
 *   upcoming: { id, title, startTime, durationMin?, source, joinUrl? }[],
 *   history:  { id, clientName, contactId, date, summary }[],
 * }
 */
export async function GET() {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // ── Google Calendar upcoming meetings (next 14 days) ──────────────────────
  const upcomingAll: UpcomingMeeting[] = []

  try {
    if (await isGoogleConnected(userId)) {
      const client = await getAuthenticatedClient(userId)
      if (client) {
        const calendar = google.calendar({ version: 'v3', auth: client })
        const now = new Date()
        const end = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)

        const res = await calendar.events.list({
          calendarId: 'primary',
          timeMin: now.toISOString(),
          timeMax: end.toISOString(),
          singleEvents: true,
          orderBy: 'startTime',
          maxResults: 50,
        })

        for (const e of res.data.items ?? []) {
          const startTime = e.start?.dateTime || e.start?.date
          if (!startTime) continue

          const durationMin =
            e.start?.dateTime && e.end?.dateTime
              ? Math.round(
                  (new Date(e.end.dateTime).getTime() -
                    new Date(e.start.dateTime).getTime()) /
                    60_000,
                )
              : undefined

          upcomingAll.push({
            id: `cal_${e.id ?? ''}`,
            title: e.summary ?? '(No title)',
            startTime,
            durationMin,
            source: 'calendar' as const,
            joinUrl: e.location?.startsWith('http') ? e.location : undefined,
          })
        }
      }
    }
  } catch {
    // Calendar fetch failed — continue
  }

  upcomingAll.sort((a, b) => {
    const ta = new Date(a.startTime).getTime()
    const tb = new Date(b.startTime).getTime()
    if (Number.isNaN(ta)) return 1
    if (Number.isNaN(tb)) return -1
    return ta - tb
  })
  const upcoming = upcomingAll.slice(0, 20)

  // ── Meeting history from CRM ──────────────────────────────────────────────
  const history: HistoryMeeting[] = []

  try {
    const rows = await prisma.crmInteraction.findMany({
      where: { userId, type: 'meeting' },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: { contact: { select: { name: true } } },
    })

    for (const r of rows) {
      history.push({
        id: r.id,
        clientName: r.contact?.name ?? r.subject ?? 'Unknown',
        contactId: r.contactId ?? null,
        date: r.date,
        summary: r.content.slice(0, 200),
      })
    }
  } catch {
    // History fetch failed — return empty array
  }

  return NextResponse.json({ upcoming, history })
}
