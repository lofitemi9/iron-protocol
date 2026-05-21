import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { format } from 'date-fns'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const week = format(new Date(), 'yyyy-ww')
  const list = await prisma.shoppingList.findUnique({ where: { userId_week: { userId, week } } })
  return NextResponse.json(list)
}

export async function PUT(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const week = format(new Date(), 'yyyy-ww')
  const list = await prisma.shoppingList.upsert({
    where: { userId_week: { userId, week } },
    update: { items: body.items },
    create: { userId, week, items: body.items },
  })
  return NextResponse.json(list)
}
