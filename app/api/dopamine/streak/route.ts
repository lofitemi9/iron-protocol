import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { today } from '@/lib/utils'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

/** Whole days between the start date and today, anchored to the user's local
 *  (Toronto) day so the count is stable regardless of the server's UTC clock. */
function calcCleanDays(startDate: string): number {
  if (!startDate) return 0
  const start = startDate.slice(0, 10)
  const ms = new Date(today() + 'T00:00:00Z').getTime() - new Date(start + 'T00:00:00Z').getTime()
  if (Number.isNaN(ms)) return 0
  return Math.max(0, Math.floor(ms / 86400000))
}

/** yyyy-MM-dd validation for user-supplied dates. */
function isValidDate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) && !Number.isNaN(Date.parse(s))
}

const DEFAULT_MILESTONES = [1, 3, 7, 14, 21, 30, 60, 90]

export async function GET() {
  const userId = await uid()
  const user = await prisma.user.findUnique({ where: { id: userId } })
  const u = user as Record<string, unknown>
  const startDate = (u?.detoxStartDate as string) || ''
  const milestonesRaw = (u?.detoxMilestones as string) || ''
  let milestones = DEFAULT_MILESTONES
  if (milestonesRaw) {
    try {
      const parsed = JSON.parse(milestonesRaw)
      if (Array.isArray(parsed)) milestones = parsed as number[]
    } catch { /* fall back to defaults on corrupt data */ }
  }
  return NextResponse.json({ cleanSinceDate: startDate, cleanDays: calcCleanDays(startDate), milestones })
}

export async function PUT(req: Request) {
  const userId = await uid()
  const { cleanSinceDate } = await req.json()
  if (!isValidDate(cleanSinceDate)) {
    return NextResponse.json({ error: 'Invalid date' }, { status: 400 })
  }
  await prisma.user.update({
    where: { id: userId },
    data: { detoxStartDate: cleanSinceDate } as Record<string, unknown>,
  })
  return NextResponse.json({ cleanSinceDate, cleanDays: calcCleanDays(cleanSinceDate) })
}

export async function PATCH(req: Request) {
  const userId = await uid()
  const { milestones } = await req.json() as { milestones: unknown }
  if (!Array.isArray(milestones)) {
    return NextResponse.json({ error: 'milestones must be an array' }, { status: 400 })
  }
  const sorted = [...new Set(milestones)]
    .filter((n): n is number => typeof n === 'number' && n > 0)
    .sort((a, b) => a - b)
  await prisma.user.update({
    where: { id: userId },
    data: { detoxMilestones: JSON.stringify(sorted) } as Record<string, unknown>,
  })
  return NextResponse.json({ milestones: sorted })
}
