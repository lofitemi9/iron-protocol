import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function PUT(req: Request, { params }: { params: Promise<{ id: string; dealId: string }> }) {
  const [{ id, dealId }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const updates: Record<string, unknown> = {}
  if (body.title !== undefined) updates.title = body.title
  if (body.stage !== undefined) updates.stage = body.stage
  if (body.value !== undefined) updates.value = body.value !== '' ? parseFloat(body.value as string) : null
  if (body.probability !== undefined) updates.probability = body.probability !== '' ? parseInt(body.probability as string) : null
  if (body.expectedCloseDate !== undefined) updates.expectedCloseDate = body.expectedCloseDate || null
  if (body.notes !== undefined) updates.notes = body.notes || null
  if (body.contactId !== undefined) updates.contactId = body.contactId || null

  const result = await prisma.crmDeal.updateMany({ where: { id: dealId, businessId: id, userId }, data: updates })
  if (result.count === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const deal = await prisma.crmDeal.findUnique({
    where: { id: dealId },
    include: { contact: { select: { id: true, name: true, email: true } } },
  })
  return NextResponse.json(deal)
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; dealId: string }> }) {
  const [{ id, dealId }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.crmDeal.deleteMany({ where: { id: dealId, businessId: id, userId } })
  return NextResponse.json({ ok: true })
}
