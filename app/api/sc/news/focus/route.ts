import { NextResponse } from 'next/server'
import { getCurrentUserId } from '@/lib/auth'
import { getModuleConfig, setModuleConfig } from '@/lib/module-config'

const MODULE = 'sc-news'
const MAX_FOCUS = 300

/** GET /api/sc/news/focus — the persisted news steering direction */
export async function GET() {
  try {
    const userId = await getCurrentUserId()
    const cfg = await getModuleConfig(userId, MODULE)
    return NextResponse.json({ focus: typeof cfg.focus === 'string' ? cfg.focus : '' })
  } catch {
    return NextResponse.json({ focus: '' })
  }
}

/** PUT /api/sc/news/focus — save the news steering direction */
export async function PUT(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { focus } = await req.json() as { focus?: string }
    const clean = String(focus ?? '').slice(0, MAX_FOCUS).trim()
    await setModuleConfig(userId, MODULE, { focus: clean })
    return NextResponse.json({ focus: clean })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
