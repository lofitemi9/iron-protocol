'use client'

import { useEffect, useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

type Metric = 'sleep' | 'protein' | 'calories' | 'mood' | 'workout' | 'streak'

interface SparklineData {
  metric: Metric
  values: number[]
  unit: string
  label: string
  color: string
  type: 'line' | 'bar'
}

const METRIC_PATTERNS: Array<{ pattern: RegExp; metric: Metric }> = [
  { pattern: /\b(sleep|slept|hours? of sleep)\b/i,          metric: 'sleep' },
  { pattern: /\b(protein|grams?|g protein)\b/i,             metric: 'protein' },
  { pattern: /\b(calories|cal\b|kcal|intake)\b/i,           metric: 'calories' },
  { pattern: /\b(mood|feeling|emotional)\b/i,               metric: 'mood' },
  { pattern: /\b(workout|training|trained|gym|session)\b/i, metric: 'workout' },
  { pattern: /\b(streak|clean|detox|days? clean)\b/i,       metric: 'streak' },
]

const METRIC_META: Record<Metric, Omit<SparklineData, 'values' | 'metric'>> = {
  sleep:    { unit: 'h',    label: 'Sleep 7d',    color: '#6496DC', type: 'line' },
  protein:  { unit: 'g',    label: 'Protein 7d',  color: '#C8A048', type: 'bar'  },
  calories: { unit: 'kcal', label: 'Calories 7d', color: '#C87040', type: 'bar'  },
  mood:     { unit: '/10',  label: 'Mood 7d',     color: '#9B7EC8', type: 'line' },
  workout:  { unit: '',     label: 'Training 7d', color: '#5ABF8A', type: 'bar'  },
  streak:   { unit: 'd',    label: 'Streak',      color: '#C8A048', type: 'line' },
}

// Each metric belongs to a module — clients without that module never see the chart
const METRIC_MODULE: Record<Metric, string> = {
  sleep: 'wellness', mood: 'wellness',
  protein: 'nutrition', calories: 'nutrition',
  workout: 'fitness',
  streak: 'dopamine',
}

function detectMetric(text: string): Metric | null {
  for (const { pattern, metric } of METRIC_PATTERNS) {
    if (pattern.test(text)) return metric
  }
  return null
}

function MiniSparkline({ values, color, type, w = 160, h = 28 }: { values: number[]; color: string; type: 'line' | 'bar'; w?: number; h?: number }) {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const norm  = values.map(v => (v - min) / range)

  if (type === 'bar') {
    const barW = w / values.length
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {norm.map((n, i) => {
          const bh = Math.max(2, n * h)
          return (
            <rect key={i} x={i * barW + 0.5} y={h - bh} width={barW - 1} height={bh}
              fill={color} opacity={0.55 + 0.45 * n} rx={1}
            />
          )
        })}
      </svg>
    )
  }

  const pts = norm.map((n, i) => `${(i / (values.length - 1)) * w},${h - 2 - n * (h - 4)}`)
  const d = `M ${pts.join(' L ')}`
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
      {norm.map((n, i) => (
        i === norm.length - 1 ? (
          <circle key={i} cx={(i / (values.length - 1)) * w} cy={h - 2 - n * (h - 4)} r={2.5} fill={color} opacity={0.9} />
        ) : null
      ))}
      <defs>
        <linearGradient id={`sg-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L ${w},${h} L 0,${h} Z`} fill={`url(#sg-${color.replace('#', '')})`} />
    </svg>
  )
}

interface StatPopoverProps {
  alfredText: string
  visible: boolean
}

export default function StatPopover({ alfredText, visible }: StatPopoverProps) {
  const [data, setData]     = useState<SparklineData | null>(null)
  const [loading, setLoading] = useState(false)
  const [moduleKeys, setModuleKeys] = useState<Set<string> | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  // Metrics are module-gated per user — fetch the enabled set once
  useEffect(() => {
    fetch('/api/user/modules')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!mountedRef.current) return
        const list = Array.isArray(d) ? d : (d?.modules ?? [])
        setModuleKeys(new Set(list.map((m: { moduleKey?: string } | string) =>
          typeof m === 'string' ? m : (m.moduleKey ?? ''))))
      })
      .catch(() => { if (mountedRef.current) setModuleKeys(new Set()) })
  }, [])

  useEffect(() => {
    if (!visible || !alfredText) { setData(null); return }
    const metric = detectMetric(alfredText)
    if (!metric) { setData(null); return }
    if (!moduleKeys || !moduleKeys.has(METRIC_MODULE[metric])) { setData(null); return }

    setLoading(true)
    fetch(`/api/alfred/sparkline?metric=${metric}`)
      .then(r => r.ok ? r.json() : null)
      .then((json: { values: number[] } | null) => {
        if (!mountedRef.current || !json?.values?.length) return
        setData({ metric, values: json.values, ...METRIC_META[metric] })
      })
      .catch(() => {})
      .finally(() => { if (mountedRef.current) setLoading(false) })
  }, [alfredText, visible, moduleKeys])

  return (
    <AnimatePresence>
      {visible && data && !loading && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ duration: 0.16 }}
          className="mt-1.5 ml-7 rounded-xl px-3 py-2"
          style={{ background: 'rgba(200,160,72,0.05)', border: `1px solid ${data.color}28`, maxWidth: 192 }}
        >
          <p className="text-[9px] font-bold uppercase tracking-widest mb-1.5" style={{ color: data.color + 'AA' }}>
            {data.label}
          </p>
          <MiniSparkline values={data.values} color={data.color} type={data.type} />
          {data.values.length > 0 && (
            <p className="text-[9px] mt-1.5" style={{ color: 'var(--color-espresso-muted)' }}>
              Latest: <span className="font-semibold" style={{ color: data.color }}>
                {data.values[data.values.length - 1].toFixed(1)}{data.unit}
              </span>
            </p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
