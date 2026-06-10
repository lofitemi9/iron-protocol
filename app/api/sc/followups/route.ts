import { NextResponse } from 'next/server'
import { format } from 'date-fns'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { createScFollowUp, SC_BIZ_ID } from '@/lib/sc/actions'
import { PIPELINE_EXCLUDED } from '@/lib/sc/client-status'

const THRESHOLD_DAYS = 3

/** GET /api/sc/followups — stale contacts (rows) + upcoming unfired reminders (upcoming) */
export async function GET() {
  try {
    const userId = await getCurrentUserId()
    const cutoff = new Date(Date.now() - THRESHOLD_DAYS * 86_400_000)

    const contacts = await prisma.crmContact.findMany({
      where: {
        userId,
        businessId: SC_BIZ_ID,
        status: { notIn: [...PIPELINE_EXCLUDED] },
        updatedAt: { lt: cutoff },
      },
      include: {
        interactions: { orderBy: { date: 'desc' }, take: 1 },
        reminders:    { where: { fired: false }, orderBy: { remindAt: 'asc' }, take: 1 },
      },
      orderBy: { updatedAt: 'asc' },
    })

    const rows = contacts.map(c => {
      const daysSince = Math.floor((Date.now() - new Date(c.updatedAt).getTime()) / 86_400_000)
      const urgency = daysSince >= 7 ? 'red' : daysSince >= 4 ? 'amber' : 'green'
      const lastInteraction = c.interactions[0] ?? null
      const nextReminder = c.reminders[0] ?? null
      return {
        id:          c.id,
        name:        c.name,
        email:       c.email,
        phone:       c.phone,
        type:        c.role,
        status:      c.status,
        daysSince,
        urgency,
        lastSummary: lastInteraction?.content ?? null,
        lastDate:    lastInteraction?.date ?? null,
        lastType:    lastInteraction?.type ?? null,
        nextReminder: nextReminder
          ? {
              id:       nextReminder.id,
              remindAt: nextReminder.remindAt,
              title:    nextReminder.title,
              category: nextReminder.category,
            }
          : null,
      }
    })

    // Upcoming: unfired reminders that still have a linked client. Reminders
    // whose contact was deleted have contactId set to null (onDelete: SetNull) —
    // they're orphans with no one to follow up with, so we exclude them.
    const rawUpcoming = await prisma.crmReminder.findMany({
      where: { userId, businessId: SC_BIZ_ID, fired: false, contactId: { not: null } },
      include: { contact: { select: { id: true, name: true } } },
      orderBy: { remindAt: 'asc' },
      take: 100,
    })

    const now = new Date()
    const upcoming = rawUpcoming.map(r => ({
      id:          r.id,
      contactId:   r.contactId ?? null,
      contactName: r.contact?.name ?? null,
      remindAt:    r.remindAt.toISOString(),
      title:       r.title,
      note:        r.note ?? null,
      category:    r.category,
      overdue:     r.remindAt < now,
    }))

    return NextResponse.json({ rows, upcoming })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** POST /api/sc/followups — set a reminder for a contact */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { contactId, remindAt, title, category } = await req.json() as {
      contactId: string
      remindAt: string
      title?: string
      category?: string
    }

    const VALID_CATEGORIES = ['normal', 'post_pitch'] as const
    const resolvedCategory = category ?? 'normal'
    if (!(VALID_CATEGORIES as readonly string[]).includes(resolvedCategory)) {
      return NextResponse.json({ error: "category must be 'normal' or 'post_pitch'" }, { status: 400 })
    }

    const result = await createScFollowUp(userId, {
      contactId,
      remindAt: new Date(remindAt),
      title,
      category: resolvedCategory as 'normal' | 'post_pitch',
    })
    if ('error' in result) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    return NextResponse.json({ reminder: result.reminder, taskCreated: true })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** PATCH /api/sc/followups — mark a reminder fired/unfired; best-effort complete companion Today task */
export async function PATCH(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { id, fired } = await req.json() as { id: string; fired: boolean }

    const reminder = await prisma.crmReminder.findFirst({ where: { id, userId } })
    if (!reminder) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    await prisma.crmReminder.update({ where: { id }, data: { fired } })

    // Best-effort: complete the companion Today task when marking fired=true
    if (fired) {
      try {
        await prisma.task.updateMany({
          where: {
            userId,
            category: 'CRM',
            completed: false,
            title: reminder.title,
            date: format(reminder.remindAt, 'yyyy-MM-dd'),
          },
          data: { completed: true, completedAt: new Date() },
        })
      } catch {
        // best-effort — do not fail the whole request
      }
    }

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** DELETE /api/sc/followups — delete a reminder by id */
export async function DELETE(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await req.json() as { id: string }

    const result = await prisma.crmReminder.deleteMany({ where: { id, userId } })

    return NextResponse.json({ ok: true, deleted: result.count })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
