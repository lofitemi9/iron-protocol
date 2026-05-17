import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { today } from '@/lib/utils'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const date = searchParams.get('date') || today()
  const log = await prisma.dailyLog.findUnique({ where: { userId_date: { userId, date } } })
  return NextResponse.json(log)
}

export async function PUT(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { date, ...data } = body
  const log = await prisma.dailyLog.upsert({
    where: { userId_date: { userId, date } },
    update: data,
    create: { userId, date, ...data },
  })
  return NextResponse.json(log)
}
