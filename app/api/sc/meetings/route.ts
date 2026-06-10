import { NextResponse } from 'next/server'
import { format } from 'date-fns'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

const SC_BIZ_ID = 'shoks_capital_biz'
const MAX_TASKS = 10

function isAuthError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.message === 'Unauthenticated' || err.message === 'Invalid session')
  )
}

type SavePayload = {
  contactId?: string | null
  newClientName?: string
  date?: string | null
  quickRecap?: string
  summary?: string
  keyPoints?: string[]
  createReminder?: boolean
  reminderTitle?: string
  remindAt?: string
  taskTitles?: string[]          // legacy alias for advisorTaskTitles
  clientTaskTitles?: string[]
  advisorTaskTitles?: string[]
}

/**
 * POST /api/sc/meetings — confirm & save a parsed meeting.
 * Creates a CrmInteraction (type 'meeting'), optionally a CrmReminder, and Tasks.
 * Returns: { ok: true, interactionId, reminderId?, tasksCreated }
 */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()

    let body: SavePayload
    try {
      body = (await req.json()) as SavePayload
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const quickRecap = typeof body.quickRecap === 'string' ? body.quickRecap : ''
    const summary = typeof body.summary === 'string' ? body.summary : ''
    if (!summary.trim()) {
      return NextResponse.json({ error: 'summary is required' }, { status: 400 })
    }

    let contactId =
      typeof body.contactId === 'string' && body.contactId.trim() ? body.contactId : null

    // Auto-create contact from newClientName if no valid contactId provided
    const newClientName =
      typeof body.newClientName === 'string' ? body.newClientName.trim() : ''
    if (!contactId && newClientName && newClientName.length <= 120) {
      const newContact = await prisma.crmContact.create({
        data: {
          userId,
          businessId: SC_BIZ_ID,
          name: newClientName,
          status: 'outreach',
          role: 'Advisory',
          tags: ['meeting'],
        },
      })
      contactId = newContact.id
    }

    // Ownership check (hardened-route style): contact must belong to this user.
    if (contactId) {
      const contact = await prisma.crmContact.findFirst({
        where: { id: contactId, userId },
        select: { id: true },
      })
      if (!contact) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 })
      }
    }

    const today = format(new Date(), 'yyyy-MM-dd')
    const date =
      typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : today

    const keyPoints = Array.isArray(body.keyPoints)
      ? body.keyPoints.filter((x): x is string => typeof x === 'string')
      : []

    const interaction = await prisma.crmInteraction.create({
      data: {
        userId,
        businessId: SC_BIZ_ID,
        contactId,
        type: 'meeting',
        subject: quickRecap.slice(0, 120),
        content: summary,
        keyPoints,
        date,
      },
    })

    let reminderId: string | undefined
    if (body.createReminder && typeof body.remindAt === 'string' && body.remindAt.trim()) {
      const remindAt = new Date(body.remindAt)
      if (Number.isNaN(remindAt.getTime())) {
        return NextResponse.json({ error: 'Invalid remindAt date' }, { status: 400 })
      }
      const reminderTitle =
        typeof body.reminderTitle === 'string' && body.reminderTitle.trim()
          ? body.reminderTitle
          : 'Follow up after meeting'
      const reminder = await prisma.crmReminder.create({
        data: {
          userId,
          businessId: SC_BIZ_ID,
          contactId,
          title: reminderTitle,
          category: 'post_pitch',
          remindAt,
        },
      })
      reminderId = reminder.id
      // Also create a dated Task for the reminder
      await prisma.task.create({
        data: {
          userId,
          title: reminderTitle,
          category: 'CRM',
          date: body.remindAt.slice(0, 10),
          priority: 'medium',
          type: 'daily',
          tags: [],
        },
      })
    }

    // Normalize advisor task titles (advisorTaskTitles takes precedence; taskTitles is legacy alias)
    const rawAdvisorTitles = Array.isArray(body.advisorTaskTitles)
      ? body.advisorTaskTitles
      : Array.isArray(body.taskTitles)
        ? body.taskTitles
        : []
    const advisorTaskTitles = rawAdvisorTitles
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0 && t.trim().length <= 200)
      .slice(0, MAX_TASKS)

    const rawClientTitles = Array.isArray(body.clientTaskTitles) ? body.clientTaskTitles : []
    const clientTaskTitles = rawClientTitles
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0 && t.trim().length <= 200)
      .slice(0, MAX_TASKS)

    let advisorTasksCreated = 0
    for (const title of advisorTaskTitles) {
      const task = await prisma.task.create({
        data: {
          userId,
          title,
          category: 'CRM',
          date: today,
          priority: 'medium',
          type: 'daily',
          tags: [],
        },
      })
      if (contactId) {
        await prisma.crmClientTask.create({
          data: {
            userId,
            contactId,
            title,
            assignee: 'advisor',
            source: 'meeting',
            taskId: task.id,
          },
        })
      }
      advisorTasksCreated++
    }

    let clientTasksCreated = 0
    if (contactId) {
      for (const title of clientTaskTitles) {
        await prisma.crmClientTask.create({
          data: {
            userId,
            contactId,
            title,
            assignee: 'client',
            source: 'meeting',
          },
        })
        clientTasksCreated++
      }
    }

    return NextResponse.json({
      ok: true,
      interactionId: interaction.id,
      contactId,
      ...(reminderId ? { reminderId } : {}),
      clientTasksCreated,
      advisorTasksCreated,
    })
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
    }
    console.error('[sc/meetings] POST error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

/**
 * GET /api/sc/meetings — last 10 logged meetings (CrmInteraction type 'meeting').
 * Returns: { meetings: [{ id, date, subject, contactName }] }
 */
export async function GET() {
  try {
    const userId = await getCurrentUserId()

    const rows = await prisma.crmInteraction.findMany({
      where: { userId, type: 'meeting' },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { contact: { select: { name: true } } },
    })

    const meetings = rows.map(r => ({
      id: r.id,
      date: r.date,
      subject: r.subject,
      contactName: r.contact?.name ?? null,
    }))

    return NextResponse.json({ meetings })
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
    }
    console.error('[sc/meetings] GET error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
