import { NextRequest, NextResponse } from 'next/server'
import { miroFetch } from '@/lib/miro-client'
import { prisma } from '@/lib/prisma'
import { requireOwner } from '@/lib/authz'

export async function POST(req: NextRequest) {
  // Miro is a singleton owner-only integration; block non-owner tenants.
  try { await requireOwner() } catch { return NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  const { title, description, type = 'card', boardId: reqBoardId } = await req.json()
  if (!title) return NextResponse.json({ error: 'Title required' }, { status: 400 })

  try {
    let boardId = reqBoardId
    if (!boardId) {
      const token = await prisma.miroToken.findUnique({ where: { id: 'miro_token_primary' } })
      boardId = token?.boardId
    }
    if (!boardId) {
      return NextResponse.json({ error: 'No board selected. Connect Miro and select a board in /settings.' }, { status: 400 })
    }

    let itemRes: Response
    if (type === 'sticky_note') {
      const content = description ? `<p><strong>${title}</strong></p><p>${description}</p>` : `<p>${title}</p>`
      itemRes = await miroFetch(`/boards/${boardId}/sticky_notes`, {
        method: 'POST',
        body: JSON.stringify({
          data: { content, shape: 'square' },
          style: { fillColor: 'light_yellow' },
          geometry: { width: 199 },
        }),
      })
    } else {
      itemRes = await miroFetch(`/boards/${boardId}/cards`, {
        method: 'POST',
        body: JSON.stringify({
          data: { title, description: description || '' },
          style: { cardTheme: '#2d9bf0' },
        }),
      })
    }

    if (!itemRes.ok) {
      const err = await itemRes.text()
      return NextResponse.json({ error: 'Miro API error', details: err }, { status: 500 })
    }

    const item = await itemRes.json()
    return NextResponse.json(item)
  } catch (e) {
    console.error('Miro items error:', e)
    return NextResponse.json({ error: 'Failed to create Miro item' }, { status: 500 })
  }
}
