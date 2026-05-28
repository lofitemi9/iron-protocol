import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const plan = await prisma.businessPlanDoc.findUnique({ where: { businessId: id } })
  return NextResponse.json({ content: plan?.content ?? '', updatedAt: plan?.updatedAt ?? null })
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { content } = await req.json()
  const plan = await prisma.businessPlanDoc.upsert({
    where: { businessId: id },
    update: { content },
    create: { businessId: id, content },
  })
  return NextResponse.json({ content: plan.content, updatedAt: plan.updatedAt })
}
