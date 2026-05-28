import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

// Brain dumps whose detected idea created / linked to this venture.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const dumps = await prisma.brainDump.findMany({
    where: { businessId: id, userId },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: { id: true, content: true, summary: true, tags: true, createdAt: true },
  })
  return NextResponse.json(dumps)
}
