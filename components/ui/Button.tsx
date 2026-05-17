import { ButtonHTMLAttributes } from 'react'
import { motion } from 'framer-motion'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold'
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
}

export default function Button({ variant = 'primary', size = 'md', loading, children, className = '', disabled, ...props }: ButtonProps) {
  const base = 'inline-flex items-center justify-center gap-2 font-bold tracking-wide transition-all duration-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed uppercase'

  const variants: Record<string, { className: string; style?: React.CSSProperties }> = {
    primary: {
      className: '',
      style: {
        background: 'linear-gradient(135deg, #D4B060 0%, #8A6828 100%)',
        color: '#E8EEF8',
        border: '1px solid rgba(200,160,72,0.5)',
        boxShadow: '0 4px 20px rgba(200,160,72,0.25), inset 0 1px 0 rgba(255,255,255,0.08)',
        letterSpacing: '0.08em',
      },
    },
    gold: {
      className: '',
      style: {
        background: 'linear-gradient(135deg, #C8A048 0%, #7A5818 100%)',
        color: '#E8EEF8',
        border: '1px solid rgba(200,160,72,0.5)',
        boxShadow: '0 4px 24px rgba(200,160,72,0.30)',
        letterSpacing: '0.08em',
      },
    },
    secondary: {
      className: '',
      style: {
        background: 'rgba(200,160,72,0.08)',
        color: 'rgba(200,160,72,0.85)',
        border: '1px solid rgba(200,160,72,0.20)',
        backdropFilter: 'blur(12px)',
        letterSpacing: '0.06em',
      },
    },
    ghost: {
      className: '',
      style: {
        background: 'rgba(130,160,200,0.06)',
        color: 'rgba(130,160,200,0.65)',
        border: '1px solid rgba(130,160,200,0.14)',
        backdropFilter: 'blur(12px)',
        letterSpacing: '0.04em',
      },
    },
    danger: {
      className: '',
      style: {
        background: 'rgba(200,96,112,0.12)',
        color: '#C86070',
        border: '1px solid rgba(200,96,112,0.30)',
        backdropFilter: 'blur(12px)',
        letterSpacing: '0.06em',
      },
    },
  }

  const sizes: Record<string, string> = {
    sm: 'px-3 py-1.5 text-xs rounded-lg',
    md: 'px-4 py-2 text-sm rounded-xl',
    lg: 'px-6 py-3 text-base rounded-xl',
  }

  const v = variants[variant]

  return (
    <motion.button
      whileHover={{ scale: 1.02, opacity: 0.9 }}
      whileTap={{ scale: 0.96 }}
      className={`${base} ${v.className} ${sizes[size]} ${className}`}
      style={v.style}
      disabled={disabled || loading}
      {...(props as object)}
    >
      {loading && <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />}
      {children}
    </motion.button>
  )
}
