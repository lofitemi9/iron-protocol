'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'

const THRESHOLD = 72  // px pulled before triggering

export default function PullToRefresh() {
  const router = useRouter()
  const startYRef = useRef<number | null>(null)
  const [pullDelta, setPullDelta] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (window.scrollY === 0) startYRef.current = e.touches[0].clientY
    }
    const onTouchMove = (e: TouchEvent) => {
      if (startYRef.current === null || window.scrollY > 0) return
      const delta = Math.max(0, e.touches[0].clientY - startYRef.current)
      setPullDelta(Math.min(delta, THRESHOLD * 1.5))
    }
    const onTouchEnd = () => {
      if (pullDelta >= THRESHOLD && !refreshing) {
        setRefreshing(true)
        router.refresh()
        setTimeout(() => { setRefreshing(false); setPullDelta(0) }, 1200)
      } else {
        setPullDelta(0)
      }
      startYRef.current = null
    }
    document.addEventListener('touchstart', onTouchStart, { passive: true })
    document.addEventListener('touchmove', onTouchMove, { passive: true })
    document.addEventListener('touchend', onTouchEnd)
    return () => {
      document.removeEventListener('touchstart', onTouchStart)
      document.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('touchend', onTouchEnd)
    }
  }, [pullDelta, refreshing, router])

  const visible = pullDelta > 8 || refreshing
  const progress = Math.min(1, pullDelta / THRESHOLD)

  if (!visible) return null

  return (
    <div
      className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center justify-center transition-all"
      style={{ opacity: progress, transform: `translateX(-50%) translateY(${refreshing ? 0 : (progress - 1) * 20}px)` }}
    >
      <div
        className="flex items-center gap-2 px-3 py-1.5 rounded-full"
        style={{ background: 'rgba(8,12,28,0.9)', border: '1px solid rgba(200,160,72,0.2)', backdropFilter: 'blur(12px)' }}
      >
        <Loader2
          size={12}
          className={refreshing ? 'animate-spin' : ''}
          style={{ color: '#C8A048', transform: refreshing ? undefined : `rotate(${progress * 270}deg)`, transition: 'transform 0.05s' }}
        />
        <span className="text-[10px] font-bold tracking-widest" style={{ color: 'rgba(200,160,72,0.7)' }}>
          {refreshing ? 'REFRESHING' : progress >= 1 ? 'RELEASE' : 'PULL TO REFRESH'}
        </span>
      </div>
    </div>
  )
}
