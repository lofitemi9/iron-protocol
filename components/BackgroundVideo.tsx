'use client'

import { useEffect, useRef } from 'react'

export default function BackgroundVideo() {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.play().catch(() => {
      // autoplay blocked — try again on first user gesture
      const resume = () => { v.play().catch(() => {}); document.removeEventListener('touchstart', resume); document.removeEventListener('click', resume) }
      document.addEventListener('touchstart', resume, { once: true })
      document.addEventListener('click', resume, { once: true })
    })
  }, [])

  return (
    <video
      ref={ref}
      autoPlay muted loop playsInline preload="auto"
      className="anima-bg-video fixed inset-0 w-full h-full object-cover"
      style={{ zIndex: 0, pointerEvents: 'none' }}
    >
      <source src="/bg.mp4" type="video/mp4" />
    </video>
  )
}
