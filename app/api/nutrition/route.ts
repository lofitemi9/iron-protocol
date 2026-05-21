import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const date = searchParams.get('date') || new Date().toISOString().split('T')[0]
  const day = await prisma.nutritionDay.findUnique({ where: { userId_date: { userId, date } } })
  return NextResponse.json(day)
}

export async function PUT(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { date, ...data } = body
  const day = await prisma.nutritionDay.upsert({
    where: { userId_date: { userId, date } },
    update: data,
    create: { userId, date, ...data },
  })
  return NextResponse.json(day)
}

export async function GET_RECENT() {
  const userId = await uid()
  const days = await prisma.nutritionDay.findMany({
    where: { userId },
    orderBy: { date: 'desc' },
    take: 14,
  })
  return NextResponse.json(days)
}
