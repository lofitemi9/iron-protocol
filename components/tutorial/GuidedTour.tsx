'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { X, ArrowLeft, ArrowRight, Sparkles } from 'lucide-react'
import { buildTourSteps, type TourStep } from '@/lib/tutorial-steps'

export const TOUR_DONE_KEY = 'manifest-tour-done'
const ACCENT = 'var(--user-accent, #C8A048)'

type Rect = { top: number; left: number; width: number; height: number }

/**
 * Dashboard Tutorial — cinematic guided tour. Darkens the app and spotlights the
 * element each step talks about (box-shadow cutout that glides between targets),
 * with a styled card beside it. Started via the `manifest:start-tour` window
 * event (TopNav button). Steps come from the user's own modules.
 */
export default function GuidedTour() {
  const router = useRouter()
  const [steps, setSteps] = useState<TourStep[] | null>(null)
  const [idx, setIdx] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [seeking, setSeeking] = useState(false)
  const measureTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const seekTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const [cardH, setCardH] = useState(260)
  // Increments on every step change — stale seek/measure callbacks check it and
  // bail, so two steps can never fight over the spotlight position.
  const stepTokenRef = useRef(0)

  const stop = useCallback(() => {
    if (measureTimerRef.current) { clearInterval(measureTimerRef.current); measureTimerRef.current = null }
    if (seekTimerRef.current) { clearInterval(seekTimerRef.current); seekTimerRef.current = null }
    try { localStorage.setItem(TOUR_DONE_KEY, 'true') } catch { /* ignore */ }
    window.dispatchEvent(new CustomEvent('manifest:tour-ended'))
    setSteps(null)
    setIdx(0)
    setRect(null)
  }, [])

  // Start on demand
  useEffect(() => {
    const start = async () => {
      try {
        const [cfgRes, modRes] = await Promise.all([
          fetch('/api/user/config'),
          fetch('/api/user/modules'),
        ])
        if (!cfgRes.ok) return
        const cfg = await cfgRes.json()
        const mods = modRes.ok ? await modRes.json() : null
        const keys: string[] = (mods?.modules ?? mods ?? [])
          .filter((m: { enabled?: boolean }) => m?.enabled !== false)
          .map((m: { moduleKey?: string } | string) => typeof m === 'string' ? m : m.moduleKey)
          .filter(Boolean)
        const built = buildTourSteps(keys, cfg.aiName || 'your assistant', cfg.businessName || '')
        setIdx(0)
        setSteps(built)
      } catch { /* not logged in / network */ }
    }
    const handler = () => { start() }
    window.addEventListener('manifest:start-tour', handler)
    return () => window.removeEventListener('manifest:start-tour', handler)
  }, [])

  // Esc exits
  useEffect(() => {
    if (!steps) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') stop() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [steps, stop])

  const step = steps?.[idx] ?? null

  // Position the spotlight for the current step (navigate → seek target → measure).
  // NOTE: pathname is deliberately NOT a dependency — a step's own router.push would
  // otherwise re-run this effect mid-step and restart the seek (card flicker).
  useEffect(() => {
    if (!step) return
    const token = ++stepTokenRef.current
    const clearTimers = () => {
      if (measureTimerRef.current) { clearInterval(measureTimerRef.current); measureTimerRef.current = null }
      if (seekTimerRef.current) { clearInterval(seekTimerRef.current); seekTimerRef.current = null }
    }
    clearTimers()

    if (step.route && window.location.pathname !== step.route) {
      router.push(step.route)
    }

    if (!step.target) { setRect(null); setSeeking(false); return }

    setSeeking(true)
    let attempts = 0
    let found = false

    const beginTracking = (el: HTMLElement) => {
      found = true
      setSeeking(false)
      // Scroll only when actually off-screen — the nav/FAB/top bar are fixed and
      // never need it (scrollIntoView on them just jolts the page)
      const r0 = el.getBoundingClientRect()
      if (r0.top < 0 || r0.bottom > window.innerHeight) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
      const measure = () => {
        if (stepTokenRef.current !== token) return // stale — a newer step owns the spotlight
        const r = el.getBoundingClientRect()
        setRect(prev =>
          prev &&
          Math.abs(prev.top - r.top) < 1 && Math.abs(prev.left - r.left) < 1 &&
          Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1
            ? prev
            : { top: r.top, left: r.left, width: r.width, height: r.height }
        )
      }
      measure()
      measureTimerRef.current = setInterval(measure, 300)
    }

    const trySeek = () => {
      if (stepTokenRef.current !== token || found) return
      const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null
      if (el && el.getBoundingClientRect().width > 0) {
        if (seekTimerRef.current) { clearInterval(seekTimerRef.current); seekTimerRef.current = null }
        beginTracking(el)
        return
      }
      attempts++
      if (attempts > 14) { // ~3.5s — target never mounted (e.g. mobile): show centered
        if (seekTimerRef.current) { clearInterval(seekTimerRef.current); seekTimerRef.current = null }
        setSeeking(false)
        setRect(null)
      }
    }

    // Interval FIRST, then the immediate attempt — so an instant find clears the
    // interval it just created instead of leaking a second seek loop.
    seekTimerRef.current = setInterval(trySeek, 250)
    trySeek()

    return clearTimers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, router])

  // Measure the rendered card so placement uses its REAL height (varies per step)
  useLayoutEffect(() => {
    const el = cardRef.current
    if (!el) return
    const h = el.offsetHeight
    if (h > 0 && Math.abs(h - cardH) > 4) setCardH(h)
  })

  if (!steps || !step) return null

  const total = steps.length
  const PAD = 8
  const spot = rect
    ? {
        top: rect.top - PAD,
        left: rect.left - PAD,
        width: rect.width + PAD * 2,
        height: rect.height + PAD * 2,
      }
    : null

  // Card placement: below the target when there's room, else above — always CLAMPED
  // fully inside the viewport using the card's MEASURED height (cards vary a lot
  // with example chips; a fixed estimate clipped tall cards off-screen).
  const CARD_W = 340
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const estH = cardH
  let cardStyle: React.CSSProperties
  if (spot) {
    const below = spot.top + spot.height + 16
    let top = below + estH <= vh - 16 ? below : spot.top - estH - 16
    top = Math.min(Math.max(16, top), Math.max(16, vh - estH - 16))
    let left = spot.left + spot.width / 2 - CARD_W / 2
    left = Math.min(Math.max(16, left), vw - Math.min(CARD_W, vw - 32) - 16)
    cardStyle = { position: 'fixed', top, left, width: Math.min(CARD_W, vw - 32) }
  } else {
    cardStyle = { position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: Math.min(CARD_W, vw - 32) }
  }
  // Small screens: never taller than the viewport — scroll inside instead
  cardStyle.maxHeight = vh - 32
  cardStyle.overflowY = 'auto'
  cardStyle.overflowX = 'hidden'

  return (
    <div className="fixed inset-0 z-[300]" aria-modal="true" role="dialog">
      {/* Backdrop / spotlight: box-shadow cutout glides between targets */}
      {spot ? (
        <div
          className="fixed rounded-2xl pointer-events-none"
          style={{
            top: spot.top,
            left: spot.left,
            width: spot.width,
            height: spot.height,
            boxShadow: '0 0 0 9999px rgba(3,5,12,0.84)',
            border: `1.5px solid ${ACCENT}`,
            outline: '1px solid rgba(200,160,72,0.25)',
            filter: 'drop-shadow(0 0 18px rgba(200,160,72,0.35))',
            transition: 'all 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        />
      ) : (
        <div className="fixed inset-0" style={{ background: 'rgba(3,5,12,0.84)', transition: 'background 0.3s' }} />
      )}

      {/* Click-shield (blocks interaction with the page during the tour) */}
      <div className="fixed inset-0" onClick={() => { /* swallow */ }} />

      {/* Step card */}
      <div
        ref={cardRef}
        className="rounded-3xl p-5 space-y-3.5"
        style={{
          ...cardStyle,
          zIndex: 310,
          background: 'linear-gradient(160deg, rgba(13,18,32,0.99), rgba(8,11,22,0.99))',
          border: '1px solid rgba(200,160,72,0.25)',
          boxShadow: '0 24px 80px rgba(0,0,0,0.65)',
          transition: 'top 0.45s cubic-bezier(0.22,1,0.36,1), left 0.45s cubic-bezier(0.22,1,0.36,1), opacity 0.2s',
          // dim (not hide) only when a target is taking a while to appear
          opacity: seeking ? 0.35 : 1,
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl flex items-center justify-center" style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.3)', color: ACCENT }}>
              <Sparkles size={13} />
            </span>
            <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(200,160,72,0.7)' }}>
              {idx + 1} / {total}
            </p>
          </div>
          <button onClick={stop} aria-label="Exit tour" className="p-1 rounded-lg hover:opacity-70" style={{ color: 'rgba(148,163,184,0.6)' }}>
            <X size={15} />
          </button>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-bold tracking-tight" style={{ color: 'rgba(240,244,250,0.95)' }}>{step.title}</h3>
          <p className="text-[12px] leading-relaxed" style={{ color: 'rgba(170,184,205,0.9)' }}>{step.body}</p>
          {step.examples && step.examples.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1.5">
              {step.examples.map(ex => (
                <span
                  key={ex}
                  className="text-[10px] px-2 py-1 rounded-lg leading-snug"
                  style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.22)', color: 'rgba(216,190,130,0.95)' }}
                >
                  &ldquo;{ex}&rdquo;
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-1">
          {/* Dots wrap on their own row — long tours (16+ steps) must never push the
              buttons past the card edge (the old single row clipped Next) */}
          <div className="flex flex-wrap gap-1.5 justify-center">
            {steps.map((s, i) => (
              <span key={s.id} className="w-1.5 h-1.5 rounded-full transition-all flex-shrink-0"
                style={{ background: i === idx ? ACCENT : 'rgba(148,163,184,0.25)', transform: i === idx ? 'scale(1.3)' : 'none' }} />
            ))}
          </div>
          <div className="flex gap-2 justify-end">
            {idx > 0 && (
              <button
                onClick={() => setIdx(i => Math.max(0, i - 1))}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold hover:opacity-80"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(170,184,205,0.9)' }}
              >
                <ArrowLeft size={12} /> Back
              </button>
            )}
            <button
              onClick={() => (idx + 1 >= total ? stop() : setIdx(i => i + 1))}
              className="flex items-center gap-1 px-4 py-1.5 rounded-xl text-[11px] font-bold hover:opacity-90"
              style={{ background: 'linear-gradient(135deg, rgba(200,160,72,0.28), rgba(200,160,72,0.14))', border: `1px solid ${ACCENT}`, color: ACCENT }}
            >
              {idx + 1 >= total ? 'Finish' : 'Next'} {idx + 1 < total && <ArrowRight size={12} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
