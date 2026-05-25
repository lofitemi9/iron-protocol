import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireOwner } from '@/lib/authz'

function ownerGuard(e: unknown): Response {
  const name = e instanceof Error ? e.name : ''
  const msg = e instanceof Error ? e.message : ''
  if (name === 'OwnerOnlyError') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (msg === 'Unauthenticated' || msg === 'Invalid session') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
}

export async function GET() {
  try {
    await requireOwner()
  } catch (e) {
    return ownerGuard(e)
  }
  try {
    const token = await prisma.miroToken.findUnique({ where: { id: 'miro_token_primary' } })
    if (!token?.accessToken) return NextResponse.json({ connected: false, reason: 'no_token' })
    return NextResponse.json({
      connected: true,
      miroUserId: token.miroUserId,
      teamId: token.teamId,
      boardId: token.boardId || null,
      boardName: token.boardName || null,
    })
  } catch {
    return NextResponse.json({ connected: false, reason: 'error' })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await requireOwner()
  } catch (e) {
    return ownerGuard(e)
  }
  const { boardId, boardName } = await req.json()
  if (!boardId) return NextResponse.json({ error: 'No boardId' }, { status: 400 })
  await prisma.miroToken.update({
    where: { id: 'miro_token_primary' },
    data: { boardId, boardName: boardName || '' },
  })
  return NextResponse.json({ ok: true })
}

export async function DELETE() {
  try {
    await requireOwner()
  } catch (e) {
    return ownerGuard(e)
  }
  await prisma.miroToken.deleteMany({ where: { id: 'miro_token_primary' } })
  return NextResponse.json({ disconnected: true })
}
