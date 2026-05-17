'use client'

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface EmptyStateProps {
  /** Lucide icon shown in the halo */
  icon?: LucideIcon
  title: string
  description?: ReactNode
  /** Primary action (usually a button) */
  action?: ReactNode
  /** Compact padding for inline/in-card empties */
  compact?: boolean
  className?: string
}

/**
 * Consistent empty state. Replaces ad-hoc "No X yet" strings scattered
 * across Founder + Anima pages.
 */
export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${compact ? 'py-8 px-4' : 'py-16 px-6'} ${className}`}
    >
      {Icon && (
        <div
          className="flex items-center justify-center rounded-2xl mb-4"
          style={{
            width: compact ? 48 : 64,
            height: compact ? 48 : 64,
            background: 'radial-gradient(circle, rgba(200,160,72,0.12) 0%, rgba(200,160,72,0.03) 70%)',
            border: '1px solid rgba(200,160,72,0.18)',
          }}
        >
          <Icon size={compact ? 22 : 28} style={{ color: 'rgba(200,160,72,0.7)' }} strokeWidth={1.75} />
        </div>
      )}
      <p
        className={`font-semibold ${compact ? 'text-sm' : 'text-base'}`}
        style={{ color: 'rgba(200,215,235,0.9)' }}
      >
        {title}
      </p>
      {description && (
        <p
          className={`mt-1.5 max-w-sm ${compact ? 'text-xs' : 'text-sm'}`}
          style={{ color: 'rgba(130,160,200,0.5)' }}
        >
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
