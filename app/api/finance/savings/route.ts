import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const goals = await prisma.savingsGoal.findMany({ where: { userId } })
  return NextResponse.json(goals)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const goal = await prisma.savingsGoal.create({ data: { ...body, userId } })
  return NextResponse.json(goal)
}

export async function PATCH(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { id, ...data } = body
  const existing = await prisma.savingsGoal.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const goal = await prisma.savingsGoal.update({ where: { id }, data })
  return NextResponse.json(goal)
}
