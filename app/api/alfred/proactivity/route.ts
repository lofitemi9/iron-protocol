import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireOwner } from '@/lib/authz'

const DEFAULTS = {
  alfred_proactive_enabled:  'true',
  alfred_quiet_start:        '23',
  alfred_quiet_end:          '7',
  alfred_calendar_alerts:    'true',
  alfred_stat_alerts:        'true',
  alfred_briefing_alerts:    'true',
  alfred_streak_alerts:      'true',
}

async function readSettings(): Promise<typeof DEFAULTS> {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: Object.keys(DEFAULTS) } },
  })
  const map = Object.fromEntries(rows.map(r => [r.key, r.value]))
  return Object.fromEntries(
    Object.entries(DEFAULTS).map(([k, def]) => [k, map[k] ?? def])
  ) as typeof DEFAULTS
}

function ownerOnlyError(e: unknown): Response | null {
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
    return ownerOnlyError(e)!
  }
  try {
    return NextResponse.json(await readSettings())
  } catch (e) {
    console.error('[proactivity GET]', e)
    return NextResponse.json(DEFAULTS)
  }
}

export async function PUT(req: Request) {
  try {
    await requireOwner()
  } catch (e) {
    return ownerOnlyError(e)!
  }
  try {
    const body = await req.json() as Partial<typeof DEFAULTS>
    const validKeys = new Set(Object.keys(DEFAULTS))
    const upserts = Object.entries(body)
      .filter(([k]) => validKeys.has(k))
      .map(([k, v]) =>
        prisma.appSetting.upsert({
          where:  { key: k },
          create: { key: k, value: String(v) },
          update: { value: String(v) },
        })
      )
    await Promise.all(upserts)
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[proactivity PUT]', e)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
