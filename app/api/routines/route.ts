import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const items = await prisma.routineItem.findMany({ where: { userId }, orderBy: [{ type: 'asc' }, { order: 'asc' }] })
  return NextResponse.json(items)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const item = await prisma.routineItem.create({ data: { ...body, userId } })
  return NextResponse.json(item)
}

export async function PATCH(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { id, ...data } = body
  const existing = await prisma.routineItem.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const item = await prisma.routineItem.update({ where: { id }, data })
  return NextResponse.json(item)
}

export async function DELETE(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')!
  await prisma.routineItem.deleteMany({ where: { id, userId } })
  return NextResponse.json({ ok: true })
}
