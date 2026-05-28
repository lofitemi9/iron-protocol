import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request, { params }: { params: Promise<{ id: string; contactId: string }> }) {
  const [{ id, contactId }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const [contact, deals, interactions, alfredMentions] = await Promise.all([
    prisma.crmContact.findFirst({ where: { id: contactId, businessId: id, userId } }),
    prisma.crmDeal.findMany({
      where: { contactId, businessId: id },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.crmInteraction.findMany({
      where: { contactId, businessId: id },
      orderBy: { createdAt: 'desc' },
    }),
    // Scan AI conversation history for mentions of this contact
    prisma.crmContact.findFirst({ where: { id: contactId, userId }, select: { name: true } }).then(async c => {
      if (!c) return []
      const name = c.name.toLowerCase()
      const msgs = await prisma.coachMessage.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      })
      return msgs
        .filter(m => m.content.toLowerCase().includes(name))
        .slice(0, 8)
        .map(m => ({
          id: `alfred_${m.id}`,
          type: 'alfred_mention' as const,
          content: m.content.length > 300 ? m.content.slice(0, 300) + '…' : m.content,
          role: m.role,
          date: m.createdAt.toISOString().slice(0, 10),
          createdAt: m.createdAt.toISOString(),
          keyPoints: [] as string[],
        }))
    }),
  ])

  if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ contact, deals, interactions, alfredMentions })
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string; contactId: string }> }) {
  const [{ id, contactId }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const updates: Record<string, unknown> = {}
  if (body.name !== undefined) updates.name = body.name
  if (body.email !== undefined) updates.email = body.email || null
  if (body.phone !== undefined) updates.phone = body.phone || null
  if (body.company !== undefined) updates.company = body.company || null
  if (body.role !== undefined) updates.role = body.role
  if (body.status !== undefined) updates.status = body.status
  if (body.tags !== undefined) updates.tags = body.tags
  if (body.notes !== undefined) updates.notes = body.notes || null
  if (body.isReferred !== undefined) updates.isReferred = body.isReferred
  if (body.referredBy !== undefined) updates.referredBy = body.referredBy || null

  const result = await prisma.crmContact.updateMany({ where: { id: contactId, businessId: id, userId }, data: updates })
  if (result.count === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const contact = await prisma.crmContact.findUnique({ where: { id: contactId } })
  return NextResponse.json(contact)
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; contactId: string }> }) {
  const [{ id, contactId }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.crmContact.deleteMany({ where: { id: contactId, businessId: id, userId } })
  return NextResponse.json({ ok: true })
}
