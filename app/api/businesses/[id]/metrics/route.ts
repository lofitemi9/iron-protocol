import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { format } from 'date-fns'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const metrics = await prisma.businessMetrics.findUnique({ where: { businessId: id } })
  return NextResponse.json(metrics ?? { mrr: 0, arr: 0, cac: 0, ltv: 0, customerCount: 0, churnRate: 0, interviews: 0, signups: 0, waitlist: 0, history: [] })
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const { mrr, arr, cac, ltv, customerCount, churnRate, interviews, signups, waitlist } = body

  // Upsert metrics
  const existing = await prisma.businessMetrics.findUnique({ where: { businessId: id } })
  const currentMonth = format(new Date(), 'yyyy-MM')

  let history: { month: string; mrr: number }[] = []
  if (existing?.history) {
    history = existing.history as { month: string; mrr: number }[]
  }

  // Validation-stage saves (no MRR) shouldn't pollute the revenue trend.
  const mrrNum = typeof mrr === 'number' ? mrr : (existing?.mrr ?? 0)
  if (typeof mrr === 'number') {
    const existingMonthIdx = history.findIndex(h => h.month === currentMonth)
    if (existingMonthIdx >= 0) {
      history[existingMonthIdx] = { month: currentMonth, mrr: mrrNum }
    } else {
      history = [...history, { month: currentMonth, mrr: mrrNum }].slice(-12) // keep last 12 months
    }
  }

  const numOr = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback)
  const data = {
    mrr: numOr(mrr, existing?.mrr ?? 0),
    arr: arr ?? numOr(mrr, existing?.mrr ?? 0) * 12,
    cac: numOr(cac, existing?.cac ?? 0),
    ltv: numOr(ltv, existing?.ltv ?? 0),
    customerCount: numOr(customerCount, existing?.customerCount ?? 0),
    churnRate: numOr(churnRate, existing?.churnRate ?? 0),
    interviews: numOr(interviews, existing?.interviews ?? 0),
    signups: numOr(signups, existing?.signups ?? 0),
    waitlist: numOr(waitlist, existing?.waitlist ?? 0),
    history,
  }

  const metrics = await prisma.businessMetrics.upsert({
    where: { businessId: id },
    create: { businessId: id, ...data },
    update: data,
  })
  return NextResponse.json(metrics)
}
