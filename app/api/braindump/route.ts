import { NextRequest, NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { extractBrainDumpStructure, createBusinessIdeaFromDump } from '@/lib/idea-detector'
import { today } from '@/lib/utils'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: NextRequest) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const take = Math.min(parseInt(searchParams.get('take') || '20'), 100)
  const skip = Math.max(parseInt(searchParams.get('skip') || '0'), 0)

  const [dumps, total] = await Promise.all([
    prisma.brainDump.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take,
      skip,
    }),
    prisma.brainDump.count({ where: { userId } }),
  ])

  return NextResponse.json({ dumps, total })
}

export async function POST(req: NextRequest) {
  const userId = await uid()
  const { content } = await req.json()
  if (!content?.trim()) return NextResponse.json({ error: 'No content' }, { status: 400 })

  const dateStr = today()
  const { summary, tags, tasks, businessIdea } = await extractBrainDumpStructure(content)

  const dump = await prisma.brainDump.create({
    data: { userId, content, summary, tags },
  })

  const createdTasks: string[] = []
  for (const title of tasks) {
    const isIdeaTask = title.startsWith('Revisit:')
    await prisma.task.create({
      data: {
        userId,
        title,
        category: isIdeaTask ? 'learning' : 'discipline',
        priority: isIdeaTask ? 'low' : 'medium',
        completed: false,
        date: dateStr,
        type: isIdeaTask ? 'weekly' : 'daily',
        recurring: false,
      },
    })
    createdTasks.push(title)
  }

  const createdBusiness = businessIdea ? await createBusinessIdeaFromDump(userId, businessIdea, dump.id) : null

  return NextResponse.json({ dump, tasksCreated: createdTasks, createdBusiness })
}

export async function DELETE(req: NextRequest) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })

  const dump = await prisma.brainDump.findFirst({ where: { id, userId } })
  if (!dump) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  await prisma.brainDump.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
