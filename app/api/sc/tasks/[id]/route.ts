import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

/** PATCH /api/sc/tasks/[id] — toggle completed or update fields */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await params
    const body = await req.json() as Partial<{ completed: boolean; title: string; category: string }>

    const task = await prisma.task.findFirst({ where: { id, userId } })
    if (!task) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const updated = await prisma.task.update({
      where: { id },
      data: {
        ...(body.completed !== undefined && { completed: body.completed, completedAt: body.completed ? new Date() : null }),
        ...(body.title && { title: body.title }),
        ...(body.category && { category: body.category }),
      },
    })
    return NextResponse.json({ task: updated })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** DELETE /api/sc/tasks/[id] */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await params
    const task = await prisma.task.findFirst({ where: { id, userId } })
    if (!task) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await prisma.task.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
