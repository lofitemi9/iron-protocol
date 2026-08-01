/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { Mic, CheckCircle2, Loader2, Trash2, Brain, MicOff } from 'lucide-react'
import Button from '@/components/ui/Button'
import { wakeModelKey, wakeTransferName } from '@/lib/wake-word'

const TARGET_SAMPLES = 8

// Module-level base recognizer cache — expensive to reload
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _base: any = null
let _baseLoaded = false

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getBase(): Promise<any> {
  if (!_base) {
    const sc = await import('@tensorflow-models/speech-commands')
    _base = sc.create('BROWSER_FFT')
  }
  if (!_baseLoaded) {
    await _base.ensureModelLoaded()
    _baseLoaded = true
  }
  return _base
}

type Phase = 'idle' | 'loading-base' | 'recording-wake' | 'recording-bg' | 'training' | 'done' | 'error'

export default function WakeWordTrainer({ onTrained }: { onTrained?: () => void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [wakeCount, setWakeCount] = useState(0)
  const [bgCount, setBgCount] = useState(0)
  const [epoch, setEpoch] = useState(0)
  const [trained, setTrained] = useState(false)
  const [errMsg, setErrMsg] = useState<string | null>(null)
  const [aiName, setAiName] = useState('Anima')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const transferRef = useRef<any>(null)

  useEffect(() => {
    fetch('/api/user/config')
      .then(r => r.ok ? r.json() : null)
      .then(cfg => { if (cfg?.aiName) setAiName(cfg.aiName) })
      .catch(() => {})
  }, [])

  const modelKey = wakeModelKey(aiName)
  const transferName = wakeTransferName(aiName)
  const wakeLabel = aiName.toLowerCase()

  // Check if a trained model already exists in IndexedDB
  useEffect(() => {
    import('@tensorflow/tfjs').then(tf => {
      tf.io.listModels().then(models => {
        setTrained(modelKey in models)
      }).catch(() => {})
    }).catch(() => {})
  }, [modelKey])

  const ensureTransfer = useCallback(async () => {
    if (transferRef.current) return transferRef.current
    setPhase('loading-base')
    const base = await getBase()
    transferRef.current = base.createTransfer(transferName)
    setPhase('idle')
    return transferRef.current
  }, [transferName])

  const recordWake = useCallback(async () => {
    if (wakeCount >= TARGET_SAMPLES) return
    try {
      const transfer = await ensureTransfer()
      setPhase('recording-wake')
      await transfer.collectExample(wakeLabel)
      const counts = transfer.countExamples() as Record<string, number>
      setWakeCount(counts[wakeLabel] ?? 0)
      setPhase('idle')
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e))
      setPhase('error')
    }
  }, [wakeCount, ensureTransfer, wakeLabel])

  const recordBackground = useCallback(async () => {
    if (bgCount >= TARGET_SAMPLES) return
    try {
      const transfer = await ensureTransfer()
      setPhase('recording-bg')
      await transfer.collectExample('_background_noise_')
      const counts = transfer.countExamples() as Record<string, number>
      setBgCount(counts['_background_noise_'] ?? 0)
      setPhase('idle')
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e))
      setPhase('error')
    }
  }, [bgCount, ensureTransfer])

  const train = useCallback(async () => {
    if (!transferRef.current) return
    try {
      setPhase('training')
      setEpoch(0)
      await transferRef.current.train({
        epochs: 25,
        callback: {
          onEpochEnd: async (ep: number) => setEpoch(ep + 1),
        },
      })
      await transferRef.current.save(modelKey)
      setTrained(true)
      setPhase('done')
      onTrained?.()
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e))
      setPhase('error')
    }
  }, [onTrained, modelKey])

  const clearModel = useCallback(async () => {
    try {
      const tf = await import('@tensorflow/tfjs')
      await tf.io.removeModel(modelKey)
    } catch { /* already gone */ }
    transferRef.current = null
    setTrained(false)
    setWakeCount(0)
    setBgCount(0)
    setPhase('idle')
    setErrMsg(null)
  }, [modelKey])

  const canTrain = wakeCount >= TARGET_SAMPLES && bgCount >= TARGET_SAMPLES
  const busy = phase === 'loading-base' || phase === 'recording-wake' || phase === 'recording-bg' || phase === 'training'

  return (
    <div className="space-y-4">

      {/* Trained status banner */}
      {trained && phase !== 'training' && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg"
          style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.18)' }}>
          <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: '#34d399' }} />
          <span className="text-xs" style={{ color: 'rgba(52,211,153,0.85)' }}>
            {aiName} recognises your voice locally, no Groq calls
          </span>
          <button onClick={clearModel}
            className="ml-auto flex items-center gap-1 text-[10px] transition-opacity hover:opacity-70"
            style={{ color: 'rgba(200,96,112,0.7)' }}>
            <Trash2 className="w-3 h-3" /> Clear
          </button>
        </div>
      )}

      {/* Instructions */}
      <p className="text-[11px] leading-relaxed" style={{ color: 'rgba(130,160,200,0.55)' }}>
        Record 8 samples of you saying <span style={{ color: '#C8A048' }}>&ldquo;{aiName}&rdquo;</span> and 8 seconds of silence.
        Training runs in your browser — nothing leaves your device.
      </p>

      {/* Sample collection */}
      <div className="grid grid-cols-2 gap-3">

        {/* Wake word samples */}
        <div className="space-y-2">
          <div className="text-[10px] font-mono tracking-[0.2em] uppercase" style={{ color: 'rgba(200,160,72,0.6)' }}>
            Say &ldquo;{aiName}&rdquo;
          </div>
          <div className="flex gap-1">
            {Array.from({ length: TARGET_SAMPLES }).map((_, i) => (
              <div key={i} className="h-1 flex-1 rounded-full transition-colors"
                style={{ background: i < wakeCount ? '#C8A048' : 'rgba(255,255,255,0.08)' }} />
            ))}
          </div>
          <Button
            variant={wakeCount >= TARGET_SAMPLES ? 'ghost' : 'secondary'}
            size="sm"
            className="w-full"
            disabled={busy || wakeCount >= TARGET_SAMPLES}
            onClick={recordWake}
          >
            {phase === 'loading-base' ? (
              <><Loader2 className="w-3 h-3 animate-spin" /> Loading…</>
            ) : phase === 'recording-wake' ? (
              <><Mic className="w-3 h-3" style={{ color: '#C8A048' }} /> Listening…</>
            ) : wakeCount >= TARGET_SAMPLES ? (
              <><CheckCircle2 className="w-3 h-3" /> Done</>
            ) : (
              <><Mic className="w-3 h-3" /> Record {wakeCount}/{TARGET_SAMPLES}</>
            )}
          </Button>
        </div>

        {/* Background samples */}
        <div className="space-y-2">
          <div className="text-[10px] font-mono tracking-[0.2em] uppercase" style={{ color: 'rgba(130,160,200,0.45)' }}>
            Stay Silent
          </div>
          <div className="flex gap-1">
            {Array.from({ length: TARGET_SAMPLES }).map((_, i) => (
              <div key={i} className="h-1 flex-1 rounded-full transition-colors"
                style={{ background: i < bgCount ? 'rgba(130,160,200,0.5)' : 'rgba(255,255,255,0.08)' }} />
            ))}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            disabled={busy || bgCount >= TARGET_SAMPLES}
            onClick={recordBackground}
          >
            {phase === 'recording-bg' ? (
              <><MicOff className="w-3 h-3" /> Recording…</>
            ) : bgCount >= TARGET_SAMPLES ? (
              <><CheckCircle2 className="w-3 h-3" /> Done</>
            ) : (
              <><MicOff className="w-3 h-3" /> Record {bgCount}/{TARGET_SAMPLES}</>
            )}
          </Button>
        </div>
      </div>

      {/* Train button */}
      <Button
        variant="primary"
        className="w-full"
        disabled={!canTrain || busy}
        loading={phase === 'training'}
        onClick={train}
      >
        {phase === 'training' ? (
          <>Training… {epoch}/25</>
        ) : phase === 'done' ? (
          <><CheckCircle2 className="w-4 h-4" /> Trained</>
        ) : (
          <><Brain className="w-4 h-4" /> Train model</>
        )}
      </Button>

      {/* Training progress bar */}
      {phase === 'training' && (
        <div className="w-full rounded-full overflow-hidden" style={{ height: '3px', background: 'rgba(255,255,255,0.06)' }}>
          <div className="h-full rounded-full transition-all duration-300"
            style={{ width: `${(epoch / 25) * 100}%`, background: 'linear-gradient(90deg, #8A6828, #C8A048)' }} />
        </div>
      )}

      {/* Error */}
      {phase === 'error' && errMsg && (
        <p className="text-xs" style={{ color: '#C86070' }}>{errMsg}</p>
      )}

      {/* Start over */}
      {(wakeCount > 0 || bgCount > 0 || phase === 'done' || phase === 'error') && (
        <button
          onClick={clearModel}
          disabled={busy}
          className="flex items-center gap-1.5 text-[10px] font-mono tracking-wider uppercase transition-opacity hover:opacity-70 disabled:opacity-30"
          style={{ color: 'rgba(200,96,112,0.6)' }}
        >
          <Trash2 className="w-3 h-3" /> Start over
        </button>
      )}
    </div>
  )
}
