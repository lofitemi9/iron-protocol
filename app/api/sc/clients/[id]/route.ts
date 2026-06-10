import { NextResponse } from 'next/server'
import { format } from 'date-fns'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { CLIENT_STATUSES } from '@/lib/sc/client-status'

type Params = { params: Promise<{ id: string }> }

/** GET /api/sc/clients/[id] — full contact detail with interaction timeline */
export async function GET(_req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await params

    const contact = await prisma.crmContact.findFirst({
      where: { id, userId },
      include: {
        interactions: { orderBy: { date: 'desc' } },
      },
    })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ contact })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** PATCH /api/sc/clients/[id] — update contact fields */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await params
    const body = await req.json() as Record<string, unknown>

    const contact = await prisma.crmContact.findFirst({ where: { id, userId } })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    if (body.status !== undefined) {
      const s = String(body.status)
      if (!(CLIENT_STATUSES as readonly string[]).includes(s)) {
        return NextResponse.json(
          { error: `status must be one of: ${CLIENT_STATUSES.join(', ')}` },
          { status: 400 },
        )
      }
    }

    const patch: Record<string, unknown> = {}
    if (body.name) patch.name = String(body.name)
    if (body.email !== undefined) patch.email = body.email ? String(body.email) : null
    if (body.phone !== undefined) patch.phone = body.phone ? String(body.phone) : null
    if (body.company !== undefined) patch.company = body.company ? String(body.company) : null
    if (body.status !== undefined) patch.status = String(body.status)
    if (body.role) patch.role = String(body.role)
    if (body.notes !== undefined) patch.notes = body.notes ? String(body.notes) : null

    const updated = await prisma.crmContact.update({ where: { id, userId }, data: patch })
    return NextResponse.json({ contact: updated })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** POST /api/sc/clients/[id]/notes — add interaction note */
export async function POST(req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await params

    const contact = await prisma.crmContact.findFirst({ where: { id, userId } })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const body = await req.json() as { content: string; type?: string }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date())

    const interaction = await prisma.crmInteraction.create({
      data: {
        userId,
        businessId: contact.businessId,
        contactId: id,
        type: body.type ?? 'note',
        content: body.content.trim(),
        keyPoints: [],
        date: today,
      },
    })

    // Bump updatedAt on contact
    await prisma.crmContact.update({ where: { id }, data: { updatedAt: new Date() } })

    return NextResponse.json({ interaction })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** DELETE /api/sc/clients/[id] — remove a contact (interactions/reminders detach via SetNull) */
export async function DELETE(_req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await params

    const contact = await prisma.crmContact.findFirst({ where: { id, userId } })
    if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    // Client-scoped tasks and intakes have no FK cascade — clean them up with
    // the contact (orphaned intakes also inflate the dashboard intake count)
    await prisma.crmClientTask.deleteMany({ where: { userId, contactId: id } })
    await prisma.scIntake.deleteMany({ where: { userId, contactId: id } })

    // Reminders are onDelete:SetNull, which would otherwise leave orphaned
    // "—" follow-ups in the queue. Remove them and their companion Today tasks
    // (matched by title+date, since the task has no contact FK).
    const reminders = await prisma.crmReminder.findMany({
      where: { userId, contactId: id },
      select: { title: true, remindAt: true },
    })
    for (const r of reminders) {
      await prisma.task.deleteMany({
        where: { userId, category: 'CRM', completed: false, title: r.title, date: format(r.remindAt, 'yyyy-MM-dd') },
      })
    }
    await prisma.crmReminder.deleteMany({ where: { userId, contactId: id } })

    await prisma.crmContact.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    if (e instanceof Error && /Unauthenticated|Invalid session/.test(e.message)) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
    }
    console.error('[sc/clients delete]', e)
    return NextResponse.json({ error: 'Delete failed' }, { status: 500 })
  }
}
