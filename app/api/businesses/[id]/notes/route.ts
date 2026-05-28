import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { stripUnsafeHtml } from '@/lib/venture-note-refs'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const notes = await prisma.businessNote.findMany({
    where: { businessId: id },
    orderBy: { updatedAt: 'desc' },
  })
  return NextResponse.json(notes)
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const title = ((body.title as string) || 'Untitled').trim() || 'Untitled'
  const content = stripUnsafeHtml((body.content as string) || '<p></p>')
  const note = await prisma.businessNote.create({
    data: { businessId: id, title, content },
  })
  return NextResponse.json(note)
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const { noteId, content, title } = body
  if (!noteId) return NextResponse.json({ error: 'noteId required' }, { status: 400 })
  const data: { content?: string; title?: string } = {}
  if (content !== undefined) data.content = stripUnsafeHtml(String(content))
  if (title !== undefined) data.title = String(title).trim() || 'Untitled'
  const result = await prisma.businessNote.updateMany({
    where: { id: noteId, businessId: id },
    data,
  })
  if (result.count === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const note = await prisma.businessNote.findUnique({ where: { id: noteId } })
  return NextResponse.json(note)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { searchParams } = new URL(req.url)
  const noteId = searchParams.get('noteId')
  if (!noteId) return NextResponse.json({ error: 'noteId required' }, { status: 400 })
  await prisma.businessNote.deleteMany({ where: { id: noteId, businessId: id } })
  return NextResponse.json({ ok: true })
}
