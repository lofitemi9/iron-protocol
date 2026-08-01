/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
'use client'

import { useRef, useEffect, useState, useCallback } from 'react'

export type OrbStatus = 'idle' | 'listening' | 'recording' | 'transcribing' | 'thinking' | 'speaking' | 'error'
export type OrbMode = 'quick' | 'long' | 'class'

interface JarvisOrbProps {
  status: OrbStatus
  mode: OrbMode
  micAnalyserRef: { current: AnalyserNode | null }
  ttsAnalyserRef: { current: AnalyserNode | null }
  size?: number
}

const MODE_COLOR: Record<OrbMode, string> = {
  quick:  '#C8A048',
  long:   '#6496DC',
  class:  '#5ABF8A',
}

const NUM_BARS = 24

export default function JarvisOrb({ status, mode, micAnalyserRef, ttsAnalyserRef, size = 56 }: JarvisOrbProps) {
  const [bars, setBars]         = useState<number[]>(() => Array(NUM_BARS).fill(0))
  const [amplitude, setAmplitude] = useState(0)
  const [phase, setPhase]       = useState(0)
  const rafRef   = useRef<number | null>(null)
  const phaseRef = useRef(0)

  const color  = MODE_COLOR[mode]
  const R      = size / 2
  const coreR  = R * 0.36
  const maxBarH = R * 0.30
  const hasBars = status === 'recording' || status === 'speaking'
  const isSpinning = status === 'thinking' || status === 'transcribing'

  const animate = useCallback(() => {
    phaseRef.current += 0.038

    if (status === 'recording' && micAnalyserRef.current) {
      const mic  = micAnalyserRef.current
      const fBuf = new Uint8Array(mic.frequencyBinCount)
      mic.getByteFrequencyData(fBuf)
      const step = Math.max(1, Math.floor(fBuf.length / NUM_BARS))
      const newBars = Array.from({ length: NUM_BARS }, (_, i) => {
        const idx = Math.min(i * step, fBuf.length - 1)
        return (fBuf[idx] ?? 0) / 255
      })
      setBars(newBars)
      const tBuf = new Float32Array(mic.fftSize)
      mic.getFloatTimeDomainData(tBuf)
      const rms = Math.sqrt(tBuf.reduce((s, v) => s + v * v, 0) / tBuf.length)
      setAmplitude(Math.min(1, rms * 10))
    } else if (status === 'speaking' && ttsAnalyserRef.current) {
      const tts  = ttsAnalyserRef.current
      const fBuf = new Uint8Array(tts.frequencyBinCount)
      tts.getByteFrequencyData(fBuf)
      const step = Math.max(1, Math.floor(fBuf.length / NUM_BARS))
      const newBars = Array.from({ length: NUM_BARS }, (_, i) => {
        const idx = Math.min(i * step, fBuf.length - 1)
        return (fBuf[idx] ?? 0) / 255
      })
      setBars(newBars)
      const avg = fBuf.reduce((s, v) => s + v, 0) / fBuf.length
      setAmplitude(Math.min(1, avg / 55))
    } else {
      setBars(Array(NUM_BARS).fill(0))
      const p = phaseRef.current
      if (status === 'idle')         setAmplitude(0.22 + 0.10 * Math.sin(p * 0.7))
      else if (isSpinning)           setAmplitude(0.45 + 0.28 * Math.abs(Math.sin(p * 1.2)))
      else if (status === 'listening') setAmplitude(0.28 + 0.14 * Math.sin(p * 0.9))
      else                           setAmplitude(0.18)
    }

    setPhase(phaseRef.current)
    rafRef.current = requestAnimationFrame(animate)
  }, [status, micAnalyserRef, ttsAnalyserRef, isSpinning])

  useEffect(() => {
    rafRef.current = requestAnimationFrame(animate)
    return () => { if (rafRef.current !== null) cancelAnimationFrame(rafRef.current) }
  }, [animate])

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ display: 'block', overflow: 'visible', flexShrink: 0 }}
    >
      {/* Outer ambient glow */}
      <circle
        cx={R} cy={R} r={coreR + (hasBars ? 8 : 5)}
        fill="none"
        stroke={color}
        strokeWidth={hasBars ? 3 : 2}
        opacity={amplitude * (hasBars ? 0.55 : 0.30)}
        style={{ filter: 'blur(4px)' }}
      />

      {/* Frequency bars (recording / speaking) */}
      {hasBars && bars.map((val, i) => {
        const angle = (i / NUM_BARS) * Math.PI * 2 - Math.PI / 2
        const h    = maxBarH * (0.08 + 0.92 * val)
        const innerR = coreR + 3
        const outerR = innerR + h
        return (
          <line
            key={i}
            x1={R + Math.cos(angle) * innerR}
            y1={R + Math.sin(angle) * innerR}
            x2={R + Math.cos(angle) * outerR}
            y2={R + Math.sin(angle) * outerR}
            stroke={color}
            strokeWidth={size * 0.024}
            strokeLinecap="round"
            opacity={0.25 + 0.75 * val}
          />
        )
      })}

      {/* Spinning arcs (thinking / transcribing) */}
      {isSpinning && [0, 1, 2].map(i => {
        const arcR     = coreR + 6
        const start    = phase * 1.5 + (i * Math.PI * 2) / 3
        const arcLen   = Math.PI * 0.50
        const end      = start + arcLen
        const x1 = R + Math.cos(start) * arcR
        const y1 = R + Math.sin(start) * arcR
        const x2 = R + Math.cos(end) * arcR
        const y2 = R + Math.sin(end) * arcR
        return (
          <path
            key={i}
            d={`M ${x1} ${y1} A ${arcR} ${arcR} 0 0 1 ${x2} ${y2}`}
            fill="none"
            stroke={color}
            strokeWidth={1.5}
            strokeLinecap="round"
            opacity={0.5}
          />
        )
      })}

      {/* Core fill */}
      <circle
        cx={R} cy={R} r={coreR}
        fill={color}
        opacity={0.07 + 0.10 * amplitude}
      />

      {/* Core ring */}
      <circle
        cx={R} cy={R} r={coreR}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        opacity={0.22 + 0.48 * amplitude}
      />

      {/* Center dot — pulses with amplitude */}
      <circle
        cx={R} cy={R}
        r={coreR * (0.15 + 0.06 * Math.sin(phase * 1.8))}
        fill={color}
        opacity={0.70 + 0.30 * amplitude}
      />
    </svg>
  )
}
