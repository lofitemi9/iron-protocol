import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const userId = await uid()
  const body = await req.json()
  const { title, description, horizon, status, targetDate, parentId, businessId, tags } = body

  const goal = await prisma.goal.update({
    where: { id, userId },
    data: {
      ...(title       !== undefined ? { title }       : {}),
      ...(description !== undefined ? { description } : {}),
      ...(horizon     !== undefined ? { horizon }     : {}),
      ...(status      !== undefined ? { status }      : {}),
      ...(targetDate  !== undefined ? { targetDate }  : {}),
      ...(parentId    !== undefined ? { parentId }    : {}),
      ...(businessId  !== undefined ? { businessId }  : {}),
      ...(tags        !== undefined ? { tags }        : {}),
    },
  })

  return NextResponse.json(goal)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const userId = await uid()
  await prisma.goal.delete({ where: { id, userId } })
  return NextResponse.json({ ok: true })
}
