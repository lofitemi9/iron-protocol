import { NextResponse } from 'next/server'

const cache: Map<string, { data: unknown; ts: number }> = new Map()

function isFresh(key: string, ttlMs: number) {
  const e = cache.get(key)
  return !!e && Date.now() - e.ts < ttlMs
}
function getCached(key: string) { return cache.get(key)?.data ?? null }
function setCache(key: string, data: unknown) { cache.set(key, { data, ts: Date.now() }) }

// Browser-ish UA so Cboe CDN doesn't reject us
const CBOE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json',
  'Accept-Language': 'en-US,en;q=0.9',
}

// Map Yahoo-style symbols to Cboe symbols.
// Indices use underscore prefix; stocks/ETFs are uppercase with '-' → '.'.
// ^IXIC → _NDX: Cboe has no live Composite (_COMP is stale from 2021).
const YAHOO_TO_CBOE: Record<string, string> = {
  '^GSPC': '_SPX',
  '^IXIC': '_NDX',
  '^DJI':  '_DJI',
  '^RUT':  '_RUT',
  '^VIX':  '_VIX',
}

function toCboeSymbol(yahooSym: string): string {
  if (YAHOO_TO_CBOE[yahooSym]) return YAHOO_TO_CBOE[yahooSym]
  return yahooSym.toUpperCase().replace(/-/g, '.')
}

const INDEX_META: Record<string, { name: string; short: string }> = {
  '^GSPC': { name: 'S&P 500',       short: 'S&P 500'     },
  '^IXIC': { name: 'Nasdaq 100',    short: 'NASDAQ 100'  }, // _COMP stale; using _NDX
  '^DJI':  { name: 'Dow Jones',     short: 'Dow'         },
  '^RUT':  { name: 'Russell 2000',  short: 'Russell'     },
  '^VIX':  { name: 'CBOE Volatility', short: 'VIX'       },
}

// Cboe datetimes (intraday) are US/Eastern wall-clock times with no tz suffix.
// Railway server runs UTC, so Date.parse("2026-06-10T09:31:00") would treat it as UTC.
// We append an Eastern offset so ms values reflect the correct absolute time,
// keeping chart labels (rendered client-side with timeZone: 'America/New_York') sane.
// Rough DST rule: months 4–10 (Apr–Oct) are EDT (-04:00), else EST (-05:00).
function easternOffset(isoNoTz: string): string {
  const month = parseInt(isoNoTz.slice(5, 7), 10) // 1-12
  return month >= 4 && month <= 10 ? '-04:00' : '-05:00'
}

function intradayMs(datetime: string): number {
  return Date.parse(datetime + easternOffset(datetime))
}

// For daily historical bars Cboe uses "YYYY-MM-DD" date strings.
// We treat each bar as market-close time (16:00 ET).
function dailyMs(date: string): number {
  const month = parseInt(date.slice(5, 7), 10)
  const offset = month >= 4 && month <= 10 ? '-04:00' : '-05:00'
  return Date.parse(date + 'T16:00:00' + offset)
}

// ── Cboe quote fetch (used by both quotes branch and chart branch for previousClose) ──
interface CboeQuoteData {
  symbol: string
  security_type: string
  current_price: number
  price_change: number
  price_change_percent: number
  prev_day_close: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

async function fetchCboeQuoteRaw(cboeSymbol: string): Promise<CboeQuoteData | null> {
  try {
    const url = `https://cdn.cboe.com/api/global/delayed_quotes/quotes/${encodeURIComponent(cboeSymbol)}.json`
    const res = await fetch(url, { headers: CBOE_HEADERS, signal: AbortSignal.timeout(8000) })
    if (!res.ok) return null
    const contentType = res.headers.get('content-type') ?? ''
    // Cboe returns S3 AccessDenied XML for unknown symbols
    if (!contentType.includes('json')) return null
    const json = await res.json() as { data: CboeQuoteData }
    if (!json?.data) return null
    return json.data
  } catch (err) {
    console.error('[market-data cboe quote raw]', cboeSymbol, err)
    return null
  }
}

// ── Per-symbol quote fetch with micro-cache (key: q1:{yahooSymbol}) ──
async function fetchChartQuote(yahooSymbol: string) {
  const microKey = `q1:${yahooSymbol}`
  if (isFresh(microKey, 60_000)) return getCached(microKey)

  const cboeSymbol = toCboeSymbol(yahooSymbol)
  const raw = await fetchCboeQuoteRaw(cboeSymbol)
  if (!raw) return null

  const data = {
    symbol:        yahooSymbol,
    name:          INDEX_META[yahooSymbol]?.name  ?? yahooSymbol,
    short:         INDEX_META[yahooSymbol]?.short ?? yahooSymbol,
    price:         raw.current_price,
    change:        raw.price_change,
    changePct:     raw.price_change_percent,
    previousClose: raw.prev_day_close,
    open:          raw.open,
    dayHigh:       raw.high,
    dayLow:        raw.low,
    volume:        raw.volume,
    avgVolume:     null,
    marketCap:     null,
    week52High:    null,
    week52Low:     null,
    pe:            null,
    forwardPe:     null,
    marketState:   'REGULAR',
    prePrice:      null, preChange: null, preChangePct: null,
    postPrice:     null, postChange: null, postChangePct: null,
  }

  setCache(microKey, data)
  return data
}

// GET /api/sc/market-data?type=quotes[&symbols=^GSPC,^IXIC,...]
// GET /api/sc/market-data?type=chart&symbol=^GSPC&range=1d
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const type = searchParams.get('type') ?? 'quotes'

  /* ── Quotes (Cboe delayed_quotes/quotes per-symbol, 60s micro-cache) ── */
  if (type === 'quotes') {
    const symbolParam = searchParams.get('symbols')
    const symbols = (symbolParam
      ? symbolParam.split(',').map(s => s.trim())
      : Object.keys(INDEX_META)
    ).slice(0, 12)

    const cacheKey = `quotes:${symbols.join(',')}`
    if (isFresh(cacheKey, 60_000)) return NextResponse.json(getCached(cacheKey))

    const results = await Promise.all(symbols.map(s => fetchChartQuote(s)))
    const quotes = results.filter(Boolean)

    if (quotes.length === 0) {
      return NextResponse.json({ quotes: [], error: 'Quote source unavailable', timestamp: new Date().toISOString() })
    }

    const data = { quotes, timestamp: new Date().toISOString() }
    setCache(cacheKey, data)
    return NextResponse.json(data)
  }

  /* ── Chart (Cboe intraday + historical) ─────────────────────────────── */
  if (type === 'chart') {
    const yahooSymbol = (searchParams.get('symbol') ?? '^GSPC').trim()
    const range       = searchParams.get('range') ?? '1d'
    const ttl         = range === '1d' ? 60_000 : 300_000
    const cacheKey    = `chart:${yahooSymbol}:${range}`

    if (isFresh(cacheKey, ttl)) return NextResponse.json(getCached(cacheKey))

    const cboeSymbol = toCboeSymbol(yahooSymbol)

    try {
      if (range === '1d') {
        // Intraday: minute bars for the current/last session
        const [intradayRes, quoteRaw] = await Promise.all([
          fetch(
            `https://cdn.cboe.com/api/global/delayed_quotes/charts/intraday/${encodeURIComponent(cboeSymbol)}.json`,
            { headers: CBOE_HEADERS, signal: AbortSignal.timeout(10000) }
          ),
          fetchCboeQuoteRaw(cboeSymbol),
        ])

        if (!intradayRes.ok) throw new Error(`Cboe intraday ${intradayRes.status}`)
        const intradayJson = await intradayRes.json() as {
          data: Array<{
            datetime: string
            price: { open: number; high: number; low: number; close: number }
            volume: { stock_volume: number }
          }>
        }

        const rawBars = intradayJson?.data ?? []
        const points = rawBars
          .map(bar => ({
            time:   intradayMs(bar.datetime),
            close:  bar.price.close,
            volume: bar.volume.stock_volume,
            high:   bar.price.high,
            low:    bar.price.low,
          }))
          .filter(p => p.close != null && p.close > 0)

        const previousClose = quoteRaw?.prev_day_close ?? null
        const currentPrice  = points.at(-1)?.close ?? quoteRaw?.current_price ?? null

        const data = {
          symbol:        yahooSymbol,
          range,
          previousClose,
          currentPrice,
          currency:      'USD',
          exchangeName:  'Cboe',
          points,
          timestamp:     new Date().toISOString(),
        }
        setCache(cacheKey, data)
        return NextResponse.json(data)

      } else {
        // Daily ranges: historical endpoint (strings, parseFloat)
        // Slice counts: 5d→5, 1mo→22, 3mo→66, 1y→252 trading days
        const sliceMap: Record<string, number> = {
          '5d': 5, '1mo': 22, '3mo': 66, '1y': 252,
        }
        const n = sliceMap[range] ?? 22

        const histRes = await fetch(
          `https://cdn.cboe.com/api/global/delayed_quotes/charts/historical/${encodeURIComponent(cboeSymbol)}.json`,
          { headers: CBOE_HEADERS, signal: AbortSignal.timeout(10000) }
        )
        if (!histRes.ok) throw new Error(`Cboe historical ${histRes.status}`)
        const histJson = await histRes.json() as {
          data: Array<{ date: string; open: string; high: string; low: string; close: string; volume: string }>
        }

        const allBars = histJson?.data ?? []
        // Slice last n+1 entries: index [-(n+1)] is previousClose, [-(n)..-1] are the window
        const sliceStart = Math.max(0, allBars.length - (n + 1))
        const sliced     = allBars.slice(sliceStart)

        // previousClose = entry immediately before the window (index 0 of sliced, if sliced > n)
        const prevEntry      = sliced.length > n ? sliced[0] : null
        const windowBars     = sliced.length > n ? sliced.slice(1) : sliced
        const previousClose  = prevEntry ? parseFloat(prevEntry.close) : null

        const points = windowBars
          .map(bar => ({
            time:   dailyMs(bar.date),
            close:  parseFloat(bar.close),
            volume: parseFloat(bar.volume),
            high:   parseFloat(bar.high),
            low:    parseFloat(bar.low),
          }))
          .filter(p => p.close > 0)

        const currentPrice = points.at(-1)?.close ?? null

        const data = {
          symbol:        yahooSymbol,
          range,
          previousClose,
          currentPrice,
          currency:      'USD',
          exchangeName:  'Cboe',
          points,
          timestamp:     new Date().toISOString(),
        }
        setCache(cacheKey, data)
        return NextResponse.json(data)
      }

    } catch (err) {
      console.error('[market-data chart]', err)
      return NextResponse.json({ points: [], error: 'Failed to fetch chart', timestamp: new Date().toISOString() })
    }
  }

  /* ── News (US-focused RSS) ───────────────────────────────────────────── */
  if (type === 'news') {
    const cacheKey = 'news:us'
    if (isFresh(cacheKey, 300_000)) return NextResponse.json(getCached(cacheKey))

    const rssSources = [
      'https://news.google.com/rss/search?q=US+stock+market+financial+advisor+investing+federal+reserve&hl=en-US&gl=US&ceid=US:en',
      'https://feeds.marketwatch.com/marketwatch/topstories/',
    ]

    const headlines: string[] = []
    for (const url of rssSources) {
      try {
        const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000) })
        const xml = await r.text()
        const re = /<item>([\s\S]*?)<\/item>/g
        let m
        while ((m = re.exec(xml)) !== null && headlines.length < 12) {
          const raw =
            m[1]!.match(/<title><!\[CDATA\[(.*?)\]\]><\/title>/)?.[1] ??
            m[1]!.match(/<title>(.*?)<\/title>/)?.[1] ?? ''
          const title = raw.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
          if (title && !title.toLowerCase().includes('google') && !headlines.includes(title)) {
            headlines.push(title)
          }
        }
      } catch { /* skip failed source */ }
    }

    const data = { headlines: headlines.slice(0, 10), timestamp: new Date().toISOString() }
    setCache(cacheKey, data)
    return NextResponse.json(data)
  }

  return NextResponse.json({ error: 'Invalid type' }, { status: 400 })
}
