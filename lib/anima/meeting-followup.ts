/**
 * After external calendar meetings end, nudge Temi to log CRM notes.
 */

import { prisma } from '@/lib/prisma'
import { format } from 'date-fns'
import { sendEventToUser, hasClientsFor } from '@/lib/alfred/sse-registry'
import { sendWebPush } from '@/lib/anima/push'

async function alreadyFiredToday(userId: string, type: string): Promise<boolean> {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const existing = await prisma.proactiveEvent.findFirst({
    where: { userId, type, createdAt: { gte: todayStart } },
  })
  return !!existing
}

async function fireFollowup(userId: string, type: string, text: string, payload: Record<string, unknown>) {
  const event = await prisma.proactiveEvent.create({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: { userId, type, text, payload: payload as any },
  })
  sendEventToUser(userId, { id: event.id, type, text, ...payload })
  if (!hasClientsFor(userId)) await sendWebPush(userId, { body: text, url: '/founder' })
  console.log(`[meeting-followup] ${type}: ${text.slice(0, 80)}`)
}

/** Meetings that ended 5–50 minutes ago → one CRM log nudge per event. */
export async function runMeetingCrmFollowups(userId: string): Promise<void> {
  try {
    const { isGoogleConnected, getAuthenticatedClient } = await import('@/lib/google-client')
    const { google } = await import('googleapis')
    if (!(await isGoogleConnected(userId))) return
    const client = await getAuthenticatedClient(userId)
    if (!client) return

    const now = new Date()
    const windowStart = new Date(now.getTime() - 50 * 60 * 1000)
    const windowEnd = new Date(now.getTime() - 5 * 60 * 1000)
    const today = format(now, 'yyyy-MM-dd')

    const res = await google.calendar({ version: 'v3', auth: client }).events.list({
      calendarId: 'primary',
      timeMin: windowStart.toISOString(),
      timeMax: windowEnd.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 8,
    })

    for (const event of res.data.items ?? []) {
      const eventId = event.id
      if (!eventId || !event.summary) continue
      const endRaw = event.end?.dateTime ?? event.end?.date
      if (!endRaw) continue
      const endMs = new Date(endRaw).getTime()
      if (endMs < windowStart.getTime() || endMs > windowEnd.getTime()) continue

      const key = `meeting_crm_${eventId}_${today}`
      if (await alreadyFiredToday(userId, key)) continue

      const title = event.summary
      const attendee =
        title.match(/\b(?:with|w\/)\s+(.+)$/i)?.[1]?.trim() ||
        title.replace(/^meeting\s*/i, '').trim() ||
        title

      const recentNote = await prisma.crmInteraction.findFirst({
        where: {
          userId,
          type: 'meeting',
          date: today,
          OR: [
            { subject: { contains: title.slice(0, 40), mode: 'insensitive' } },
            { content: { contains: attendee.slice(0, 30), mode: 'insensitive' } },
          ],
        },
      })
      if (recentNote) continue

      await fireFollowup(
        userId,
        key,
        `"${title}" just ended — say "log that meeting with ${attendee}" and I will add it to CRM, sir.`,
        { eventId, summary: title, suggestedAction: 'log_crm_meeting' },
      )
    }
  } catch (e) {
    console.error('[meeting-followup] error:', e)
  }
}
