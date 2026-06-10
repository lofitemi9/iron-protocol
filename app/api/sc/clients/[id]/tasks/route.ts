import { NextResponse } from 'next/server'
import { format } from 'date-fns'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

type Params = { params: Promise<{ id: string }> }

function isAuthError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.message === 'Unauthenticated' || err.message === 'Invalid session')
  )
}

/** GET /api/sc/clients/[id]/tasks — list all CrmClientTasks for a contact */
export async function GET(_req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id: contactId } = await params

    const contact = await prisma.crmContact.findFirst({
      where: { id: contactId, userId },
      select: { id: true },
    })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const tasks = await prisma.crmClientTask.findMany({
      where: { contactId, userId },
      orderBy: [{ completed: 'asc' }, { createdAt: 'desc' }],
    })

    return NextResponse.json({ tasks })
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
    }
    console.error('[sc/clients/tasks] GET error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

/** POST /api/sc/clients/[id]/tasks — create a CrmClientTask (and a linked Task for advisor) */
export async function POST(req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id: contactId } = await params

    const contact = await prisma.crmContact.findFirst({
      where: { id: contactId, userId },
      select: { id: true },
    })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    let body: { title?: unknown; assignee?: unknown; dueDate?: unknown }
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    if (typeof body.title !== 'string' || !body.title.trim()) {
      return NextResponse.json({ error: 'title is required' }, { status: 400 })
    }
    const title = body.title.trim()
    if (title.length > 200) {
      return NextResponse.json({ error: 'title must be ≤200 characters' }, { status: 400 })
    }

    const VALID_ASSIGNEES = ['client', 'advisor'] as const
    const assignee = (body.assignee ?? 'advisor') as string
    if (!(VALID_ASSIGNEES as readonly string[]).includes(assignee)) {
      return NextResponse.json({ error: "assignee must be 'client' or 'advisor'" }, { status: 400 })
    }

    const today = format(new Date(), 'yyyy-MM-dd')
    const dueDate =
      typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)
        ? body.dueDate
        : null

    let taskId: string | null = null
    if (assignee === 'advisor') {
      const linkedTask = await prisma.task.create({
        data: {
          userId,
          title,
          category: 'CRM',
          date: dueDate ?? today,
          priority: 'medium',
          type: 'daily',
          tags: [],
        },
      })
      taskId = linkedTask.id
    }

    const task = await prisma.crmClientTask.create({
      data: {
        userId,
        contactId,
        title,
        assignee,
        source: 'manual',
        ...(dueDate ? { dueDate } : {}),
        ...(taskId ? { taskId } : {}),
      },
    })

    return NextResponse.json({ task })
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
    }
    console.error('[sc/clients/tasks] POST error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

/** PATCH /api/sc/clients/[id]/tasks — update completed status, syncs linked Task */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id: contactId } = await params

    const contact = await prisma.crmContact.findFirst({
      where: { id: contactId, userId },
      select: { id: true },
    })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    let body: { id?: unknown; completed?: unknown }
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    if (typeof body.id !== 'string' || !body.id.trim()) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 })
    }
    if (typeof body.completed !== 'boolean') {
      return NextResponse.json({ error: 'completed (boolean) is required' }, { status: 400 })
    }

    const clientTask = await prisma.crmClientTask.findFirst({
      where: { id: body.id, userId, contactId },
    })
    if (!clientTask) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const task = await prisma.crmClientTask.update({
      where: { id: body.id },
      data: { completed: body.completed },
    })

    // Sync linked advisor Task if present
    if (clientTask.taskId) {
      await prisma.task.updateMany({
        where: { id: clientTask.taskId, userId },
        data: { completed: body.completed },
      })
    }

    return NextResponse.json({ task })
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
    }
    console.error('[sc/clients/tasks] PATCH error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

/** DELETE /api/sc/clients/[id]/tasks — remove a CrmClientTask (never touches linked Task) */
export async function DELETE(req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id: contactId } = await params

    const contact = await prisma.crmContact.findFirst({
      where: { id: contactId, userId },
      select: { id: true },
    })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    let body: { id?: unknown }
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    if (typeof body.id !== 'string' || !body.id.trim()) {
      return NextResponse.json({ error: 'id is required' }, { status: 400 })
    }

    const result = await prisma.crmClientTask.deleteMany({
      where: { id: body.id, userId, contactId },
    })

    return NextResponse.json({ ok: true, deleted: result.count })
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
    }
    console.error('[sc/clients/tasks] DELETE error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
