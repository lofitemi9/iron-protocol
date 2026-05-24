import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const tasks = await prisma.agentTask.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { steps: { orderBy: { createdAt: 'asc' }, take: 5 } },
  })
  return NextResponse.json(tasks)
}

export async function POST(req: Request) {
  const userId = await uid()
  const { title, description } = await req.json() as { title: string; description?: string }
  if (!title?.trim()) return NextResponse.json({ error: 'Title required' }, { status: 400 })

  const task = await prisma.agentTask.create({
    data: { userId, title: title.trim(), description: description?.trim() ?? '', status: 'queued' },
  })

  // Launch runner in background
  import('@/lib/anima/agent-runner').then(({ runAgentTask }) => {
    runAgentTask(task.id).catch(e => console.error('[agent] Task failed:', task.id, e))
  }).catch(() => {})

  return NextResponse.json(task, { status: 201 })
}
