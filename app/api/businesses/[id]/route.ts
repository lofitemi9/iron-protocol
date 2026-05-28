import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const business = await prisma.business.findFirst({ where: { id, userId } })
  if (!business) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(business)
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { name, description, stage, emoji, priority, conviction, isActive } = await req.json()
  const business = await prisma.business.update({
    where: { id },
    data: {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(stage !== undefined && { stage }),
      ...(emoji !== undefined && { emoji }),
      ...(priority !== undefined && { priority }),
      ...(conviction !== undefined && { conviction }),
      ...(isActive !== undefined && { isActive }),
    },
  })
  return NextResponse.json(business)
}

// DELETE soft-archives by default (isActive:false).
// `?permanent=true` hard-deletes; all child records cascade via onDelete: Cascade
// (canvas, planDoc, metrics, pitchSessions, files, milestones, notes, CRM), and any
// linked tasks have businessId set to null (onDelete: SetNull).
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const permanent = new URL(req.url).searchParams.get('permanent') === 'true'

  if (permanent) {
    await prisma.business.delete({ where: { id } })
    return NextResponse.json({ ok: true, permanent: true })
  }

  await prisma.business.update({ where: { id }, data: { isActive: false } })
  return NextResponse.json({ ok: true })
}
