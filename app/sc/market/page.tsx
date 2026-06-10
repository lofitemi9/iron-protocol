'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, ReferenceLine, BarChart, Bar,
} from 'recharts'
import {
  TrendingUp, TrendingDown, RefreshCw, Search, Plus, X,
  Activity, Loader2, ExternalLink, Sparkles, BookOpen,
  Clock, Wifi, WifiOff, ChevronDown, BarChart2,
} from 'lucide-react'
import { motion } from 'framer-motion'
import { SC as C, useScChartColors } from '@/lib/sc-theme'

// ── Types ─────────────────────────────────────────────────────────────────────

type Quote = {
  symbol: string; name: string; short: string
  price: number; change: number; changePct: number
  previousClose: number; open: number; dayHigh: number; dayLow: number
  volume: number; avgVolume: number; marketCap: number
  week52High: number; week52Low: number; pe: number | null; forwardPe: number | null
  marketState: string
  prePrice?: number; preChange?: number; preChangePct?: number
  postPrice?: number; postChange?: number; postChangePct?: number
}

type ChartPoint = { time: number; close: number | null; volume: number | null; high?: number | null; low?: number | null }

type ChartData = {
  symbol: string; range: string; previousClose: number; currentPrice: number
  currency: string; points: ChartPoint[]
}

type Tab = 'markets' | 'watchlist' | 'news' | 'education'

const RANGES = ['1d', '5d', '1mo', '3mo', '1y'] as const
type Range = typeof RANGES[number]

const RANGE_LABELS: Record<Range, string> = { '1d': '1D', '5d': '5D', '1mo': '1M', '3mo': '3M', '1y': '1Y' }

const INDICES = ['^GSPC', '^IXIC', '^DJI', '^RUT', '^VIX']

const US_WATCHLIST_DEFAULTS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'BRK-B', 'JPM', 'VOO']

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmt(n: number | null | undefined, decimals = 2) {
  if (n == null) return '—'
  return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

function fmtPrice(n: number | null | undefined, prefix = '$') {
  if (n == null) return '—'
  return `${prefix}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtVolume(n: number | null | undefined) {
  if (n == null) return '—'
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return n.toString()
}

function fmtMktCap(n: number | null | undefined) {
  if (n == null) return '—'
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`
  return `$${n.toLocaleString()}`
}

function fmtChartTime(ts: number, range: Range) {
  const d = new Date(ts)
  if (range === '1d') return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })
  if (range === '5d') return d.toLocaleDateString('en-US', { weekday: 'short', hour: 'numeric', timeZone: 'America/New_York' })
  if (range === '1mo') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function getMarketStatus(): { label: string; color: string; open: boolean } {
  const now = new Date()
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }))
  const h = et.getHours(), m = et.getMinutes()
  const day = et.getDay()
  const mins = h * 60 + m
  if (day === 0 || day === 6) return { label: 'Weekend', color: C.textDim, open: false }
  if (mins >= 570 && mins < 960) return { label: 'Market Open', color: C.green, open: true }  // 9:30–16:00
  if (mins >= 240 && mins < 570) return { label: 'Pre-Market', color: C.amber, open: false }   // 4:00–9:30
  if (mins >= 960 && mins < 1200) return { label: 'After-Hours', color: C.amber, open: false } // 16:00–20:00
  return { label: 'Market Closed', color: C.textDim, open: false }
}

function isPositiveSymbol(symbol: string, changePct: number) {
  if (symbol === '^VIX') return changePct < 0 // VIX up = market down = "bad"
  return changePct >= 0
}

function loadWatchlist(): string[] {
  try {
    const s = localStorage.getItem('sc-watchlist-v2')
    return s ? (JSON.parse(s) as string[]) : US_WATCHLIST_DEFAULTS
  } catch { return US_WATCHLIST_DEFAULTS }
}
function saveWatchlist(list: string[]) {
  try { localStorage.setItem('sc-watchlist-v2', JSON.stringify(list)) } catch {}
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function MarketStatusBadge() {
  const status = getMarketStatus()
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full" style={{ background: 'rgba(255,255,255,0.04)', border: `1px solid ${C.border}` }}>
      <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: status.color }} />
      <span className="text-[10px] font-bold tracking-wider" style={{ color: status.color }}>{status.label}</span>
    </div>
  )
}

function IndexCard({ q, selected, onClick, index = 0 }: { q: Quote; selected: boolean; onClick: () => void; index?: number }) {
  const positive = isPositiveSymbol(q.symbol, q.changePct)
  const dataColor = positive ? C.green : C.red
  const ms = q.marketState ?? 'REGULAR'
  const isExtended = ms === 'PRE' || ms === 'POST'
  const extPrice = ms === 'PRE' ? q.prePrice : q.postPrice
  const extPct = ms === 'PRE' ? q.preChangePct : q.postChangePct

  return (
    <motion.button
      onClick={onClick}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.3 }}
      whileHover={{ y: -3, scale: 1.01 }}
      className="relative flex flex-col gap-2 p-4 rounded-2xl text-left"
      style={{
        background: selected ? 'rgba(201,168,76,0.07)' : C.surface,
        border: `1px solid ${selected ? C.border : 'rgba(201,168,76,0.08)'}`,
        boxShadow: selected ? `0 0 20px rgba(201,168,76,0.08)` : 'none',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: C.goldDim }}>{q.short}</p>
          <p className="text-xs mt-0.5" style={{ color: C.textDim }}>{q.name}</p>
        </div>
        {isExtended && extPct != null && (
          <span className="text-[9px] px-1.5 py-0.5 rounded-full font-bold" style={{ background: 'rgba(251,191,36,0.1)', color: C.amber }}>
            {ms}
          </span>
        )}
      </div>
      <div>
        <p className="text-2xl font-bold tabular-nums" style={{ color: C.text }}>
          {q.symbol === '^VIX' ? fmt(q.price) : fmtPrice(q.price, '')}
        </p>
        <div className="flex items-center gap-1.5 mt-0.5">
          {positive ? <TrendingUp size={11} style={{ color: dataColor }} /> : <TrendingDown size={11} style={{ color: dataColor }} />}
          <span className="text-xs font-semibold tabular-nums" style={{ color: dataColor }}>
            {q.changePct >= 0 ? '+' : ''}{fmt(q.changePct)}%
          </span>
          <span className="text-[11px] tabular-nums" style={{ color: C.textDim }}>
            ({q.change >= 0 ? '+' : ''}{fmt(q.change)})
          </span>
        </div>
        {isExtended && extPrice != null && (
          <p className="text-[10px] mt-1 tabular-nums" style={{ color: C.amber }}>
            {ms === 'PRE' ? 'Pre' : 'Post'}-mkt {fmtPrice(extPrice, '')}
            {extPct != null && ` (${extPct >= 0 ? '+' : ''}${fmt(extPct)}%)`}
          </p>
        )}
      </div>
    </motion.button>
  )
}

function CustomChartTooltip({ active, payload, range }: { active?: boolean; payload?: { payload: ChartPoint }[]; range: Range }) {
  if (!active || !payload?.length || !payload[0]?.payload) return null
  const d = payload[0].payload
  return (
    <div className="px-3 py-2 rounded-xl text-sm" style={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, boxShadow: '0 4px 24px rgba(0,0,0,0.5)' }}>
      <p className="text-[10px] mb-1" style={{ color: C.textDim }}>{fmtChartTime(d.time, range)}</p>
      <p className="font-bold tabular-nums" style={{ color: C.text }}>${fmt(d.close as number)}</p>
      {d.volume && <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>Vol: {fmtVolume(d.volume)}</p>}
    </div>
  )
}

function QuoteDetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1.5" style={{ borderBottom: `1px solid ${C.borderDim}` }}>
      <span className="text-xs" style={{ color: C.textDim }}>{label}</span>
      <span className="text-xs font-medium tabular-nums" style={{ color: C.text }}>{value}</span>
    </div>
  )
}

// ── Main Component ─────────────────────────────────────────────────────────────

export default function MarketPage() {
  const [tab, setTab] = useState<Tab>('markets')
  const [indices, setIndices] = useState<Quote[]>([])
  const [indicesError, setIndicesError] = useState(false)
  const [loadingIndices, setLoadingIndices] = useState(true)
  const [selectedSymbol, setSelectedSymbol] = useState('^GSPC')
  const [selectedRange, setSelectedRange] = useState<Range>('1d')
  const [chartData, setChartData] = useState<ChartData | null>(null)
  const [loadingChart, setLoadingChart] = useState(false)
  const [refreshIn, setRefreshIn] = useState(60)
  const [watchlist, setWatchlist] = useState<string[]>([])
  const [watchlistQuotes, setWatchlistQuotes] = useState<Quote[]>([])
  const [watchlistError, setWatchlistError] = useState(false)
  const [loadingWatchlist, setLoadingWatchlist] = useState(false)
  const [addTicker, setAddTicker] = useState('')
  const [addError, setAddError] = useState('')
  const [newsHeadlines, setNewsHeadlines] = useState<string[]>([])
  const [newsItems, setNewsItems] = useState<{ headline: string; plainSummary: string; whyItMatters: string }[]>([])
  const [showRawHeadlines, setShowRawHeadlines] = useState(false)
  const [loadingNews, setLoadingNews] = useState(false)
  const [topic, setTopic] = useState('')
  const [eduRecs, setEduRecs] = useState('')
  const [loadingEdu, setLoadingEdu] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // Kept fresh for the auto-refresh interval, which is created once and would
  // otherwise close over the initial tab/empty watchlist (stale closure).
  const tabRef = useRef(tab)
  const watchlistRef = useRef(watchlist)
  const chartSeqRef = useRef(0)

  // ── Fetch indices ────────────────────────────────────────────────────────
  const fetchIndices = useCallback(async () => {
    setIndicesError(false)
    try {
      const res = await fetch('/api/sc/market-data?type=quotes')
      const data = await res.json() as { quotes: Quote[]; error?: string }
      if (data.quotes?.length) {
        setIndices(data.quotes)
      } else {
        setIndicesError(true)
      }
    } catch {
      setIndicesError(true)
    } finally {
      setLoadingIndices(false)
    }
  }, [])

  // ── Fetch chart ──────────────────────────────────────────────────────────
  const fetchChart = useCallback(async (symbol: string, range: Range) => {
    const seq = ++chartSeqRef.current
    setLoadingChart(true)
    try {
      const res = await fetch(`/api/sc/market-data?type=chart&symbol=${encodeURIComponent(symbol)}&range=${range}`)
      const data = await res.json() as ChartData
      // Ignore out-of-order responses — only the latest symbol/range applies.
      if (seq !== chartSeqRef.current) return
      if (data.points?.length) setChartData(data)
    } finally {
      if (seq === chartSeqRef.current) setLoadingChart(false)
    }
  }, [])

  // ── Fetch watchlist quotes ───────────────────────────────────────────────
  const fetchWatchlistQuotes = useCallback(async (syms: string[]) => {
    if (!syms.length) return
    setWatchlistError(false)
    setLoadingWatchlist(true)
    try {
      const res = await fetch(`/api/sc/market-data?type=quotes&symbols=${syms.join(',')}`)
      const data = await res.json() as { quotes: Quote[]; error?: string }
      if (data.quotes?.length) {
        setWatchlistQuotes(data.quotes)
      } else {
        setWatchlistError(true)
      }
    } catch {
      setWatchlistError(true)
    } finally {
      setLoadingWatchlist(false)
    }
  }, [])

  // Keep refs fresh so the single-instance interval below reads current values
  useEffect(() => { tabRef.current = tab }, [tab])
  useEffect(() => { watchlistRef.current = watchlist }, [watchlist])

  // ── Auto-refresh timer ───────────────────────────────────────────────────
  useEffect(() => {
    const wl = loadWatchlist()
    setWatchlist(wl)
    fetchIndices()
    fetchChart('^GSPC', '1d')
    fetchWatchlistQuotes(wl)

    timerRef.current = setInterval(() => {
      setRefreshIn(prev => {
        if (prev <= 1) {
          fetchIndices()
          // Read refs, not the stale captured tab/watchlist from mount.
          if (tabRef.current === 'watchlist') fetchWatchlistQuotes(watchlistRef.current)
          return 60
        }
        return prev - 1
      })
    }, 1000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fetchChart(selectedSymbol, selectedRange)
  }, [selectedSymbol, selectedRange, fetchChart])

  // ── Watchlist management ─────────────────────────────────────────────────
  const addToWatchlist = async () => {
    const sym = addTicker.toUpperCase().trim()
    if (!sym) return
    if (watchlist.includes(sym)) { setAddError('Already in watchlist'); return }
    setAddError('')
    // Validate by fetching quote
    const res = await fetch(`/api/sc/market-data?type=quotes&symbols=${sym}`)
    const data = await res.json() as { quotes: Quote[] }
    if (!data.quotes?.length || !data.quotes[0]?.price) {
      setAddError('Symbol not found')
      return
    }
    const next = [...watchlist, sym]
    setWatchlist(next)
    saveWatchlist(next)
    setWatchlistQuotes(prev => [...prev, ...data.quotes])
    setAddTicker('')
  }

  const removeFromWatchlist = (sym: string) => {
    const next = watchlist.filter(s => s !== sym)
    setWatchlist(next)
    saveWatchlist(next)
    setWatchlistQuotes(prev => prev.filter(q => q.symbol !== sym))
  }

  // ── News ─────────────────────────────────────────────────────────────────
  const fetchNews = useCallback(async () => {
    setLoadingNews(true)
    try {
      const newsRes = await fetch('/api/sc/market-data?type=news')
      const newsData = await newsRes.json() as { headlines: string[] }
      const headlines = newsData.headlines ?? []
      setNewsHeadlines(headlines)
      if (headlines.length) {
        const aiRes = await fetch('/api/sc/market', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ headlines, mode: 'us-advisor' }),
        })
        const aiData = await aiRes.json() as { items?: { headline: string; plainSummary: string; whyItMatters: string }[] }
        setNewsItems(aiData.items ?? [])
      }
    } finally {
      setLoadingNews(false)
    }
  }, [])

  // ── Education ────────────────────────────────────────────────────────────
  const fetchEdu = useCallback(async () => {
    if (!topic.trim()) return
    setLoadingEdu(true)
    try {
      const res = await fetch('/api/sc/market', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, mode: 'us' }),
      })
      const data = await res.json() as { recommendations: string }
      setEduRecs(data.recommendations ?? '')
    } finally {
      setLoadingEdu(false)
    }
  }, [topic])

  // ── Chart helpers ────────────────────────────────────────────────────────
  const K = useScChartColors()  // resolved values — SVG attrs don't take var()
  const chartPoints = chartData?.points ?? []
  const firstClose = chartPoints.find(p => p.close)?.close ?? 0
  const lastClose  = chartPoints.length ? (chartPoints[chartPoints.length - 1]?.close ?? 0) : 0
  const chartUp    = lastClose >= (chartData?.previousClose ?? firstClose)
  const chartColor = chartUp ? K.green : K.red
  const prevClose  = chartData?.previousClose

  const yDomain = chartPoints.length
    ? (() => {
        const vals = chartPoints.map(p => p.close).filter(Boolean) as number[]
        const mn = Math.min(...vals)
        const mx = Math.max(...vals)
        const pad = (mx - mn) * 0.1
        return [mn - pad, mx + pad] as [number, number]
      })()
    : ['auto', 'auto'] as const

  const selectedQuote = indices.find(q => q.symbol === selectedSymbol)
    ?? watchlistQuotes.find(q => q.symbol === selectedSymbol)

  // ── Edu recs parser ──────────────────────────────────────────────────────
  function parseEduRecs(text: string) {
    type Rec = { channel: string; title: string; search: string; why: string }
    const extract = (channel: string, body: string): Rec | null => {
      const ch = channel.trim()
      if (!ch) return null
      const title  = body.match(/Title:\s*(.+)/)?.[1]?.trim() ?? ''
      const search = body.match(/Search:\s*(https?:\/\/\S+)/)?.[1]?.trim() ?? ''
      const why    = body.match(/Why:\s*(.+)/)?.[1]?.trim() ?? ''
      return { channel: ch, title, search, why }
    }

    // New format: each block starts with a "CHANNEL: <name>" line.
    const newBlocks: Rec[] = []
    const segments = text.split(/^CHANNEL:\s*/m)
    for (let i = 1; i < segments.length; i++) {
      const seg = segments[i] ?? ''
      const nl  = seg.indexOf('\n')
      const channel = (nl === -1 ? seg : seg.slice(0, nl)).trim()
      const body    = nl === -1 ? '' : seg.slice(nl + 1)
      const rec = extract(channel, body)
      if (rec) newBlocks.push(rec)
    }
    if (newBlocks.length) return newBlocks

    // Fallback for old cached/stored `**Channel**` responses.
    const blocks: Rec[] = []
    const parts = text.split(/\*\*(.+?)\*\*/)
    for (let i = 1; i < parts.length; i += 2) {
      const rec = extract(parts[i] ?? '', parts[i + 1] ?? '')
      if (rec) blocks.push(rec)
    }
    return blocks
  }
  const parsedRecs = eduRecs ? parseEduRecs(eduRecs) : []

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen p-4 md:p-6 space-y-5 sc-page">

      {/* ── Header ───────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Activity size={20} style={{ color: C.gold }} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: C.text }}>Markets</h1>
            <p className="text-xs mt-0.5" style={{ color: C.textDim }}>US Equities · Live Market Intelligence · California</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <MarketStatusBadge />
          <div className="flex items-center gap-1.5 text-[10px]" style={{ color: C.textDim }}>
            <Clock size={10} />
            Refresh in {refreshIn}s
          </div>
        </div>
      </div>

      {/* ── Tabs ─────────────────────────────────────────────────────── */}
      <div className="flex gap-1 p-1 rounded-xl w-fit" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        {(['markets', 'watchlist', 'news', 'education'] as Tab[]).map(t => (
          <button
            key={t}
            onClick={() => {
              setTab(t)
              if (t === 'watchlist' && watchlist.length) fetchWatchlistQuotes(watchlist)
              if (t === 'news' && !newsHeadlines.length) fetchNews()
            }}
            className="px-4 py-2 rounded-lg text-xs font-bold tracking-wider uppercase transition-all"
            style={{
              background: tab === t ? C.goldFaint : 'transparent',
              border: tab === t ? `1px solid ${C.border}` : '1px solid transparent',
              color: tab === t ? C.gold : C.textDim,
            }}
          >
            {t === 'markets' ? 'Markets' : t === 'watchlist' ? 'Watchlist' : t === 'news' ? 'News' : 'Education'}
          </button>
        ))}
      </div>

      {/* ════════════════════════════════════════════════════════════════
          MARKETS TAB
      ════════════════════════════════════════════════════════════════ */}
      {tab === 'markets' && (
        <div className="space-y-5">

          {/* Index Cards */}
          {loadingIndices ? (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {INDICES.map(s => (
                <div key={s} className="rounded-2xl p-4 animate-pulse" style={{ background: C.surface, height: '108px', border: `1px solid ${C.border}` }} />
              ))}
            </div>
          ) : indicesError ? (
            <div className="rounded-2xl p-8 flex flex-col items-center gap-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <WifiOff size={20} style={{ color: C.textDim }} />
              <p className="text-sm" style={{ color: C.textDim }}>Market data is temporarily unavailable.</p>
              <button
                onClick={() => { setLoadingIndices(true); fetchIndices() }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold hover:opacity-80 transition-all"
                style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
              >
                <RefreshCw size={11} />
                Retry
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {indices.map((q, i) => (
                <IndexCard
                  key={q.symbol}
                  q={q}
                  index={i}
                  selected={selectedSymbol === q.symbol}
                  onClick={() => setSelectedSymbol(q.symbol)}
                />
              ))}
            </div>
          )}

          {/* Chart Section */}
          <div className="rounded-2xl p-5 space-y-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>

            {/* Chart header: symbol selector + range */}
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                {selectedQuote ? (
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-bold" style={{ color: C.text }}>{selectedQuote.short}</span>
                      <span className="text-sm" style={{ color: C.textDim }}>{selectedQuote.name}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-2xl font-bold tabular-nums" style={{ color: C.text }}>
                        {fmtPrice(selectedQuote.price, selectedQuote.symbol === '^VIX' ? '' : '$')}
                      </span>
                      <span className="text-sm font-semibold tabular-nums" style={{ color: isPositiveSymbol(selectedQuote.symbol, selectedQuote.changePct) ? C.green : C.red }}>
                        {selectedQuote.changePct >= 0 ? '+' : ''}{fmt(selectedQuote.changePct)}%
                      </span>
                    </div>
                  </div>
                ) : (
                  <span className="text-sm font-bold" style={{ color: C.text }}>{selectedSymbol}</span>
                )}
              </div>

              {/* Range buttons */}
              <div className="flex gap-1 p-1 rounded-xl" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
                {RANGES.map(r => (
                  <button
                    key={r}
                    onClick={() => setSelectedRange(r)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                    style={{
                      background: selectedRange === r ? C.goldFaint : 'transparent',
                      color: selectedRange === r ? C.gold : C.textDim,
                      border: selectedRange === r ? `1px solid ${C.border}` : '1px solid transparent',
                    }}
                  >
                    {RANGE_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>

            {/* Chart */}
            <div style={{ height: 280, position: 'relative' }}>
              {loadingChart && (
                <div className="absolute inset-0 flex items-center justify-center rounded-xl" style={{ background: 'rgba(6,9,20,0.5)', zIndex: 10 }}>
                  <Loader2 size={20} className="animate-spin" style={{ color: C.goldDim }} />
                </div>
              )}
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartPoints} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor={chartColor} stopOpacity={0.25} />
                      <stop offset="95%" stopColor={chartColor} stopOpacity={0}    />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
                  <XAxis
                    dataKey="time"
                    tickFormatter={ts => fmtChartTime(ts as number, selectedRange)}
                    tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.45)' }}
                    axisLine={false}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    domain={yDomain}
                    tickFormatter={v => `${fmt(v as number, 0)}`}
                    tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.45)' }}
                    axisLine={false}
                    tickLine={false}
                    width={60}
                    orientation="right"
                  />
                  <Tooltip content={<CustomChartTooltip range={selectedRange} />} />
                  {prevClose && (
                    <ReferenceLine
                      y={prevClose}
                      stroke="rgba(255,255,255,0.12)"
                      strokeDasharray="4 3"
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="close"
                    stroke={chartColor}
                    strokeWidth={1.5}
                    fill="url(#chartGrad)"
                    dot={false}
                    activeDot={{ r: 3, fill: chartColor, strokeWidth: 0 }}
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Previous close reference */}
            {prevClose && (
              <p className="text-[10px]" style={{ color: C.textDim }}>
                Prev Close: <span style={{ color: C.text }}>{fmtPrice(prevClose)}</span>
                {lastClose && prevClose && (
                  <>
                    {' · '}Change from prev close:{' '}
                    <span style={{ color: chartUp ? C.green : C.red }}>
                      {chartUp ? '+' : ''}{fmt(lastClose - prevClose)} ({chartUp ? '+' : ''}{fmt(((lastClose - prevClose) / prevClose) * 100)}%)
                    </span>
                  </>
                )}
              </p>
            )}
          </div>

          {/* Selected symbol detail card */}
          {selectedQuote && (
            <div className="rounded-2xl p-5 grid grid-cols-2 md:grid-cols-4 gap-x-8" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <div className="col-span-2 md:col-span-4 mb-3">
                <span className="text-[10px] uppercase tracking-widest font-bold" style={{ color: C.goldDim }}>
                  {selectedQuote.short} — Key Stats
                </span>
              </div>
              <div className="space-y-0.5">
                <QuoteDetailRow label="Open"       value={fmtPrice(selectedQuote.open)} />
                <QuoteDetailRow label="Day High"   value={fmtPrice(selectedQuote.dayHigh)} />
                <QuoteDetailRow label="Day Low"    value={fmtPrice(selectedQuote.dayLow)} />
              </div>
              <div className="space-y-0.5">
                <QuoteDetailRow label="52W High"   value={fmtPrice(selectedQuote.week52High)} />
                <QuoteDetailRow label="52W Low"    value={fmtPrice(selectedQuote.week52Low)} />
                <QuoteDetailRow label="Prev Close" value={fmtPrice(selectedQuote.previousClose)} />
              </div>
              <div className="space-y-0.5">
                <QuoteDetailRow label="Volume"    value={fmtVolume(selectedQuote.volume)} />
                <QuoteDetailRow label="Avg Vol"   value={fmtVolume(selectedQuote.avgVolume)} />
                <QuoteDetailRow label="Mkt Cap"   value={fmtMktCap(selectedQuote.marketCap)} />
              </div>
              <div className="space-y-0.5">
                <QuoteDetailRow label="P/E (TTM)" value={selectedQuote.pe != null ? fmt(selectedQuote.pe) : '—'} />
                <QuoteDetailRow label="Fwd P/E"   value={selectedQuote.forwardPe != null ? fmt(selectedQuote.forwardPe) : '—'} />
                <QuoteDetailRow label="Currency"  value={chartData?.currency ?? 'USD'} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          WATCHLIST TAB
      ════════════════════════════════════════════════════════════════ */}
      {tab === 'watchlist' && (
        <div className="space-y-4 max-w-3xl">
          {/* Add ticker */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: C.textDim }} />
              <input
                type="text"
                value={addTicker}
                onChange={e => { setAddTicker(e.target.value.toUpperCase()); setAddError('') }}
                onKeyDown={e => e.key === 'Enter' && addToWatchlist()}
                placeholder="Add ticker (e.g. AAPL, VOO, QQQ)"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl text-sm outline-none"
                style={{ background: C.surface, border: `1px solid ${addError ? C.red : C.border}`, color: C.text }}
              />
            </div>
            <button
              onClick={addToWatchlist}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
            >
              <Plus size={13} />
              Add
            </button>
          </div>
          {addError && <p className="text-xs" style={{ color: C.red }}>{addError}</p>}

          {/* Watchlist table */}
          {loadingWatchlist ? (
            <div className="flex items-center justify-center py-12 gap-2">
              <Loader2 size={16} className="animate-spin" style={{ color: C.goldDim }} />
              <span className="text-sm" style={{ color: C.textDim }}>Loading quotes…</span>
            </div>
          ) : watchlistError ? (
            <div className="rounded-2xl p-8 flex flex-col items-center gap-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <WifiOff size={20} style={{ color: C.textDim }} />
              <p className="text-sm" style={{ color: C.textDim }}>Market data is temporarily unavailable.</p>
              <button
                onClick={() => fetchWatchlistQuotes(watchlist)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold hover:opacity-80 transition-all"
                style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
              >
                <RefreshCw size={11} />
                Retry
              </button>
            </div>
          ) : watchlistQuotes.length ? (
            <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
              <table className="w-full">
                <thead>
                  <tr style={{ background: C.surfaceAlt, borderBottom: `1px solid ${C.border}` }}>
                    {['Symbol', 'Price', 'Change', '% Change', 'Volume', 'Mkt Cap', ''].map(h => (
                      <th key={h} className="text-left px-4 py-3 text-[10px] uppercase tracking-widest font-bold" style={{ color: C.goldDim }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {watchlistQuotes.map((q, i) => {
                    const pos = q.changePct >= 0
                    return (
                      <tr
                        key={q.symbol}
                        className="transition-colors cursor-pointer hover:bg-white/[0.02]"
                        style={{ borderBottom: i < watchlistQuotes.length - 1 ? `1px solid ${C.borderDim}` : 'none', background: C.surface }}
                        onClick={() => { setSelectedSymbol(q.symbol); setTab('markets') }}
                      >
                        <td className="px-4 py-3">
                          <p className="text-sm font-bold" style={{ color: C.text }}>{q.symbol}</p>
                          <p className="text-[10px] truncate max-w-[140px]" style={{ color: C.textDim }}>{q.name}</p>
                        </td>
                        <td className="px-4 py-3 text-sm font-semibold tabular-nums" style={{ color: C.text }}>{fmtPrice(q.price)}</td>
                        <td className="px-4 py-3 text-sm tabular-nums font-medium" style={{ color: pos ? C.green : C.red }}>
                          {q.change >= 0 ? '+' : ''}{fmt(q.change)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full tabular-nums" style={{ background: pos ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)', color: pos ? C.green : C.red }}>
                            {q.changePct >= 0 ? '+' : ''}{fmt(q.changePct)}%
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs tabular-nums" style={{ color: C.textDim }}>{fmtVolume(q.volume)}</td>
                        <td className="px-4 py-3 text-xs tabular-nums" style={{ color: C.textDim }}>{fmtMktCap(q.marketCap)}</td>
                        <td className="px-4 py-3">
                          <button
                            onClick={e => { e.stopPropagation(); removeFromWatchlist(q.symbol) }}
                            className="p-1 rounded-lg hover:bg-red-500/10 transition-colors"
                          >
                            <X size={12} style={{ color: C.textDim }} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-2xl p-12 flex flex-col items-center gap-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <Search size={24} style={{ color: C.goldDim }} />
              <p className="text-sm" style={{ color: C.textDim }}>Add tickers to track (AAPL, VOO, SPY, QQQ…)</p>
            </div>
          )}

          {watchlist.length > 0 && (
            <button
              onClick={() => fetchWatchlistQuotes(watchlist)}
              className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl transition-all hover:opacity-80"
              style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
            >
              <RefreshCw size={11} />
              Refresh quotes
            </button>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          NEWS TAB
      ════════════════════════════════════════════════════════════════ */}
      {tab === 'news' && (
        <div className="space-y-4 max-w-3xl">
          <div className="flex items-center justify-between">
            <p className="text-xs" style={{ color: C.textDim }}>US financial headlines with advisor takeaways — California market context</p>
            <button
              onClick={fetchNews}
              disabled={loadingNews}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold hover:opacity-80 transition-all disabled:opacity-40"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
            >
              {loadingNews ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}
              {loadingNews ? 'Loading…' : newsHeadlines.length ? 'Refresh' : 'Fetch News'}
            </button>
          </div>

          {loadingNews && (
            <div className="rounded-2xl p-10 flex items-center justify-center gap-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <Loader2 size={16} className="animate-spin" style={{ color: C.goldDim }} />
              <span className="text-sm" style={{ color: C.textDim }}>Fetching US market headlines…</span>
            </div>
          )}

          {!loadingNews && newsItems.length > 0 && (
            <div className="space-y-3">
              <span className="text-[10px] uppercase tracking-widest font-bold" style={{ color: C.goldDim }}>
                Top 3 Today
              </span>
              {newsItems.map((item, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.08, duration: 0.3 }}
                  whileHover={{ y: -2 }}
                  className="rounded-2xl p-5 space-y-3"
                  style={{ background: C.surface, border: `1px solid ${C.border}` }}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-sm font-bold flex-shrink-0 tabular-nums"
                      style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold leading-snug" style={{ color: C.text }}>{item.headline}</p>
                      <p className="text-xs leading-relaxed mt-1.5" style={{ color: C.textDim }}>{item.plainSummary}</p>
                    </div>
                  </div>
                  <div
                    className="rounded-xl px-3.5 py-2.5"
                    style={{ background: C.goldFaint, borderLeft: `2px solid ${C.gold}` }}
                  >
                    <p className="text-[9px] font-bold tracking-[0.18em] uppercase mb-1" style={{ color: C.goldDim }}>
                      Why it matters to your practice
                    </p>
                    <p className="text-xs leading-relaxed" style={{ color: C.text }}>{item.whyItMatters}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          )}

          {!loadingNews && newsHeadlines.length > 0 && (
            <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
              <button
                onClick={() => setShowRawHeadlines(v => !v)}
                className="w-full flex items-center justify-between px-4 py-2.5 transition-colors hover:bg-white/[0.02]"
                style={{ background: C.surfaceAlt }}
              >
                <span className="text-[10px] uppercase tracking-widest font-bold" style={{ color: C.goldDim }}>
                  All Headlines ({newsHeadlines.length})
                </span>
                <ChevronDown size={13} style={{ color: C.textDim, transform: showRawHeadlines ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
              </button>
              {showRawHeadlines && newsHeadlines.map((h, i) => (
                <div key={i} className="flex items-start gap-3 px-4 py-3 hover:bg-white/[0.02] transition-colors" style={{ borderTop: `1px solid ${C.borderDim}`, background: C.surface }}>
                  <span className="text-[10px] font-bold mt-0.5 flex-shrink-0 tabular-nums" style={{ color: C.goldDim }}>{i + 1}</span>
                  <p className="text-sm leading-relaxed" style={{ color: C.text }}>{h}</p>
                </div>
              ))}
            </div>
          )}

          {!loadingNews && !newsHeadlines.length && (
            <div className="rounded-2xl p-12 flex flex-col items-center gap-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <BarChart2 size={24} style={{ color: C.goldDim }} />
              <p className="text-sm" style={{ color: C.textDim }}>Click "Fetch News" for today's US financial headlines with advisor analysis.</p>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          EDUCATION TAB
      ════════════════════════════════════════════════════════════════ */}
      {tab === 'education' && (
        <div className="space-y-4 max-w-3xl">
          <p className="text-xs" style={{ color: C.textDim }}>
            Find curated content from Ben Felix, Michael Kitces, Barry Ritholtz, Morningstar, and other top US finance educators
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={topic}
              onChange={e => setTopic(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && fetchEdu()}
              placeholder="e.g. Roth conversion strategies, tax-loss harvesting, 401k vs Roth, SS optimization…"
              className="flex-1 rounded-xl px-4 py-3 text-sm outline-none"
              style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.text }}
            />
            <button
              onClick={fetchEdu}
              disabled={loadingEdu || !topic.trim()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold hover:opacity-80 transition-all disabled:opacity-40"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
            >
              {loadingEdu ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
              {loadingEdu ? 'Finding…' : 'Search'}
            </button>
          </div>

          {loadingEdu && (
            <div className="rounded-2xl p-10 flex items-center justify-center gap-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <Loader2 size={16} className="animate-spin" style={{ color: C.goldDim }} />
              <span className="text-sm" style={{ color: C.textDim }}>Finding content…</span>
            </div>
          )}

          {!loadingEdu && parsedRecs.length > 0 && (
            <div className="space-y-3">
              {parsedRecs.map((rec, i) => (
                <div key={i} className="rounded-2xl p-5 space-y-2" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold" style={{ color: C.gold }}>{rec.channel}</span>
                    {rec.search && (
                      <a href={rec.search} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg hover:opacity-80"
                        style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.goldDim }}>
                        <ExternalLink size={10} />
                        YouTube
                      </a>
                    )}
                  </div>
                  {rec.title && <p className="text-sm font-medium" style={{ color: C.text }}>{rec.title}</p>}
                  {rec.why && <p className="text-xs" style={{ color: C.textDim }}>{rec.why}</p>}
                </div>
              ))}
            </div>
          )}

          {!loadingEdu && !parsedRecs.length && !eduRecs && (
            <div className="rounded-2xl p-12 flex flex-col items-center gap-3" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
              <BookOpen size={24} style={{ color: C.goldDim }} />
              <p className="text-sm" style={{ color: C.textDim }}>Search for US financial planning topics to find curated video content.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
