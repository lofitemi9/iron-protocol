import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; reminderId: string }> }) {
  const [{ id, reminderId }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const result = await prisma.crmReminder.updateMany({
    where: { id: reminderId, businessId: id, userId },
    data: {
      ...(body.title !== undefined ? { title: body.title as string } : {}),
      ...(body.note !== undefined ? { note: body.note as string | null } : {}),
      ...(body.remindAt !== undefined ? { remindAt: new Date(body.remindAt as string) } : {}),
      ...(body.fired !== undefined ? { fired: body.fired as boolean } : {}),
    },
  })
  if (result.count === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const reminder = await prisma.crmReminder.findUnique({ where: { id: reminderId } })
  return NextResponse.json(reminder)
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; reminderId: string }> }) {
  const [{ id, reminderId }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.crmReminder.deleteMany({ where: { id: reminderId, businessId: id, userId } })
  return NextResponse.json({ ok: true })
}
