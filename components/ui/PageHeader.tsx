'use client'

import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface PageHeaderProps {
  /** Main title — rendered with the global .page-title treatment (auto-uppercased via CSS) */
  title: string
  /** Optional secondary line under the title */
  subtitle?: ReactNode
  /** Optional Lucide icon shown left of the title */
  icon?: LucideIcon
  /** Right-aligned actions (buttons, menus, etc.) */
  actions?: ReactNode
  /** Title size preset. Defaults to 'lg' */
  size?: 'md' | 'lg'
  className?: string
}

const SIZE: Record<'md' | 'lg', string> = {
  md: 'text-xl sm:text-2xl',
  lg: 'text-2xl sm:text-3xl',
}

/**
 * Consistent page header used across Founder + Anima pages.
 * Enforces the `.page-title` brand treatment instead of ad-hoc `text-xl` headings.
 */
export default function PageHeader({
  title,
  subtitle,
  icon: Icon,
  actions,
  size = 'lg',
  className = '',
}: PageHeaderProps) {
  return (
    <div className={`flex items-start justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          {Icon && (
            <span
              className="flex-shrink-0 flex items-center justify-center w-9 h-9 rounded-xl"
              style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.22)' }}
            >
              <Icon size={18} style={{ color: '#C8A048' }} strokeWidth={2} />
            </span>
          )}
          <h1 className={`page-title leading-tight ${SIZE[size]}`}>{title}</h1>
        </div>
        {subtitle && (
          <p className="mt-1.5 text-sm" style={{ color: 'rgba(130,160,200,0.55)' }}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
    </div>
  )
}
