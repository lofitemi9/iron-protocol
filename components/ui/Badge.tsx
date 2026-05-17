interface BadgeProps {
  children: React.ReactNode
  variant?: 'gold' | 'terracotta' | 'olive' | 'sand' | 'rose'
  className?: string
}

export default function Badge({ children, variant = 'terracotta', className = '' }: BadgeProps) {
  const styles: Record<string, React.CSSProperties> = {
    gold: {
      background: 'rgba(200,160,72,0.12)',
      color: '#C8A048',
      border: '1px solid rgba(200,160,72,0.32)',
      textShadow: '0 0 10px rgba(200,160,72,0.5)',
      borderRadius: '20px',
      padding: '2px 10px',
      fontSize: '0.72rem',
      fontWeight: 700,
      letterSpacing: '0.06em',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      textTransform: 'uppercase' as const,
    },
    terracotta: {
      background: 'rgba(74,106,138,0.12)',
      color: '#6A8AAA',
      border: '1px solid rgba(74,106,138,0.28)',
      borderRadius: '20px',
      padding: '2px 10px',
      fontSize: '0.72rem',
      fontWeight: 600,
      letterSpacing: '0.04em',
    },
    olive: {
      background: 'rgba(74,106,90,0.12)',
      color: '#6A8A7A',
      border: '1px solid rgba(74,106,90,0.28)',
      borderRadius: '20px',
      padding: '2px 10px',
      fontSize: '0.72rem',
      fontWeight: 600,
    },
    sand: {
      background: 'rgba(130,160,200,0.08)',
      color: 'rgba(130,160,200,0.7)',
      border: '1px solid rgba(130,160,200,0.16)',
      borderRadius: '20px',
      padding: '2px 10px',
      fontSize: '0.72rem',
      fontWeight: 500,
    },
    rose: {
      background: 'rgba(200,96,112,0.10)',
      color: '#C86070',
      border: '1px solid rgba(200,96,112,0.28)',
      borderRadius: '20px',
      padding: '2px 10px',
      fontSize: '0.72rem',
      fontWeight: 600,
    },
  }

  return (
    <span style={styles[variant]} className={className}>
      {children}
    </span>
  )
}
