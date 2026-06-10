import { NextResponse } from 'next/server'
import { getCurrentUserId } from '@/lib/auth'
import { getModuleConfig, setModuleConfig } from '@/lib/module-config'

const MODULE = 'sc-content'

export type RulesTemplate = { id: string; name: string; topic: string; rules: string }

function readTemplates(cfg: Record<string, unknown>): RulesTemplate[] {
  const raw = cfg.rules_templates
  if (!Array.isArray(raw)) return []
  return raw
    .filter((t): t is RulesTemplate => !!t && typeof t === 'object')
    .map(t => ({
      id: String((t as RulesTemplate).id ?? ''),
      name: String((t as RulesTemplate).name ?? ''),
      topic: String((t as RulesTemplate).topic ?? ''),
      rules: String((t as RulesTemplate).rules ?? ''),
    }))
    .filter(t => t.id && t.name)
}

/** GET /api/sc/content/templates — saved Topic+Rules presets */
export async function GET() {
  try {
    const userId = await getCurrentUserId()
    const cfg = await getModuleConfig(userId, MODULE)
    return NextResponse.json({ templates: readTemplates(cfg) })
  } catch {
    return NextResponse.json({ templates: [] })
  }
}

/** POST /api/sc/content/templates — add or replace a preset (by id) */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const body = await req.json() as Partial<RulesTemplate>
    const cfg = await getModuleConfig(userId, MODULE)
    const existing = readTemplates(cfg)
    const tpl: RulesTemplate = {
      id: body.id || `tpl_${existing.length}_${Date.now() % 1_000_000}`,
      name: String(body.name ?? '').slice(0, 80).trim() || 'Untitled template',
      topic: String(body.topic ?? '').slice(0, 200),
      rules: String(body.rules ?? '').slice(0, 2000),
    }
    const next = [tpl, ...existing.filter(t => t.id !== tpl.id)].slice(0, 50)
    await setModuleConfig(userId, MODULE, { rules_templates: next })
    return NextResponse.json({ templates: next, saved: tpl })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** DELETE /api/sc/content/templates?id=... — remove a preset */
export async function DELETE(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const id = new URL(req.url).searchParams.get('id')
    const cfg = await getModuleConfig(userId, MODULE)
    const next = readTemplates(cfg).filter(t => t.id !== id)
    await setModuleConfig(userId, MODULE, { rules_templates: next })
    return NextResponse.json({ templates: next })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
