import { NextRequest, NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const notes = await prisma.stickyNote.findMany({
    where: { userId },
    orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
  })
  return NextResponse.json(notes)
}

export async function POST(req: NextRequest) {
  const userId = await uid()
  const { content, color, tags } = await req.json()
  if (!content?.trim()) return NextResponse.json({ error: 'No content' }, { status: 400 })

  const note = await prisma.stickyNote.create({
    data: {
      userId,
      content: content.trim(),
      color: color || 'gold',
      tags: Array.isArray(tags) ? tags.slice(0, 3) : [],
    },
  })
  return NextResponse.json(note)
}

export async function PATCH(req: NextRequest) {
  const userId = await uid()
  const { id, content, color, isPinned, tags } = await req.json()
  if (!id) return NextResponse.json({ error: 'No id' }, { status: 400 })

  const existing = await prisma.stickyNote.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const note = await prisma.stickyNote.update({
    where: { id },
    data: {
      ...(content !== undefined && { content: content.trim() }),
      ...(color !== undefined && { color }),
      ...(isPinned !== undefined && { isPinned }),
      ...(tags !== undefined && { tags: (tags as string[]).slice(0, 3) }),
    },
  })
  return NextResponse.json(note)
}

export async function DELETE(req: NextRequest) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'No id' }, { status: 400 })

  const existing = await prisma.stickyNote.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.stickyNote.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
