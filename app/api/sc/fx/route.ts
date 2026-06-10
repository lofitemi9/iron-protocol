import { NextResponse } from 'next/server'
import { getCurrentUserId } from '@/lib/auth'

// ── Server-side cache: 1 hour per base currency ──────────────────────────────
const cache: Map<string, { data: FxPayload; ts: number }> = new Map()

function isFresh(key: string, ttlMs: number) {
  const e = cache.get(key)
  return !!e && Date.now() - e.ts < ttlMs
}
function getCached(key: string): FxPayload | null {
  return (cache.get(key)?.data as FxPayload) ?? null
}
function setCache(key: string, data: FxPayload) {
  cache.set(key, { data, ts: Date.now() })
}

const FX_TTL_MS = 60 * 60 * 1000 // 1 hour

const ALLOWED_BASES = new Set(['USD', 'CAD', 'GBP', 'EUR'])

interface FrankfurterResponse {
  amount: number
  base: string
  date: string
  rates: Record<string, number>
}

interface FxPayload {
  base: string
  date: string
  rates: Record<string, number>
  fetchedAt: string
  stale?: boolean
}

/** GET /api/sc/fx?base=USD — ECB rates via Frankfurter, 1h server cache */
export async function GET(req: Request) {
  try {
    // Auth gate — same pattern as other sc routes
    await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const base = (searchParams.get('base') ?? 'USD').toUpperCase()

  if (!ALLOWED_BASES.has(base)) {
    return NextResponse.json(
      { error: `base must be one of: ${[...ALLOWED_BASES].join(', ')}` },
      { status: 400 },
    )
  }

  const cacheKey = `fx:${base}`

  // Fresh cache hit
  if (isFresh(cacheKey, FX_TTL_MS)) {
    return NextResponse.json(getCached(cacheKey))
  }

  // Attempt upstream fetch
  try {
    const res = await fetch(
      `https://api.frankfurter.app/latest?from=${base}`,
      { signal: AbortSignal.timeout(8000) },
    )

    if (!res.ok) {
      throw new Error(`Frankfurter responded ${res.status}`)
    }

    const json = (await res.json()) as FrankfurterResponse

    const payload: FxPayload = {
      base: json.base,
      date: json.date,
      rates: json.rates,
      fetchedAt: new Date().toISOString(),
    }

    setCache(cacheKey, payload)
    return NextResponse.json(payload)
  } catch (err) {
    console.error('[sc/fx] upstream fetch failed', base, err)

    // Stale-cache fallback
    const stale = getCached(cacheKey)
    if (stale) {
      return NextResponse.json({ ...stale, stale: true })
    }

    return NextResponse.json({ error: 'rates_unavailable' }, { status: 503 })
  }
}
