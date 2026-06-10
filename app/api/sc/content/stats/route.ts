import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

/** Monday anchor (yyyy-MM-dd) for the week containing the given date string. */
function weekAnchor(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00')
  const day = d.getDay()
  d.setDate(d.getDate() - day + (day === 0 ? -6 : 1))
  return d.toISOString().split('T')[0]!
}

function shiftWeek(anchor: string, n: number): string {
  const d = new Date(anchor + 'T12:00:00')
  d.setDate(d.getDate() + n * 7)
  return d.toISOString().split('T')[0]!
}

/**
 * GET /api/sc/content/stats — publishing consistency stats for the hero strip:
 * published count this month, platform mix this month, and the current streak
 * of consecutive weeks with at least one published piece (current week counts
 * once it has a publish; an in-progress week without one doesn't break it).
 */
export async function GET() {
  try {
    const userId = await getCurrentUserId()

    const today = new Date().toISOString().split('T')[0]!
    const monthKey = today.slice(0, 7)
    const since = new Date()
    since.setDate(since.getDate() - 180)
    const sinceStr = since.toISOString().split('T')[0]!

    const rows = await prisma.scContent.findMany({
      where: { userId, date: { gte: sinceStr, lte: today } },
      select: { date: true, status: true, type: true },
    })

    const monthPublished = rows.filter(
      r => r.status === 'published' && r.date.startsWith(monthKey)
    ).length

    const mix: Record<string, number> = {}
    for (const r of rows) {
      if (!r.date.startsWith(monthKey)) continue
      if (r.status !== 'published' && r.status !== 'draft') continue
      mix[r.type] = (mix[r.type] ?? 0) + 1
    }

    const publishedWeeks = new Set(
      rows.filter(r => r.status === 'published').map(r => weekAnchor(r.date))
    )
    let cursor = weekAnchor(today)
    if (!publishedWeeks.has(cursor)) cursor = shiftWeek(cursor, -1)
    let streakWeeks = 0
    while (publishedWeeks.has(cursor) && streakWeeks < 52) {
      streakWeeks++
      cursor = shiftWeek(cursor, -1)
    }

    return NextResponse.json({ monthPublished, streakWeeks, mix })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
