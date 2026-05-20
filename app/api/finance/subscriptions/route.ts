import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const subs = await prisma.subscription.findMany({
    where: { userId, isActive: true },
    orderBy: { createdAt: 'desc' },
  })
  return NextResponse.json(subs)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const sub = await prisma.subscription.create({
    data: { ...body, userId },
  })
  return NextResponse.json(sub)
}

export async function PATCH(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { id, ...data } = body
  const existing = await prisma.subscription.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const sub = await prisma.subscription.update({ where: { id }, data })
  return NextResponse.json(sub)
}

export async function DELETE(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')!
  await prisma.subscription.deleteMany({ where: { id, userId } })
  return NextResponse.json({ ok: true })
}
