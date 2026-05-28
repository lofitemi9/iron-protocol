import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const deals = await prisma.crmDeal.findMany({
    where: { businessId: id, userId },
    orderBy: { createdAt: 'desc' },
    include: { contact: { select: { id: true, name: true, email: true } } },
  })
  return NextResponse.json(deals)
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const deal = await prisma.crmDeal.create({
    data: {
      userId,
      businessId: id,
      contactId: (body.contactId as string) || null,
      title: body.title as string,
      value: body.value ? parseFloat(body.value as string) : null,
      stage: (body.stage as string) || 'prospect',
      probability: body.probability ? parseInt(body.probability as string) : null,
      expectedCloseDate: (body.expectedCloseDate as string) || null,
      notes: (body.notes as string) || null,
    },
    include: { contact: { select: { id: true, name: true, email: true } } },
  })
  return NextResponse.json(deal)
}
