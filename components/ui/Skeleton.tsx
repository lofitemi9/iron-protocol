'use client'

import type { CSSProperties } from 'react'

export interface SkeletonProps {
  /** Width — number (px) or any CSS length. Defaults to 100% */
  width?: number | string
  /** Height — number (px) or any CSS length. Defaults to 1rem */
  height?: number | string
  /** Border radius — number (px) or CSS length. Defaults to 8px */
  radius?: number | string
  /** Render as a circle (avatars, dots) — uses width as the diameter */
  circle?: boolean
  className?: string
  style?: CSSProperties
}

const dim = (v: number | string) => (typeof v === 'number' ? `${v}px` : v)

/** Single shimmering placeholder block. */
export function Skeleton({
  width = '100%',
  height = '1rem',
  radius = 8,
  circle = false,
  className = '',
  style,
}: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={`skeleton-shimmer block ${className}`}
      style={{
        width: circle ? dim(height) : dim(width),
        height: dim(height),
        borderRadius: circle ? '9999px' : dim(radius),
        ...style,
      }}
    />
  )
}

export interface SkeletonTextProps {
  /** Number of lines */
  lines?: number
  className?: string
}

/** A stack of text-line skeletons; the last line is shortened. */
export function SkeletonText({ lines = 3, className = '' }: SkeletonTextProps) {
  return (
    <div className={`space-y-2 ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height="0.8rem" width={i === lines - 1 ? '60%' : '100%'} />
      ))}
    </div>
  )
}

/** A card-shaped skeleton matching the .card-warm glass surface. */
export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      className={`p-4 rounded-2xl ${className}`}
      style={{ background: 'rgba(8,12,28,0.4)', border: '1px solid rgba(40,60,100,0.18)' }}
    >
      <div className="flex items-center gap-3 mb-3">
        <Skeleton circle height={28} />
        <Skeleton width="40%" height="0.9rem" />
      </div>
      <SkeletonText lines={2} />
    </div>
  )
}

export default Skeleton
