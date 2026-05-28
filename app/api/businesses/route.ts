import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const archived = new URL(req.url).searchParams.get('archived') === 'true'

  let businesses = await prisma.business.findMany({
    where: { userId, isActive: !archived },
    orderBy: { createdAt: 'asc' },
    include: {
      files: { select: { id: true } },
      pitchSessions: { select: { id: true, score: true } },
    },
  })

  // Auto-seed a starter venture on first visit (active list only)
  if (businesses.length === 0 && !archived) {
    const seed = await prisma.business.create({
      data: {
        userId,
        name: 'My First Venture',
        description: 'Rename this and add your own description — everything else in Founder OS hangs off a venture.',
        stage: 'validation',
        emoji: '🔬',
      },
      include: { files: { select: { id: true } }, pitchSessions: { select: { id: true, score: true } } },
    })
    businesses = [seed]
  }

  return NextResponse.json(
    businesses.map(b => ({
      id: b.id,
      name: b.name,
      description: b.description,
      stage: b.stage,
      emoji: b.emoji,
      priority: b.priority,
      conviction: b.conviction,
      isActive: b.isActive,
      fileCount: b.files.length,
      pitchCount: b.pitchSessions.length,
      avgPitchScore: b.pitchSessions.length
        ? Math.round(b.pitchSessions.reduce((s, p) => s + p.score, 0) / b.pitchSessions.length)
        : null,
      createdAt: b.createdAt,
    }))
  )
}

export async function POST(req: Request) {
  const userId = await uid()
  const { name, description, stage, emoji } = await req.json()
  if (!name?.trim()) return NextResponse.json({ error: 'Name required' }, { status: 400 })

  const business = await prisma.business.create({
    data: {
      userId,
      name: name.trim(),
      description: description?.trim() ?? '',
      stage: stage ?? 'idea',
      emoji: emoji ?? '🚀',
    },
  })
  return NextResponse.json(business)
}
