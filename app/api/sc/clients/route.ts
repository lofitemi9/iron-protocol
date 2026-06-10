import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { CLIENT_STATUSES } from '@/lib/sc/client-status'

const SC_BIZ_ID = 'shoks_capital_biz'

/** Ensure Shoks Capital business row exists */
async function ensureScBusiness(userId: string) {
  const existing = await prisma.business.findFirst({ where: { id: SC_BIZ_ID } })
  if (existing) return SC_BIZ_ID
  await prisma.business.create({
    data: {
      id: SC_BIZ_ID,
      userId,
      name: 'Shoks Capital',
      description: 'Personal financial advisory and pitch strategy firm',
      stage: 'growth',
      emoji: '💼',
      priority: 'active',
    },
  })
  return SC_BIZ_ID
}

/** GET /api/sc/clients — list all contacts */
export async function GET(req: Request) {
  let userId: string
  try { userId = await getCurrentUserId() } catch { return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 }) }
  try {
    await ensureScBusiness(userId)

    const url = new URL(req.url)
    const search = url.searchParams.get('q')?.toLowerCase()
    const status = url.searchParams.get('status')

    const contacts = await prisma.crmContact.findMany({
      where: {
        userId,
        businessId: SC_BIZ_ID,
        ...(status && { status }),
        ...(search && {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { company: { contains: search, mode: 'insensitive' } },
          ],
        }),
      },
      include: {
        interactions: { orderBy: { date: 'desc' }, take: 1 },
      },
      orderBy: { updatedAt: 'desc' },
    })

    return NextResponse.json({ contacts })
  } catch {
    return NextResponse.json({ error: 'Failed to load contacts' }, { status: 500 })
  }
}

/** POST /api/sc/clients — create new contact */
export async function POST(req: Request) {
  let userId: string
  try { userId = await getCurrentUserId() } catch { return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 }) }
  try {
    await ensureScBusiness(userId)

    const body = await req.json().catch(() => ({})) as {
      name?: string
      email?: string
      phone?: string
      company?: string
      role?: string
      type?: string
      notes?: string
      lifeStage?: string
      status?: string
    }

    const name = body.name?.trim()
    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    }

    const resolvedStatus = body.status ?? 'outreach'
    if (!(CLIENT_STATUSES as readonly string[]).includes(resolvedStatus)) {
      return NextResponse.json(
        { error: `status must be one of: ${CLIENT_STATUSES.join(', ')}` },
        { status: 400 },
      )
    }

    const contact = await prisma.crmContact.create({
      data: {
        userId,
        businessId: SC_BIZ_ID,
        name,
        email: body.email ?? null,
        phone: body.phone ?? null,
        company: body.company ?? null,
        role: body.type ?? body.role ?? 'Advisory',
        status: resolvedStatus,
        tags: body.type ? [body.type] : [],
        notes: body.notes ?? null,
      },
    })

    return NextResponse.json({ contact })
  } catch {
    return NextResponse.json({ error: 'Failed to create contact' }, { status: 500 })
  }
}
