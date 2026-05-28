/**
 * Resolve ventures by normalized slug (Acme === Acme.io),
 * substring name, and description / transcript overlap — never spin duplicates.
 */

export type VentureRecord = {
  id: string
  name: string
  description?: string | null
  priority?: string
  stage?: string
  pitchCount?: number
}

export function normalizeVentureSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\.(io|com|app|ai|co|uk|org)$/i, '')
    .replace(/[^a-z0-9]+/g, '')
}

const FOUNDER_RESEARCH_RE =
  /\b(founder\s*research|founderresearch|startup validation|patent trend|validate (your |a )?market|marketplace validation)\b/i

function significantTokens(text: string): Set<string> {
  const stop = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'your', 'from', 'into', 'help', 'platform', 'app', 'service'])
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !stop.has(w)),
  )
}

function descriptionOverlap(a: string, b: string): number {
  const ta = significantTokens(a)
  const tb = significantTokens(b)
  if (!ta.size || !tb.size) return 0
  let shared = 0
  for (const t of ta) if (tb.has(t)) shared++
  return shared
}

function tieBreakVentures(candidates: VentureRecord[]): VentureRecord {
  return [...candidates].sort((a, b) => {
    const pc = (b.pitchCount ?? 0) - (a.pitchCount ?? 0)
    if (pc !== 0) return pc
    const stageRank = (s?: string) => (s === 'validation' || s === 'mvp' || s === 'growth' ? 2 : s === 'idea' ? 0 : 1)
    const sr = stageRank(b.stage) - stageRank(a.stage)
    if (sr !== 0) return sr
    if (a.priority === 'focus' && b.priority !== 'focus') return -1
    if (b.priority === 'focus' && a.priority !== 'focus') return 1
    return b.name.length - a.name.length
  })[0]
}

export function resolveVenture(
  ventures: VentureRecord[],
  opts: {
    query?: string
    name?: string
    description?: string
    contextText?: string
    preferFocus?: boolean
  },
): { match: VentureRecord | null; candidates: VentureRecord[] } {
  if (!ventures.length) return { match: null, candidates: [] }

  const q = (opts.query || opts.name || '').trim()
  const context = [opts.description, opts.contextText].filter(Boolean).join(' ').trim()
  const qSlug = q ? normalizeVentureSlug(q) : ''

  type Scored = { v: VentureRecord; score: number }
  const scored: Scored[] = []

  for (const v of ventures) {
    let score = 0
    const vSlug = normalizeVentureSlug(v.name)
    const vn = v.name.toLowerCase()
    const ql = q.toLowerCase()

    if (qSlug) {
      if (vSlug === qSlug) score = 100
      else if (vSlug.includes(qSlug) || qSlug.includes(vSlug)) score = Math.max(score, 92)
      else if (vn === ql) score = 100
      else if (vn.includes(ql) || ql.includes(vn)) score = Math.max(score, 85)
    }

    const vDesc = (v.description || '').trim()
    if (context.length > 15 && vDesc.length > 10) {
      const overlap = descriptionOverlap(context, vDesc)
      if (overlap >= 4) score = Math.max(score, 78)
      if (overlap >= 2 && qSlug && vSlug === qSlug) score = Math.max(score, 95)
      if (FOUNDER_RESEARCH_RE.test(context) && FOUNDER_RESEARCH_RE.test(vDesc)) score = Math.max(score, 90)
    }

    if (opts.preferFocus !== false && v.priority === 'focus' && score > 0) score += 3

    if (score > 0) scored.push({ v, score })
  }

  scored.sort((a, b) => b.score - a.score)

  if (!scored.length) {
    if (!q && opts.preferFocus !== false) {
      const focus = ventures.find(v => v.priority === 'focus')
      if (focus) return { match: focus, candidates: [focus] }
    }
    return { match: null, candidates: [] }
  }

  const top = scored[0]
  const strong = scored.filter(s => s.score >= Math.max(70, top.score - 8))

  if (strong.length === 1 && top.score >= 70) {
    return { match: top.v, candidates: [top.v] }
  }

  // Same slug family (e.g. Acme vs Acme.io) — pick canonical venture
  if (qSlug && strong.length > 1) {
    const sameSlug = strong.filter(s => {
      const sSlug = normalizeVentureSlug(s.v.name)
      return sSlug === qSlug || sSlug.includes(qSlug) || qSlug.includes(sSlug)
    })
    if (sameSlug.length >= 1) {
      const picked = tieBreakVentures(sameSlug.map(s => s.v))
      return { match: picked, candidates: sameSlug.map(s => s.v) }
    }
  }

  if (top.score >= 88 && strong.length === 1) return { match: top.v, candidates: [top.v] }

  const candidates = strong.map(s => s.v)
  return { match: candidates.length === 1 ? candidates[0] : null, candidates }
}

/** Find existing venture for a proposed name + description (brain dump / create_business). */
export function findExistingVenture(
  ventures: VentureRecord[],
  name: string,
  description?: string,
): VentureRecord | null {
  const { match } = resolveVenture(ventures, { name, description, contextText: description })
  return match
}
