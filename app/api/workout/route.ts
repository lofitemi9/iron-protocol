import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const logs = await prisma.workoutLog.findMany({
    where: { userId },
    orderBy: { date: 'desc' },
    take: 20,
  })
  return NextResponse.json(logs)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const log = await prisma.workoutLog.create({ data: { ...body, userId } })
  return NextResponse.json(log)
}

export async function DELETE(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'No id' }, { status: 400 })

  const existing = await prisma.workoutLog.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.workoutLog.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
