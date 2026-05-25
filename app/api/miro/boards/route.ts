import { NextResponse } from 'next/server'
import { miroFetch } from '@/lib/miro-client'
import { prisma } from '@/lib/prisma'
import { requireOwner } from '@/lib/authz'

type MiroBoard = { id: string; name: string }

async function fetchBoards(params: URLSearchParams): Promise<MiroBoard[]> {
  const res = await miroFetch(`/boards?${params}`)
  if (!res.ok) return []
  const raw = await res.json() as { data?: MiroBoard[] }
  return raw.data || []
}

export async function GET() {
  // Miro is a singleton owner-only integration; block non-owner tenants.
  try { await requireOwner() } catch { return NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  try {
    const token = await prisma.miroToken.findUnique({ where: { id: 'miro_token_primary' } })
    const teamId = token?.teamId

    // Try with team_id first (returns team boards), then without (returns owned boards)
    const withTeam = teamId
      ? await fetchBoards(new URLSearchParams({ limit: '50', team_id: teamId }))
      : []

    // Always also try without team_id as fallback
    const withoutTeam = await fetchBoards(new URLSearchParams({ limit: '50' }))

    // Merge, deduplicate by id
    const seen = new Set<string>()
    const boards: MiroBoard[] = []
    for (const b of [...withTeam, ...withoutTeam]) {
      if (!seen.has(b.id)) { seen.add(b.id); boards.push(b) }
    }

    console.log(`Miro boards: team_id=${teamId || 'none'} | withTeam=${withTeam.length} | withoutTeam=${withoutTeam.length} | total=${boards.length}`)
    return NextResponse.json(boards)
  } catch (e) {
    console.error('Miro boards error:', e)
    return NextResponse.json({ error: 'Miro not connected' }, { status: 401 })
  }
}
