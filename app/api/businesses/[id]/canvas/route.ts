import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const canvas = await prisma.businessCanvas.findUnique({ where: { businessId: id } })
  return NextResponse.json({ bmc: canvas?.bmc ?? {}, vpc: canvas?.vpc ?? {} })
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { bmc, vpc } = await req.json()
  const canvas = await prisma.businessCanvas.upsert({
    where: { businessId: id },
    update: { ...(bmc !== undefined && { bmc }), ...(vpc !== undefined && { vpc }) },
    create: { businessId: id, bmc: bmc ?? {}, vpc: vpc ?? {} },
  })
  return NextResponse.json({ bmc: canvas.bmc, vpc: canvas.vpc })
}
