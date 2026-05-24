import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await uid()
  const { id } = await params
  const task = await prisma.agentTask.findFirst({
    where: { id, userId },
    include: { steps: { orderBy: { createdAt: 'asc' } } },
  })
  if (!task) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(task)
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await uid()
  const { id } = await params
  const task = await prisma.agentTask.findFirst({ where: { id, userId } })
  if (!task) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  if (task.status === 'running') {
    await prisma.agentTask.update({ where: { id }, data: { status: 'cancelled', completedAt: new Date() } })
    return NextResponse.json({ cancelled: true })
  }

  await prisma.agentTask.delete({ where: { id } })
  return NextResponse.json({ deleted: true })
}
