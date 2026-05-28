import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { getAuthenticatedClient } from '@/lib/google-client'
import { google } from 'googleapis'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const url = new URL(req.url)
  const contactId = url.searchParams.get('contactId')
  const dealId = url.searchParams.get('dealId')
  const firedParam = url.searchParams.get('fired')

  const reminders = await prisma.crmReminder.findMany({
    where: {
      businessId: id,
      userId,
      ...(contactId ? { contactId } : {}),
      ...(dealId ? { dealId } : {}),
      ...(firedParam !== null ? { fired: firedParam === 'true' } : {}),
    },
    orderBy: { remindAt: 'asc' },
    take: 100,
  })
  return NextResponse.json(reminders)
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()

  const reminder = await prisma.crmReminder.create({
    data: {
      userId,
      businessId: id,
      contactId: (body.contactId as string) || null,
      dealId: (body.dealId as string) || null,
      title: body.title as string,
      note: (body.note as string) || null,
      remindAt: new Date(body.remindAt as string),
    },
  })

  // Mirror to Google Calendar if connected
  try {
    const auth = await getAuthenticatedClient()
    if (auth) {
      const cal = google.calendar({ version: 'v3', auth })
      const start = new Date(reminder.remindAt)
      const end = new Date(start.getTime() + 15 * 60 * 1000)
      await cal.events.insert({
        calendarId: 'primary',
        requestBody: {
          summary: `⏰ ${reminder.title}`,
          description: reminder.note || undefined,
          start: { dateTime: start.toISOString(), timeZone: 'America/Toronto' },
          end:   { dateTime: end.toISOString(),   timeZone: 'America/Toronto' },
          reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] },
        },
      })
    }
  } catch { /* Google unavailable — reminder still saved to DB */ }

  return NextResponse.json(reminder)
}
