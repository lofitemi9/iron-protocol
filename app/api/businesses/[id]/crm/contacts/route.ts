import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const contacts = await prisma.crmContact.findMany({
    where: { businessId: id, userId },
    orderBy: { updatedAt: 'desc' },
    include: {
      _count: { select: { interactions: true, deals: true } },
      interactions: { orderBy: { createdAt: 'desc' }, take: 1, select: { date: true, type: true } },
      deals: { where: { stage: { notIn: ['closed_won', 'closed_lost'] } }, select: { id: true } },
    },
  })
  return NextResponse.json(contacts)
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const contact = await prisma.crmContact.create({
    data: {
      userId,
      businessId: id,
      name: body.name as string,
      email: (body.email as string) || null,
      phone: (body.phone as string) || null,
      company: (body.company as string) || null,
      role: (body.role as string) || 'lead',
      status: 'active',
      tags: (body.tags as string[]) || [],
      notes: (body.notes as string) || null,
      isReferred: (body.isReferred as boolean) || false,
      referredBy: (body.referredBy as string) || null,
    },
  })
  return NextResponse.json(contact)
}
