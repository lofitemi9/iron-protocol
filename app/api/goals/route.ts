import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const url = new URL(req.url)
  const horizon = url.searchParams.get('horizon')
  const status  = url.searchParams.get('status') ?? 'active'
  const parentId = url.searchParams.get('parentId')
  const businessId = url.searchParams.get('businessId')

  const goals = await prisma.goal.findMany({
    where: {
      userId,
      ...(horizon    ? { horizon }    : {}),
      ...(status !== 'all' ? { status } : {}),
      ...(parentId !== null ? { parentId: parentId || null } : {}),
      ...(businessId ? { businessId } : {}),
    },
    include: {
      children: { where: { status: { not: 'dropped' } }, orderBy: { createdAt: 'asc' } },
      _count: { select: { tasks: true } },
    },
    orderBy: [{ horizon: 'asc' }, { createdAt: 'asc' }],
  })

  return NextResponse.json(goals)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { title, description, horizon, targetDate, parentId, businessId, tags } = body

  if (!title?.trim() || !horizon) {
    return NextResponse.json({ error: 'title and horizon are required' }, { status: 400 })
  }

  const goal = await prisma.goal.create({
    data: {
      userId,
      title: title.trim(),
      description: description || null,
      horizon,
      targetDate: targetDate || null,
      parentId: parentId || null,
      businessId: businessId || null,
      tags: tags || [],
    },
  })

  return NextResponse.json(goal, { status: 201 })
}
