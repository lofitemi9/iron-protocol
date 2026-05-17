import { HTMLAttributes } from 'react'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'warm' | 'espresso' | 'ghost'
  padding?: 'sm' | 'md' | 'lg'
}

export default function Card({ variant = 'warm', padding = 'md', className = '', children, ...props }: CardProps) {
  const base = variant === 'espresso' ? 'card-espresso' : variant === 'ghost' ? 'border border-sand rounded-2xl' : 'card-warm'
  const pad = padding === 'sm' ? 'p-5' : padding === 'lg' ? 'p-10' : 'p-6'
  return (
    <div className={`${base} ${pad} ${className}`} {...props}>
      {children}
    </div>
  )
}
