import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { SIGNED_STATUS, PIPELINE_EXCLUDED } from '@/lib/sc/client-status'

const SC_BIZ_ID = 'shoks_capital_biz'

/** GET /api/sc/analytics — business health metrics */
export async function GET() {
  try {
    const userId = await getCurrentUserId()

    // Client pipeline counts by status (outreach | follow-up | active | archived)
    const pipeline = await prisma.crmContact.groupBy({
      by: ['status'],
      where: { userId, businessId: SC_BIZ_ID },
      _count: { id: true },
    })
    const byStatus: Record<string, number> = { outreach: 0, 'follow-up': 0, active: 0, archived: 0 }
    for (const row of pipeline) byStatus[row.status] = row._count.id
    const totalClients = Object.values(byStatus).reduce((s, v) => s + v, 0)
    // activeCount = signed clients (status 'active')
    const activeCount = byStatus[SIGNED_STATUS] ?? 0

    // Revenue estimate: signed clients × $79/month
    const revenueEstimate = activeCount * 79

    // Recent clients (last 30 days)
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
    const newClientsLast30 = await prisma.crmContact.count({
      where: { userId, businessId: SC_BIZ_ID, createdAt: { gte: thirtyDaysAgo } },
    })

    // Follow-up urgency buckets (active-pipeline contacts only — exclude signed + archived)
    const followupContacts = await prisma.crmContact.findMany({
      where: { userId, businessId: SC_BIZ_ID, status: { notIn: [...PIPELINE_EXCLUDED] } },
      select: { updatedAt: true },
    })
    const now = Date.now()
    let red = 0, amber = 0, green = 0
    for (const c of followupContacts) {
      const days = Math.floor((now - new Date(c.updatedAt).getTime()) / 86400000)
      if (days >= 7) red++
      else if (days >= 4) amber++
      else green++
    }

    // Content stats — this calendar month
    const monthStart = new Date()
    monthStart.setDate(1)
    monthStart.setHours(0, 0, 0, 0)
    const monthStartStr = monthStart.toISOString().split('T')[0]!
    const publishedThisMonth = await prisma.scContent.count({
      where: { userId, status: 'published', date: { gte: monthStartStr } },
    })

    // Broadcasts sent total
    const broadcastsSent = await prisma.scBroadcast.count({
      where: { userId, sentAt: { not: null } },
    })

    // Intakes this month — exclude orphans whose client was deleted before
    // intake cleanup existed (ScIntake.contactId has no FK), so the stat
    // tracks intakes for clients that still exist (plus anonymous intakes)
    const liveContactIds = (
      await prisma.crmContact.findMany({ where: { userId }, select: { id: true } })
    ).map(c => c.id)
    const intakesThisMonth = await prisma.scIntake.count({
      where: {
        userId,
        createdAt: { gte: monthStart },
        OR: [{ contactId: null }, { contactId: { in: liveContactIds } }],
      },
    })

    // Content this week — published
    const weekStart = new Date()
    const dow = weekStart.getDay()
    weekStart.setDate(weekStart.getDate() - (dow === 0 ? 6 : dow - 1))
    weekStart.setHours(0, 0, 0, 0)
    const weekStartStr = weekStart.toISOString().split('T')[0]!
    const publishedThisWeek = await prisma.scContent.count({
      where: { userId, status: 'published', date: { gte: weekStartStr } },
    })

    return NextResponse.json({
      pipeline: byStatus,
      totalClients,
      activeCount,
      revenueEstimate,
      newClientsLast30,
      followupUrgency: { red, amber, green },
      content: { publishedThisMonth, publishedThisWeek },
      broadcastsSent,
      intakesThisMonth,
    })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
