'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Newspaper, RefreshCw, Sparkles, TrendingUp, ExternalLink, SlidersHorizontal, Send, Check } from 'lucide-react'
import Link from 'next/link'
import { SC as C } from '@/lib/sc-theme'

type NewsItem = { headline: string; plainSummary: string; whyItMatters: string }

export default function ScNewsPage() {
  const [headlines, setHeadlines] = useState<string[]>([])
  const [items, setItems] = useState<NewsItem[]>([])
  const [loading, setLoading] = useState(true)
  const [analyzing, setAnalyzing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  // Editorial steering — a persisted "focus" + a one-off "steer" box
  const [focus, setFocus] = useState('')
  const [savedFocus, setSavedFocus] = useState('')
  const [savingFocus, setSavingFocus] = useState(false)
  const [steer, setSteer] = useState('')
  const focusRef = useRef('')

  // Load the persisted news focus on mount
  useEffect(() => {
    fetch('/api/sc/news/focus').then(r => r.ok ? r.json() : null).then(d => {
      if (typeof d?.focus === 'string') { setFocus(d.focus); setSavedFocus(d.focus); focusRef.current = d.focus }
    }).catch(() => {})
  }, [])

  const fetchNews = useCallback(async (steerText = '') => {
    setLoading(true)
    setItems([])
    try {
      const newsRes = await fetch('/api/sc/market-data?type=news')
      const newsData = await newsRes.json() as { headlines: string[] }
      const hl = newsData.headlines ?? []
      setHeadlines(hl)
      setUpdatedAt(new Date())
      setLoading(false)
      if (hl.length) {
        setAnalyzing(true)
        const aiRes = await fetch('/api/sc/market', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ headlines: hl, mode: 'us-advisor', focus: focusRef.current, steer: steerText }),
        })
        const aiData = await aiRes.json() as { items?: NewsItem[] }
        setItems(aiData.items ?? [])
      }
    } catch { /* headlines list still renders */ } finally {
      setLoading(false)
      setAnalyzing(false)
    }
  }, [])

  const saveFocus = useCallback(async () => {
    setSavingFocus(true)
    try {
      const r = await fetch('/api/sc/news/focus', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ focus }),
      })
      const d = await r.json() as { focus?: string }
      const next = d.focus ?? focus
      setSavedFocus(next); focusRef.current = next
    } finally { setSavingFocus(false) }
  }, [focus])

  const steerNow = useCallback(() => {
    const s = steer.trim()
    if (!s) return
    setSteer('')
    fetchNews(s)
  }, [steer, fetchNews])

  useEffect(() => { fetchNews() }, [fetchNews])

  const analyzed = new Set(items.map(i => i.headline))
  const plainHeadlines = headlines.filter(h => !analyzed.has(h))

  return (
    <div className="min-h-screen space-y-5 pb-10 sc-page" style={{ color: C.text }}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <Newspaper size={13} style={{ color: C.gold }} />
            <span className="text-[9px] font-bold tracking-[0.3em] uppercase" style={{ color: C.textMuted }}>
              Market Desk
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight" style={{ color: C.gold }}>News</h1>
          <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>
            {updatedAt ? `Updated ${updatedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Loading headlines…'}
            {analyzing ? ' · analyzing for your practice…' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/sc/market"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold tracking-wide transition-all hover:opacity-80"
            style={{ background: C.glass, border: `1px solid ${C.border}`, color: C.textDim }}
          >
            <TrendingUp size={13} style={{ color: C.gold }} /> Markets
          </Link>
          <button
            onClick={() => fetchNews()}
            disabled={loading || analyzing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold tracking-wide transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            <RefreshCw size={13} className={loading || analyzing ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* Editorial steering — direction the AI pulls news from */}
      <div className="rounded-2xl p-4 space-y-3" style={{ background: C.glass, border: `1px solid ${C.border}` }}>
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal size={12} style={{ color: C.gold }} />
          <span className="text-[9px] font-bold tracking-[0.22em] uppercase" style={{ color: C.goldDim }}>News Focus</span>
        </div>
        <div className="flex gap-2">
          <input
            value={focus}
            onChange={e => setFocus(e.target.value)}
            placeholder="e.g. Fed rate cuts, California real estate, retirement & Roth conversions…"
            className="flex-1 bg-transparent outline-none text-xs rounded-lg px-3 py-2"
            style={{ background: 'rgba(0,0,0,0.25)', border: `1px solid ${C.border}`, color: C.text }}
          />
          <button
            onClick={saveFocus}
            disabled={savingFocus || focus === savedFocus}
            className="flex items-center gap-1 px-3 rounded-lg text-[11px] font-bold disabled:opacity-40 transition-all"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            {focus === savedFocus && savedFocus ? <Check size={12} /> : null} {savingFocus ? 'Saving…' : focus === savedFocus && savedFocus ? 'Saved' : 'Save'}
          </button>
        </div>
        <p className="text-[10px]" style={{ color: C.textDim }}>Saved focus steers every refresh. Use a one-off prompt below to nudge just this briefing.</p>
        <div className="flex gap-2">
          <input
            value={steer}
            onChange={e => setSteer(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && steerNow()}
            placeholder="Steer this briefing — e.g. focus on bond yields today"
            className="flex-1 bg-transparent outline-none text-xs rounded-lg px-3 py-2"
            style={{ background: 'rgba(0,0,0,0.25)', border: `1px solid ${C.border}`, color: C.text }}
          />
          <button
            onClick={steerNow}
            disabled={!steer.trim() || loading || analyzing}
            className="flex items-center gap-1 px-3 rounded-lg text-[11px] font-bold disabled:opacity-40 transition-all"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            <Send size={12} /> Steer
          </button>
        </div>
      </div>

      {/* Analyzed stories */}
      {items.length > 0 && (
        <div className="space-y-3">
          {items.map((item, i) => (
            <motion.div
              key={item.headline}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              className="rounded-2xl p-4 space-y-2.5"
              style={{ background: C.glass, border: `1px solid ${C.border}`, backdropFilter: 'blur(16px)' }}
            >
              <h2 className="text-sm font-bold leading-snug" style={{ color: C.text }}>{item.headline}</h2>
              <p className="text-xs leading-relaxed" style={{ color: C.textDim }}>{item.plainSummary}</p>
              <div className="rounded-xl p-3 flex gap-2" style={{ background: C.goldFaint, border: `1px solid ${C.border}` }}>
                <Sparkles size={12} className="flex-shrink-0 mt-0.5" style={{ color: C.gold }} />
                <div>
                  <p className="text-[9px] font-bold tracking-[0.2em] uppercase mb-1" style={{ color: C.goldDim }}>
                    Why it matters to your practice
                  </p>
                  <p className="text-xs leading-relaxed" style={{ color: C.text }}>{item.whyItMatters}</p>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Analyzing skeleton */}
      {analyzing && items.length === 0 && (
        <div className="rounded-2xl p-5 flex items-center gap-3" style={{ background: C.glass, border: `1px solid ${C.border}` }}>
          <Sparkles size={14} className="animate-pulse" style={{ color: C.gold }} />
          <p className="text-xs" style={{ color: C.textDim }}>Reading today&apos;s headlines and picking out what matters to your practice…</p>
        </div>
      )}

      {/* Remaining raw headlines */}
      {plainHeadlines.length > 0 && (
        <div className="rounded-2xl overflow-hidden" style={{ background: C.glass, border: `1px solid ${C.border}` }}>
          <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.border}` }}>
            <span className="text-[9px] font-bold tracking-[0.22em] uppercase" style={{ color: C.textMuted }}>
              More headlines
            </span>
          </div>
          <div className="divide-y" style={{ borderColor: C.borderDim }}>
            {plainHeadlines.map(h => (
              <a
                key={h}
                href={`https://www.google.com/search?q=${encodeURIComponent(h)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start gap-2 px-4 py-3 text-xs leading-snug transition-colors hover:bg-white/[0.02]"
                style={{ color: C.textDim, borderColor: C.borderDim }}
              >
                <ExternalLink size={11} className="flex-shrink-0 mt-0.5 opacity-50" />
                {h}
              </a>
            ))}
          </div>
        </div>
      )}

      {!loading && headlines.length === 0 && (
        <div className="rounded-2xl p-8 text-center" style={{ background: C.glass, border: `1px solid ${C.border}` }}>
          <Newspaper size={24} className="mx-auto mb-2 opacity-40" style={{ color: C.gold }} />
          <p className="text-sm font-semibold" style={{ color: C.text }}>No headlines right now</p>
          <p className="text-xs mt-1" style={{ color: C.textDim }}>Try Refresh in a moment.</p>
        </div>
      )}
    </div>
  )
}
