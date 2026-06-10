'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { Download, ImageIcon } from 'lucide-react'
import { SC as C } from '@/lib/sc-theme'

// Renders a branded LinkedIn quote card matching the client's existing template:
// charcoal canvas, double gold frame, brand header, monogram seal, white headline,
// gold accent line, handle + tagline footer. Output: 1080×1350 PNG (LinkedIn portrait).

const W = 1080
const H = 1350
const CHARCOAL = '#2D2D2D'
const GOLD = '#C9A84C'
const GOLD_DIM = 'rgba(201,168,76,0.55)'

type Socials = { displayHandle?: string; tagline?: string }

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines
}

function drawCard(
  canvas: HTMLCanvasElement,
  opts: { brandName: string; monogram: string; headline: string; accent: string; handle: string; tagline: string },
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { brandName, monogram, headline, accent, handle, tagline } = opts
  // letterSpacing is Chromium-only canvas API; degrade gracefully elsewhere
  const setSpacing = (v: string) => {
    const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
    if ('letterSpacing' in c) c.letterSpacing = v
  }

  // Background + double frame
  ctx.fillStyle = '#1F1F1F'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = CHARCOAL
  ctx.fillRect(28, 28, W - 56, H - 56)
  ctx.strokeStyle = GOLD_DIM
  ctx.lineWidth = 2
  ctx.strokeRect(48, 48, W - 96, H - 96)

  // Brand header
  ctx.fillStyle = GOLD
  ctx.font = '600 30px Arial'
  ctx.textAlign = 'center'
  setSpacing('10px')
  ctx.fillText(brandName.toUpperCase(), W / 2, 140)
  setSpacing('0px')
  // header underline
  ctx.strokeStyle = GOLD_DIM
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(W / 2 - 140, 168); ctx.lineTo(W / 2 + 140, 168); ctx.stroke()

  // Monogram seal
  const cx = W / 2, cy = 320, r = 95
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 3
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.arc(cx, cy, r - 10, 0, Math.PI * 2); ctx.stroke()
  ctx.fillStyle = GOLD
  ctx.font = 'italic 700 92px Georgia'
  ctx.fillText(monogram, cx, cy + 32)

  // Divider above headline
  ctx.strokeStyle = GOLD_DIM
  ctx.beginPath(); ctx.moveTo(W / 2 - 220, 470); ctx.lineTo(W / 2 + 220, 470); ctx.stroke()

  // Headline (white, wrapped, vertically centered in its zone)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = '700 64px Arial'
  const headLines = wrapText(ctx, headline || 'Your headline here', 820)
  const headLineHeight = 84
  const accentLines = accent ? (() => { ctx.font = '700 56px Arial'; return wrapText(ctx, accent, 820) })() : []
  ctx.font = '700 64px Arial'
  const accentLineHeight = 74
  const blockH = headLines.length * headLineHeight + (accentLines.length ? 40 + accentLines.length * accentLineHeight : 0)
  let y = 540 + Math.max(0, (560 - blockH) / 2) + 56

  for (const l of headLines) {
    ctx.fillText(l, W / 2, y)
    y += headLineHeight
  }

  // Accent line (gold)
  if (accentLines.length) {
    y += 40
    ctx.fillStyle = GOLD
    ctx.font = '700 56px Arial'
    for (const l of accentLines) {
      ctx.fillText(l, W / 2, y)
      y += accentLineHeight
    }
  }

  // Footer divider
  ctx.strokeStyle = GOLD_DIM
  ctx.beginPath(); ctx.moveTo(W / 2 - 220, H - 200); ctx.lineTo(W / 2 + 220, H - 200); ctx.stroke()

  // Handle
  ctx.fillStyle = GOLD
  ctx.font = '600 28px Arial'
  setSpacing('4px')
  ctx.fillText(handle.toUpperCase(), W / 2, H - 140)
  setSpacing('0px')

  // Tagline box
  if (tagline) {
    ctx.font = '400 20px Arial'
    setSpacing('3px')
    const tw = ctx.measureText(tagline.toUpperCase()).width
    ctx.strokeStyle = 'rgba(201,168,76,0.35)'
    ctx.strokeRect(W / 2 - tw / 2 - 24, H - 122, tw + 48, 42)
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.fillText(tagline.toUpperCase(), W / 2, H - 94)
    setSpacing('0px')
  }
}

export default function LinkedInImageGenerator({ defaultHeadline }: { defaultHeadline?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [headline, setHeadline] = useState(defaultHeadline ?? '')
  const [accent, setAccent] = useState("Here's what you need to know.")
  const [socials, setSocials] = useState<Socials>({})
  const [businessName, setBusinessName] = useState('')

  useEffect(() => {
    fetch('/api/user/config').then(r => r.ok ? r.json() : null).then(d => {
      const s = (d?.theme as { socials?: Socials } | undefined)?.socials
      if (s) setSocials(s)
      if (d?.businessName) setBusinessName(d.businessName)
    }).catch(() => {})
  }, [])

  // Fallbacks derive from the USER's business name — never another client's branding
  const brand = businessName || 'Your Practice'
  const monogram = brand.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 2)
  const handle = socials.displayHandle || `@${brand.replace(/\s+/g, ' ').trim()}`
  const tagline = socials.tagline || 'Financial Planning'

  const render = useCallback(() => {
    if (canvasRef.current) {
      drawCard(canvasRef.current, { brandName: brand, monogram, headline, accent, handle, tagline })
    }
  }, [brand, monogram, headline, accent, handle, tagline])

  useEffect(() => { render() }, [render])

  const download = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const a = document.createElement('a')
    a.download = `${brand.toLowerCase().replace(/\s+/g, '-')}-linkedin-${new Date().toISOString().split('T')[0]}.png`
    a.href = canvas.toDataURL('image/png')
    a.click()
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <ImageIcon size={13} style={{ color: C.gold }} />
        <p className="text-[10px] font-bold tracking-[0.15em] uppercase" style={{ color: C.goldDim }}>
          Branded image
        </p>
      </div>

      <div>
        <label className="text-[10px] font-semibold block mb-1" style={{ color: C.textDim }}>Headline (white)</label>
        <textarea
          value={headline}
          onChange={e => setHeadline(e.target.value)}
          placeholder="The biggest wealth shift in over a century is happening in 2026."
          rows={2}
          className="w-full bg-transparent outline-none text-xs resize-none"
          style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px', color: C.text }}
        />
      </div>

      <div>
        <label className="text-[10px] font-semibold block mb-1" style={{ color: C.textDim }}>Accent line (gold)</label>
        <input
          value={accent}
          onChange={e => setAccent(e.target.value)}
          placeholder="Here's what you need to know."
          className="w-full bg-transparent outline-none text-xs"
          style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px', color: C.text }}
        />
      </div>

      <div className="rounded-xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
        <canvas ref={canvasRef} width={W} height={H} style={{ width: '100%', height: 'auto', display: 'block' }} />
      </div>

      <p className="text-[10px]" style={{ color: C.textDim }}>
        Handle and tagline come from Settings → Appearance → Social profiles.
      </p>

      <button
        onClick={download}
        disabled={!headline.trim()}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold tracking-wide disabled:opacity-40 transition-all"
        style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
      >
        <Download size={13} />
        Download PNG (1080×1350)
      </button>
    </div>
  )
}
