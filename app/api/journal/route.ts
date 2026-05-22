import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const date = searchParams.get('date')
  if (date) {
    const entry = await prisma.journalEntry.findUnique({ where: { userId_date: { userId, date } } })
    return NextResponse.json(entry)
  }
  const entries = await prisma.journalEntry.findMany({ where: { userId }, orderBy: { date: 'desc' }, take: 30 })
  return NextResponse.json(entries)
}

export async function PUT(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { date, ...data } = body
  const entry = await prisma.journalEntry.upsert({
    where: { userId_date: { userId, date } },
    update: data,
    create: { userId, date, ...data },
  })
  return NextResponse.json(entry)
}
