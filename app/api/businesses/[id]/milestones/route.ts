import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

// Default validation checklist seeded the first time a venture's milestones are viewed.
const DEFAULT_MILESTONES = [
  'Talk to 5 potential customers',
  'Write down the core problem in one sentence',
  'Build a landing page',
  'Get 10 waitlist signups',
  'Ship a usable MVP',
  'Land the first paying customer',
]

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  let milestones = await prisma.businessMilestone.findMany({
    where: { businessId: id },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  })

  if (milestones.length === 0) {
    await prisma.businessMilestone.createMany({
      data: DEFAULT_MILESTONES.map((title, i) => ({ businessId: id, title, order: i })),
    })
    milestones = await prisma.businessMilestone.findMany({
      where: { businessId: id },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    })
  }

  return NextResponse.json(milestones)
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { title } = await req.json()
  if (!title?.trim()) return NextResponse.json({ error: 'Title required' }, { status: 400 })
  const count = await prisma.businessMilestone.count({ where: { businessId: id } })
  const milestone = await prisma.businessMilestone.create({
    data: { businessId: id, title: title.trim(), order: count },
  })
  return NextResponse.json(milestone)
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { milestoneId, done, title } = await req.json()
  if (!milestoneId) return NextResponse.json({ error: 'milestoneId required' }, { status: 400 })
  const milestone = await prisma.businessMilestone.updateMany({
    where: { id: milestoneId, businessId: id },
    data: {
      ...(done !== undefined && { done }),
      ...(title !== undefined && { title }),
    },
  })
  if (milestone.count === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const updated = await prisma.businessMilestone.findUnique({ where: { id: milestoneId } })
  return NextResponse.json(updated)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { searchParams } = new URL(req.url)
  const milestoneId = searchParams.get('milestoneId')
  if (!milestoneId) return NextResponse.json({ error: 'milestoneId required' }, { status: 400 })
  await prisma.businessMilestone.deleteMany({ where: { id: milestoneId, businessId: id } })
  return NextResponse.json({ ok: true })
}
