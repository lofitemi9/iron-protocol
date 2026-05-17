'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { GraduationCap } from 'lucide-react'
import { TOUR_DONE_KEY } from '@/components/tutorial/GuidedTour'

type UserConfig = { name: string; businessName: string; accentColor: string }

export default function TopNav() {
  const [config, setConfig] = useState<UserConfig | null>(null)
  const [tourSeen, setTourSeen] = useState(true) // pulse only until first completion

  useEffect(() => {
    fetch('/api/user/config')
      .then(r => r.ok ? r.json() : null)
      .then((d: UserConfig | null) => { if (d?.name) setConfig(d) })
      .catch(() => {})
    try { setTourSeen(localStorage.getItem(TOUR_DONE_KEY) === 'true') } catch { /* ignore */ }
  }, [])

  const name = config?.name ?? 'Manifest'
  const subtitle = config?.businessName?.trim() ?? ''
  const accent = config?.accentColor ?? '#C8A048'

  return (
    <header className="topnav-bg fixed top-0 left-0 right-0 z-40 h-12 flex items-center justify-between px-5 md:px-6">
      <Link href="/" className="flex-shrink-0">
        <h1
          className="font-brand text-xl leading-none tracking-[0.08em]"
          style={{ color: accent, textShadow: `0 0 20px ${accent}80` }}
        >
          manifest.
        </h1>
        <p className="text-[7px] tracking-[0.28em] font-bold uppercase" style={{ color: `${accent}47` }}>
          {subtitle}
        </p>
      </Link>

      <div className="flex items-center gap-2.5 flex-shrink-0">
        {config && (
          <button
            data-tour="tour-button"
            onClick={() => {
              setTourSeen(true)
              window.dispatchEvent(new CustomEvent('manifest:start-tour'))
            }}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg transition-opacity hover:opacity-85"
            style={{
              background: `${accent}12`,
              border: `1px solid ${accent}3D`,
              color: `${accent}CC`,
              animation: tourSeen ? undefined : 'amber-pulse 2s ease-in-out infinite',
            }}
            aria-label="Dashboard tutorial"
            title="Dashboard tutorial"
          >
            <GraduationCap size={13} />
            <span className="hidden md:inline text-[10px] font-semibold tracking-[0.14em] uppercase">Dashboard Tutorial</span>
          </button>
        )}
        <div
          className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg"
          style={{ background: `${accent}12`, border: `1px solid ${accent}24` }}
        >
          <span className="w-1.5 h-1.5 rounded-full animate-amber-pulse" style={{ background: accent }} />
          <span className="text-[10px] font-semibold tracking-[0.16em] uppercase" style={{ color: `${accent}B3` }}>
            {name}
          </span>
        </div>
      </div>
    </header>
  )
}
