import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const date = searchParams.get('date')
    ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())

  const briefs = await prisma.dailyBrief.findMany({
    where: { userId, date },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(briefs)
}
