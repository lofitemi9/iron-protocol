import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { stripUnsafeHtml } from '@/lib/venture-note-refs'
import { ensureDefaultNotepadTemplates } from '@/lib/founder/seed-notepad-templates'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  await ensureDefaultNotepadTemplates(userId)
  const templates = await prisma.notepadTemplate.findMany({
    where: { userId },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, slug: true, title: true, content: true, sortOrder: true, createdAt: true, updatedAt: true },
  })
  return NextResponse.json(templates)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const title = ((body.title as string) || 'Untitled template').trim()
  const content = stripUnsafeHtml((body.content as string) || '<p></p>')
  const maxOrder = await prisma.notepadTemplate.aggregate({
    where: { userId },
    _max: { sortOrder: true },
  })
  const template = await prisma.notepadTemplate.create({
    data: {
      userId,
      title,
      content,
      sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
    },
  })
  return NextResponse.json(template)
}

export async function PATCH(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { id, title, content } = body as { id?: string; title?: string; content?: string }
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  const data: { title?: string; content?: string } = {}
  if (title !== undefined) data.title = String(title).trim() || 'Untitled template'
  if (content !== undefined) data.content = stripUnsafeHtml(String(content))
  const template = await prisma.notepadTemplate.update({
    where: { id, userId },
    data,
  })
  return NextResponse.json(template)
}

export async function DELETE(req: Request) {
  const userId = await uid()
  const id = new URL(req.url).searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  await prisma.notepadTemplate.delete({ where: { id, userId } })
  return NextResponse.json({ ok: true })
}
