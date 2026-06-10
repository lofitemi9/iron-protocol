import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

// The Shoks Capital tenant operates in California.
const TZ = 'America/Los_Angeles'

function todayInTz(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
}

// Day-of-week auto tasks (0=Sun … 6=Sat)
const AUTO_TASKS: Record<number, Array<{ title: string; category: string }>> = {
  0: [{ title: 'Weekly review & planning', category: 'Admin' }],
  1: [
    { title: 'Send Monday broadcast', category: 'Broadcast' },
    { title: 'Check for new follow-ups', category: 'Broadcast' },
  ],
  2: [
    { title: 'Post YouTube video', category: 'Content' },
    { title: 'Post LinkedIn', category: 'Content' },
  ],
  4: [
    { title: 'Post YouTube video', category: 'Content' },
    { title: 'Post LinkedIn', category: 'Content' },
  ],
  5: [
    { title: 'Send Friday broadcast', category: 'Broadcast' },
    { title: 'Review client statuses', category: 'CRM' },
  ],
  6: [{ title: 'Post YouTube video', category: 'Content' }],
}

/** GET /api/sc/tasks?date=YYYY-MM-DD — returns tasks for date, auto-seeds today's
 *  if missing, plus any overdue follow-ups (incomplete CRM tasks dated before date)
 *  so they roll into today's view instead of dropping off. */
export async function GET(req: Request) {
  let userId: string
  try { userId = await getCurrentUserId() } catch { return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 }) }
  try {
    const url = new URL(req.url)
    const date = url.searchParams.get('date') ?? todayInTz()

    // Auto-seed today's tasks if none exist yet
    const existing = await prisma.task.findMany({ where: { userId, date } })
    if (existing.length === 0 && date === todayInTz()) {
      const dow = new Date(`${date}T12:00:00`).getDay()
      const seeds = AUTO_TASKS[dow] ?? []
      if (seeds.length > 0) {
        await prisma.task.createMany({
          data: seeds.map(t => ({
            userId,
            title: t.title,
            category: t.category,
            date,
            priority: 'medium',
            type: 'daily',
            tags: ['auto'],
          })),
        })
      }
    }

    const [tasks, overdue] = await Promise.all([
      prisma.task.findMany({ where: { userId, date }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      // Overdue follow-ups: incomplete CRM tasks dated before the requested day.
      // Their stored date stays put; we just surface them in today's list.
      prisma.task.findMany({
        where: { userId, category: 'CRM', completed: false, date: { lt: date } },
        orderBy: { date: 'asc' },
      }),
    ])
    return NextResponse.json({ tasks, overdue })
  } catch {
    return NextResponse.json({ error: 'Failed to load tasks' }, { status: 500 })
  }
}

/** PUT /api/sc/tasks — persist a manual task ordering ({ ids: string[] } in
 *  the desired top-to-bottom order). sortOrder = position; ownership-scoped. */
export async function PUT(req: Request) {
  let userId: string
  try { userId = await getCurrentUserId() } catch { return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 }) }
  try {
    const { ids } = await req.json() as { ids: string[] }
    if (!Array.isArray(ids)) {
      return NextResponse.json({ error: 'ids must be an array' }, { status: 400 })
    }
    await prisma.$transaction(
      ids.map((id, i) =>
        prisma.task.updateMany({ where: { id, userId }, data: { sortOrder: i } })
      )
    )
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Failed to reorder tasks' }, { status: 500 })
  }
}

/** POST /api/sc/tasks — create a new task */
export async function POST(req: Request) {
  let userId: string
  try { userId = await getCurrentUserId() } catch { return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 }) }
  try {
    const body = await req.json().catch(() => ({})) as { title?: string; category?: string; date?: string }
    const title = body.title?.trim()
    if (!title) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 })
    }
    const task = await prisma.task.create({
      data: {
        userId,
        title,
        category: body.category ?? 'Admin',
        date: body.date ?? todayInTz(),
        priority: 'medium',
        type: 'daily',
        tags: [],
      },
    })
    return NextResponse.json({ task })
  } catch {
    return NextResponse.json({ error: 'Failed to create task' }, { status: 500 })
  }
}
