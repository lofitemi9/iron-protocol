// Shoks Capital shared design tokens — CSS-variable backed since Phase 8.
// Every value resolves through a --sc-* custom property so interface theme
// packs (lib/sc-theme-packs.ts) can re-skin all /sc/* pages at once.
// :root in globals.css carries the Midnight Wealth defaults (SSR fallback);
// UserThemeApplicator swaps the variables when the user picks another pack.
// Import: import { SC as C, glassCard } from '@/lib/sc-theme'

'use client'

import { useEffect, useState } from 'react'

export const SC = {
  // Page background — transparent so wallpaper shows through when .sc-page is on outer div
  bg:         'transparent',
  // Surfaces — glassmorphism (for cards over the wallpaper)
  surface:    'var(--sc-surface)',
  surfaceAlt: 'var(--sc-surface-alt)',
  surfaceDeep:'var(--sc-surface-deep)',
  // Opaque panel — for drawers, modals, sidepanels that must NOT show through
  panel:      'var(--sc-panel)',
  // Brand
  gold:       'var(--sc-gold)',
  goldDim:    'var(--sc-gold-dim)',
  goldFaint:  'var(--sc-gold-faint)',
  goldBright: 'var(--sc-gold-bright)',
  goldGlow:   'var(--sc-gold-glow)',
  // Borders
  border:     'var(--sc-border)',
  borderDim:  'var(--sc-border-dim)',
  borderStrong: 'var(--sc-border-strong)',
  // Text
  text:       'var(--sc-text)',
  textDim:    'var(--sc-text-dim)',
  textMuted:  'var(--sc-text-muted)',
  slate:      'var(--sc-slate)',
  // Glass tiles (today-page style cards)
  glass:      'var(--sc-glass)',
  glassHover: 'var(--sc-glass-hover)',
  // Status / data colors
  blue:       'var(--sc-blue)',
  blueDim:    'var(--sc-blue-dim)',
  blueFaint:  'var(--sc-blue-faint)',
  green:      'var(--sc-green)',
  amber:      'var(--sc-amber)',
  red:        'var(--sc-red)',
  purple:     'var(--sc-purple)',
} as const

// Pre-built style objects for cards and surfaces
export const glassCard: React.CSSProperties = {
  background:      SC.surface,
  backdropFilter:  'blur(20px)',
  WebkitBackdropFilter: 'blur(20px)',
  border:          `1px solid ${SC.border}`,
  borderRadius:    '12px',
}

export const glassCardAlt: React.CSSProperties = {
  background:      SC.surfaceAlt,
  backdropFilter:  'blur(20px)',
  WebkitBackdropFilter: 'blur(20px)',
  border:          `1px solid ${SC.border}`,
  borderRadius:    '12px',
}

// ── Resolved colors for SVG/recharts ─────────────────────────────────────────
// SVG presentation attributes (stroke=, fill=, stopColor=) do NOT resolve
// var() — charts need raw values. This hook reads the computed --sc-* values
// after mount and re-reads when the active theme pack changes.

export type ScChartColors = {
  gold: string; blue: string; green: string; red: string; amber: string
  purple: string; border: string; textDim: string; goldFaint: string
}

// Midnight Wealth literals — SSR / first-paint fallback
const CHART_FALLBACK: ScChartColors = {
  gold: '#C9A84C', blue: '#60A5FA', green: '#22C55E', red: '#EF4444',
  amber: '#F59E0B', purple: '#8B5CF6', border: 'rgba(201,168,76,0.12)',
  textDim: 'rgba(148,163,184,0.55)', goldFaint: 'rgba(201,168,76,0.08)',
}

function readChartColors(): ScChartColors {
  const cs = getComputedStyle(document.documentElement)
  const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb
  return {
    gold:      v('--sc-gold', CHART_FALLBACK.gold),
    blue:      v('--sc-blue', CHART_FALLBACK.blue),
    green:     v('--sc-green', CHART_FALLBACK.green),
    red:       v('--sc-red', CHART_FALLBACK.red),
    amber:     v('--sc-amber', CHART_FALLBACK.amber),
    purple:    v('--sc-purple', CHART_FALLBACK.purple),
    border:    v('--sc-border', CHART_FALLBACK.border),
    textDim:   v('--sc-text-dim', CHART_FALLBACK.textDim),
    goldFaint: v('--sc-gold-faint', CHART_FALLBACK.goldFaint),
  }
}

export function useScChartColors(): ScChartColors {
  const [colors, setColors] = useState<ScChartColors>(CHART_FALLBACK)

  useEffect(() => {
    setColors(readChartColors())
    // Re-read when the theme pack changes (UserThemeApplicator / settings set data-sc-ui)
    const observer = new MutationObserver(() => setColors(readChartColors()))
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-sc-ui'] })
    return () => observer.disconnect()
  }, [])

  return colors
}
