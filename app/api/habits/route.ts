import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const habits = await prisma.habit.findMany({
    where: { userId },
    orderBy: { order: 'asc' },
  })
  return NextResponse.json(habits)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const habit = await prisma.habit.create({
    data: { ...body, userId, completedDates: [] },
  })
  return NextResponse.json(habit)
}

export async function PATCH(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { id, ...data } = body
  const existing = await prisma.habit.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const habit = await prisma.habit.update({ where: { id }, data })
  return NextResponse.json(habit)
}

export async function DELETE(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')!
  await prisma.habit.deleteMany({ where: { id, userId } })
  return NextResponse.json({ ok: true })
}
