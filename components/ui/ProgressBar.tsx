interface ProgressBarProps {
  value: number
  max?: number
  color?: string
  height?: number
  className?: string
  showLabel?: boolean
  label?: string
}

export default function ProgressBar({ value, max = 100, color = 'var(--color-terracotta)', height = 6, className = '', showLabel, label }: ProgressBarProps) {
  const pct = max === 0 ? 0 : Math.min(Math.round((value / max) * 100), 100)
  return (
    <div className={`w-full ${className}`}>
      {(showLabel || label) && (
        <div className="flex justify-between items-center mb-1.5">
          {label && <span className="text-xs text-espresso-muted">{label}</span>}
          {showLabel && <span className="text-xs font-semibold text-espresso-light">{pct}%</span>}
        </div>
      )}
      <div className="progress-track" style={{ height }}>
        <div
          className="progress-fill"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  )
}
