import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const limit = parseInt(searchParams.get('limit') || '30')
  const logs = await prisma.urgeLog.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit })
  return NextResponse.json(logs)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const log = await prisma.urgeLog.create({ data: { ...body, userId } })
  return NextResponse.json(log)
}
