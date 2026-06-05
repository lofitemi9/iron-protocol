'use client'

import { useId } from 'react'
import { motion } from 'framer-motion'
import { TrendingUp, TrendingDown, Minus, type LucideIcon } from 'lucide-react'

// ── Types ─────────────────────────────────────────────────────────────────────

export interface StatTrend {
  /** Raw change value — e.g. 3.2 or -1.8 */
  delta: number
  /** Unit appended to delta display — e.g. '%', 'g', 'h'. Defaults to '%' */
  unit?: string
  /** Context label displayed after the delta — e.g. "vs last week" */
  label?: string
  /** Force direction if delta alone is ambiguous (e.g. lower spend is good) */
  direction?: 'up' | 'down' | 'neutral'
}

export type StatVariant = 'default' | 'amber' | 'muted'

export interface AnimaStatCardProps {
  /** Primary metric value — number or pre-formatted string */
  value: string | number
  /** Card label shown in the header (auto-uppercased) */
  label: string
  /** Secondary context line below the value */
  sublabel?: string
  /** Lucide icon shown in the header */
  icon?: LucideIcon
  /** Trend delta with optional direction + context label */
  trend?: StatTrend
  /** Historical data points for the SVG sparkline */
  sparkline?: number[]
  /**
   * Visual variant:
   * - default → cold navy glass (.card-warm)
   * - amber   → warm amber-tinted glass (.card-espresso) — use for featured/active stats
   * - muted   → ultra-transparent, no glow
   */
  variant?: StatVariant
  /** Override the accent/value color. Defaults to #C8A048 (amber) */
  accent?: string
  /** Additional class names merged onto the root element */
  className?: string
  onClick?: () => void
  /** Stagger index for list animations — adds a small delay per card */
  index?: number
}

// ── Sparkline ─────────────────────────────────────────────────────────────────

interface SparklineProps {
  data: number[]
  color: string
  width?: number
  height?: number
}

function Sparkline({ data, color, width = 72, height = 28 }: SparklineProps) {
  const gradId = useId()
  if (data.length < 2) return null

  const min   = Math.min(...data)
  const max   = Math.max(...data)
  const range = max - min || 1
  const pad   = 2

  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width
    const y = height - pad - ((v - min) / range) * (height - pad * 2)
    return [x, y] as [number, number]
  })

  const linePath = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible flex-shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>
      <path d={areaPath}  fill={`url(#${gradId})`} />
      <path
        d={linePath}
        stroke={color}
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Terminal dot on the last data point */}
      <circle
        cx={pts[pts.length - 1][0]}
        cy={pts[pts.length - 1][1]}
        r="2"
        fill={color}
        style={{ filter: `drop-shadow(0 0 3px ${color})` }}
      />
    </svg>
  )
}

// ── Trend Badge ───────────────────────────────────────────────────────────────

function TrendBadge({ trend }: { trend: StatTrend }) {
  const direction = trend.direction ?? (trend.delta > 0 ? 'up' : trend.delta < 0 ? 'down' : 'neutral')
  const unit      = trend.unit ?? '%'
  const absVal    = Math.abs(trend.delta)
  const formatted = Number.isInteger(absVal) ? String(absVal) : absVal.toFixed(1)
  const sign      = trend.delta > 0 ? '+' : trend.delta < 0 ? '−' : ''

  // Gotham palette: amber for positive, steel blue for negative, muted for flat
  const colorMap = {
    up:      { text: '#C8A048', bg: 'rgba(200,160,72,0.10)',  border: 'rgba(200,160,72,0.22)',  Icon: TrendingUp   },
    down:    { text: 'rgba(130,160,200,0.75)', bg: 'rgba(100,130,180,0.08)', border: 'rgba(100,130,180,0.18)', Icon: TrendingDown },
    neutral: { text: 'rgba(130,160,200,0.5)',  bg: 'rgba(100,130,180,0.05)', border: 'rgba(100,130,180,0.12)', Icon: Minus        },
  }
  const { text, bg, border, Icon } = colorMap[direction]

  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold leading-none tabular-nums"
      style={{ color: text, background: bg, border: `1px solid ${border}` }}
    >
      <Icon size={9} strokeWidth={2.5} />
      {sign}{formatted}{unit}
      {trend.label && (
        <span className="font-normal opacity-70 ml-0.5">{trend.label}</span>
      )}
    </span>
  )
}

// ── Root Card ─────────────────────────────────────────────────────────────────

const VARIANT_STYLES: Record<StatVariant, string> = {
  default: 'card-warm',
  amber:   'card-espresso',
  muted:   '',  // handled via inline style
}

const MUTED_STYLE = {
  background: 'rgba(8,12,28,0.35)',
  backdropFilter: 'blur(12px)',
  WebkitBackdropFilter: 'blur(12px)',
  border: '1px solid rgba(80,120,200,0.10)',
  borderRadius: '16px',
}

export function AnimaStatCard({
  value,
  label,
  sublabel,
  icon: Icon,
  trend,
  sparkline,
  variant = 'default',
  accent = '#C8A048',
  className = '',
  onClick,
  index = 0,
}: AnimaStatCardProps) {
  const isMuted     = variant === 'muted'
  const isClickable = Boolean(onClick)

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1], delay: index * 0.05 }}
      onClick={onClick}
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={isClickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick?.() } : undefined}
      className={[
        VARIANT_STYLES[variant],
        'relative overflow-hidden p-4 flex flex-col gap-3 select-none',
        isClickable ? 'cursor-pointer' : '',
        className,
      ].join(' ')}
      style={isMuted ? MUTED_STYLE : undefined}
    >
      {/* Ambient corner glow — amber only for amber/default variant */}
      {variant !== 'muted' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 w-20 h-20 rounded-full"
          style={{
            background: `radial-gradient(circle, ${accent}12 0%, transparent 70%)`,
            transform: 'translate(30%, -30%)',
          }}
        />
      )}

      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {Icon && (
            <span
              className="flex-shrink-0 flex items-center justify-center w-6 h-6 rounded-lg"
              style={{
                background: `${accent}14`,
                border: `1px solid ${accent}28`,
              }}
            >
              <Icon size={12} style={{ color: accent }} strokeWidth={2} />
            </span>
          )}
          <span
            className="text-[9px] font-bold tracking-[0.14em] uppercase truncate"
            style={{ color: 'rgba(130,160,200,0.55)' }}
          >
            {label}
          </span>
        </div>

        {trend && <TrendBadge trend={trend} />}
      </div>

      {/* ── Value + Sparkline ── */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p
            className="font-mono leading-none font-bold tabular-nums"
            style={{
              color: accent,
              fontSize: 'clamp(1.4rem, 4vw, 1.875rem)',
              textShadow: `0 0 20px ${accent}40, 0 0 40px ${accent}14`,
            }}
          >
            {value}
          </p>
          {sublabel && (
            <p
              className="text-[10px] mt-1.5 leading-snug"
              style={{ color: 'rgba(130,160,200,0.45)' }}
            >
              {sublabel}
            </p>
          )}
        </div>

        {sparkline && sparkline.length >= 2 && (
          <Sparkline data={sparkline} color={accent} />
        )}
      </div>

      {/* ── Bottom divider stripe — amber glow on amber variant ── */}
      {variant === 'amber' && (
        <div
          aria-hidden="true"
          className="absolute bottom-0 left-4 right-4 h-px"
          style={{
            background: `linear-gradient(90deg, transparent, ${accent}35, transparent)`,
          }}
        />
      )}
    </motion.div>
  )
}

// ── Grid wrapper — convenience layout ─────────────────────────────────────────

export interface AnimaStatGridProps {
  children: React.ReactNode
  /** Column count presets */
  cols?: 2 | 3 | 4
  className?: string
}

export function AnimaStatGrid({ children, cols = 4, className = '' }: AnimaStatGridProps) {
  const colClass: Record<2 | 3 | 4, string> = {
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-2 md:grid-cols-4',
  }
  return (
    <div className={`grid gap-3 ${colClass[cols]} ${className}`}>
      {children}
    </div>
  )
}

export default AnimaStatCard
