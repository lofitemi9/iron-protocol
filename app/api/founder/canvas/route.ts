import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const canvas = await prisma.founderCanvas.findUnique({ where: { userId } })
  return NextResponse.json({
    bmc: canvas?.bmc ?? {},
    vpc: canvas?.vpc ?? {},
  })
}

export async function POST(req: Request) {
  const userId = await uid()
  const { bmc, vpc } = await req.json()
  const canvas = await prisma.founderCanvas.upsert({
    where: { userId },
    update: { ...(bmc !== undefined && { bmc }), ...(vpc !== undefined && { vpc }) },
    create: { userId, bmc: bmc ?? {}, vpc: vpc ?? {} },
  })
  return NextResponse.json({ bmc: canvas.bmc, vpc: canvas.vpc })
}
