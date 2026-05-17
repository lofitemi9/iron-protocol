'use client'

import type { LucideIcon } from 'lucide-react'

export interface TabItem<T extends string = string> {
  id: T
  label: string
  icon?: LucideIcon
  /** Optional count badge shown after the label */
  count?: number
}

export interface TabsProps<T extends string = string> {
  tabs: TabItem<T>[]
  value: T
  onChange: (id: T) => void
  /** 'pill' = segmented control on a tinted track; 'underline' = minimal row */
  variant?: 'pill' | 'underline'
  className?: string
}

/**
 * Shared tab control. Replaces the copy-pasted tab pills across
 * tasks / finance / founder. Uses the global `.tab-active-amber` treatment.
 */
export default function Tabs<T extends string = string>({
  tabs,
  value,
  onChange,
  variant = 'pill',
  className = '',
}: TabsProps<T>) {
  if (variant === 'underline') {
    return (
      <div className={`flex gap-1 overflow-x-auto no-scrollbar ${className}`} role="tablist">
        {tabs.map(t => {
          const active = t.id === value
          const Icon = t.icon
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              onClick={() => onChange(t.id)}
              className="relative px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-1.5"
              style={{ color: active ? '#C8A048' : 'rgba(130,160,200,0.6)' }}
            >
              {Icon && <Icon size={14} />}
              {t.label}
              {typeof t.count === 'number' && (
                <span className="text-[10px] tabular-nums opacity-70">{t.count}</span>
              )}
              {active && (
                <span
                  className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full"
                  style={{ background: '#C8A048', boxShadow: '0 0 8px rgba(200,160,72,0.5)' }}
                />
              )}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div
      className={`flex gap-1 p-1 rounded-xl w-fit max-w-full overflow-x-auto no-scrollbar ${className}`}
      style={{ background: 'rgba(8,15,30,0.5)', border: '1px solid rgba(40,60,100,0.25)' }}
      role="tablist"
    >
      {tabs.map(t => {
        const active = t.id === value
        const Icon = t.icon
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap flex items-center gap-1.5 ${
              active ? 'tab-active-amber' : 'hover:opacity-90'
            }`}
            style={active ? undefined : { color: 'rgba(130,160,200,0.6)' }}
          >
            {Icon && <Icon size={14} />}
            {t.label}
            {typeof t.count === 'number' && (
              <span className="text-[10px] tabular-nums opacity-70">{t.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
