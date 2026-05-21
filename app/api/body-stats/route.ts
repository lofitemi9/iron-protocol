import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const stats = await prisma.bodyStat.findMany({
    where: { userId },
    orderBy: { date: 'asc' },
    take: 60,
  })
  return NextResponse.json(stats)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const stat = await prisma.bodyStat.create({ data: { ...body, userId } })
  return NextResponse.json(stat)
}
