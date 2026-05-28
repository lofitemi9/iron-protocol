import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const plan = await prisma.businessPlan.findUnique({ where: { userId } })
  return NextResponse.json({ content: plan?.content ?? '', updatedAt: plan?.updatedAt ?? null })
}

export async function PUT(req: Request) {
  const userId = await uid()
  const { content } = await req.json()
  const plan = await prisma.businessPlan.upsert({
    where: { userId },
    update: { content },
    create: { userId, content },
  })
  return NextResponse.json({ content: plan.content, updatedAt: plan.updatedAt })
}
