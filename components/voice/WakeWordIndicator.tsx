'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import type { MicVAD as MicVADType } from '@ricky0123/vad-web'
import { motion, AnimatePresence } from 'framer-motion'
import { MicOff } from 'lucide-react'
import { isLikelyWakeSpeech } from '@/lib/audio/wake-clip-quality'
import {
  WAKE_GARBAGE_PAUSE_MS,
  WAKE_GARBAGE_REJECT_REASONS,
  WAKE_GARBAGE_THRESHOLD,
  WAKE_MIN_BLOB_BYTES,
  wakeModelKey,
  wakeTransferName,
} from '@/lib/wake-word'

type WakeState = 'off' | 'listening' | 'checking' | 'detected'

const STORAGE_KEY      = 'alfred-wake-enabled'
const COOLDOWN_MATCH       = 4000   // ms between checks after a successful wake match (prevent double-trigger)
const COOLDOWN_MISS        = 800    // ms between checks after a miss (allow quick retry)
const MIN_SPEECH_MS        = 250    // 250ms covers 1-syllable wake words (sage, aria); 500ms was too long
const MIN_BLOB_BYTES       = WAKE_MIN_BLOB_BYTES
const MUSIC_PAUSE_THRESHOLD = 5     // consecutive sustained_music clips before pausing
const MUSIC_PAUSE_MS        = 60_000 // pause duration after music circuit-breaker trips

// Module-level TF.js base recognizer — loaded once, reused across re-renders
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _tfBase: any = null
let _tfBaseLoaded = false
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getTfBase(): Promise<any> {
  if (!_tfBase) {
    const sc = await import('@tensorflow-models/speech-commands')
    _tfBase = sc.create('BROWSER_FFT')
  }
  if (!_tfBaseLoaded) {
    await _tfBase.ensureModelLoaded()
    _tfBaseLoaded = true
  }
  return _tfBase
}

export default function WakeWordIndicator() {
  const [wakeState, setWakeState] = useState<WakeState>('off')
  const [classActive, setClassActive] = useState(false)
  const [lastMissTranscript, setLastMissTranscript] = useState('')
  const [aiName, setAiName] = useState('Anima')
  const missTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const aiNameRef = useRef('Anima')

  useEffect(() => {
    fetch('/api/user/config')
      .then(r => r.ok ? r.json() : null)
      .then(cfg => {
        if (cfg?.aiName) {
          setAiName(cfg.aiName)
          aiNameRef.current = cfg.aiName
        }
      })
      .catch(() => {})
  }, [])

  const enabledRef      = useRef(false)
  const pausedRef       = useRef(false)
  const lastCheckRef    = useRef(0)
  const lastMatchRef    = useRef(0)
  const hasTfModelRef   = useRef(false)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tfRecognizerRef  = useRef<any>(null)
  const micVadRef        = useRef<MicVADType | null>(null)
  const garbageCountRef  = useRef(0)
  const garbagePauseUntilRef = useRef(0)
  const musicCountRef    = useRef(0)   // pre-STT music clip rejections
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const startListeningRef = useRef<() => Promise<void>>(null as any)

  const teardown = useCallback(() => {
    micVadRef.current?.destroy().catch(() => {})
    micVadRef.current = null
    try { tfRecognizerRef.current?.stopListening() } catch { /* ignore */ }
    tfRecognizerRef.current = null
  }, [])

  const startListening = useCallback(async () => {
    if (!enabledRef.current) return
    teardown()

    // TF.js path — local phoneme inference, no network calls, trained on user's own voice
    const tfModelKey = wakeModelKey(aiNameRef.current)
    const tfTransfer = wakeTransferName(aiNameRef.current)
    const wakeLabel  = aiNameRef.current.toLowerCase()
    if (hasTfModelRef.current) {
      setWakeState('listening')
      try {
        const base = await getTfBase()
        const transfer = base.createTransfer(tfTransfer)
        await transfer.load(tfModelKey)
        tfRecognizerRef.current = transfer
        const labels: string[] = transfer.wordLabels() ?? []
        const wakeIdx = labels.indexOf(wakeLabel)
        if (wakeIdx < 0) throw new Error(`${wakeLabel} label not found in model (labels: ${labels.join(', ') || 'none'})`)
        transfer.listen(
          (result: { scores: Float32Array | number[] }) => {
            if (!enabledRef.current || pausedRef.current) return
            const scores = Array.from(result.scores as Float32Array)
            if (wakeIdx >= 0 && scores[wakeIdx] > 0.85) {
              console.log('[WakeWord] TF.js detected — score:', scores[wakeIdx].toFixed(3))
              setWakeState('detected')
              window.dispatchEvent(new CustomEvent('alfred:wake'))
              teardown()
            }
          },
          { probabilityThreshold: 0.75, overlapFactor: 0.5 }
        )
        return
      } catch (e) {
        console.error('[WakeWord] TF.js failed, falling back to Silero VAD:', e)
        hasTfModelRef.current = false
        if (e instanceof Error && e.message.includes('label not found')) {
          import('@tensorflow/tfjs').then(tf => tf.io.removeModel(tfModelKey)).catch(() => {})
        }
      }
    }

    // Silero VAD path — neural-net speech classifier, rejects music/ambient noise natively
    console.log('[WakeWord] starting Silero VAD…')
    setWakeState('listening')
    try {
      const { MicVAD, utils } = await import('@ricky0123/vad-web')
      const { ort } = await import('@ricky0123/vad-web/dist/real-time-vad')
      ort.env.wasm.numThreads = 1
      const vad = await MicVAD.new({
        baseAssetPath:           '/vad/',
        onnxWASMBasePath:        '/vad/',
        model:                   'legacy',
        positiveSpeechThreshold: 0.90,  // raised from 0.78 — music vocals rarely score >0.90; directed speech does
        minSpeechMs:             MIN_SPEECH_MS,
        startOnLoad:             true,
        onSpeechEnd: async (audio: Float32Array) => {
          if (!enabledRef.current || pausedRef.current) return
          const now = Date.now()
          if (now < garbagePauseUntilRef.current) return
          // After a match: long cooldown to prevent double-triggering the same utterance.
          // After a miss: short cooldown so user can retry immediately without waiting 5s.
          const sinceMatch = now - lastMatchRef.current
          const sinceCheck = now - lastCheckRef.current
          if (sinceMatch < COOLDOWN_MATCH) return
          if (sinceCheck < COOLDOWN_MISS) return
          // ~16kHz PCM — require ≥250ms of speech before hitting STT
          if (audio.length < 4000) {
            console.log('[WakeWord] clip too short — skipping STT')
            return
          }
          // Music keeps Silero VAD in speech mode → clips can be 3–30 s long.
          // The user's voice is always the loudest spike; find the 20ms frame with
          // maximum energy, then extract a 2 s window centred there for STT.
          const LONG_CLIP_THRESHOLD = 16000 * 2.5
          const EXTRACT_WINDOW     = 16000 * 2
          let audioForStt = audio
          if (audio.length > LONG_CLIP_THRESHOLD) {
            const SCAN_FRAME = 320  // 20 ms @ 16 kHz
            let maxEnergy = 0, peakSample = 0
            for (let i = 0; i + SCAN_FRAME <= audio.length; i += SCAN_FRAME) {
              let energy = 0
              for (let j = 0; j < SCAN_FRAME; j++) energy += audio[i + j]! ** 2
              if (energy > maxEnergy) { maxEnergy = energy; peakSample = i }
            }
            const halfWin = Math.floor(EXTRACT_WINDOW / 2)
            const start = Math.max(0, peakSample - halfWin)
            audioForStt = audio.slice(start, Math.min(audio.length, start + EXTRACT_WINDOW))
            console.log(`[WakeWord] ${(audio.length / 16000).toFixed(1)}s clip → peak at ${(peakSample / 16000).toFixed(2)}s, extracting 2s window`)
          }
          const clipQuality = isLikelyWakeSpeech(audioForStt)
          if (!clipQuality.ok) {
            console.log('[WakeWord] clip rejected — skipping STT:', clipQuality.reason)
            if (clipQuality.reason === 'sustained_music') {
              musicCountRef.current += 1
              if (musicCountRef.current >= MUSIC_PAUSE_THRESHOLD) {
                garbagePauseUntilRef.current = Date.now() + MUSIC_PAUSE_MS
                musicCountRef.current = 0
                console.log(`[WakeWord] music x${MUSIC_PAUSE_THRESHOLD} — pausing ${MUSIC_PAUSE_MS / 1000}s`)
              }
            } else {
              musicCountRef.current = 0
            }
            if (enabledRef.current && !pausedRef.current) setWakeState('listening')
            return
          }
          musicCountRef.current = 0
          lastCheckRef.current = now
          setWakeState('checking')
          try {
            const wavBuf   = utils.encodeWAV(audioForStt)
            if (wavBuf.byteLength < MIN_BLOB_BYTES) {
              console.log(`[WakeWord] WAV too small (${wavBuf.byteLength}B) — skipping STT`)
              if (enabledRef.current && !pausedRef.current) setWakeState('listening')
              return
            }
            const audioData = utils.arrayBufferToBase64(wavBuf)
            const res = await fetch('/api/wake', {
              method:  'POST',
              headers: { 'Content-Type': 'application/json' },
              body:    JSON.stringify({ audioData, mimeType: 'audio/wav', wakeWord: aiNameRef.current }),
            })
            const { keyword, transcript, rejectReason } = await res.json() as {
              keyword?: boolean
              transcript?: string
              rejectReason?: string
            }
            console.log('[WakeWord] transcript:', transcript, '| keyword:', keyword, rejectReason ? `| reason: ${rejectReason}` : '')
            if (keyword) {
              garbageCountRef.current = 0
              musicCountRef.current = 0
              lastMatchRef.current = Date.now()
              setLastMissTranscript('')
              setWakeState('detected')
              window.dispatchEvent(new CustomEvent('alfred:wake', { detail: { transcript } }))
              teardown()
              return
            }
            // Circuit breaker: ambient TV hallucinations (non-English / too long / anima not primary)
            const isGarbage =
              rejectReason != null &&
              (WAKE_GARBAGE_REJECT_REASONS as readonly string[]).includes(rejectReason)
            if (isGarbage) {
              garbageCountRef.current += 1
              if (garbageCountRef.current >= WAKE_GARBAGE_THRESHOLD) {
                garbagePauseUntilRef.current = Date.now() + WAKE_GARBAGE_PAUSE_MS
                garbageCountRef.current = 0
                console.log(`[WakeWord] ${WAKE_GARBAGE_THRESHOLD} ambient rejects — pausing ${WAKE_GARBAGE_PAUSE_MS / 1000}s`)
              }
            } else {
              garbageCountRef.current = 0
            }
            // Show what was heard for 3s so the user can see why it didn't trigger
            if (transcript) {
              setLastMissTranscript(transcript)
              if (missTimerRef.current) clearTimeout(missTimerRef.current)
              missTimerRef.current = setTimeout(() => setLastMissTranscript(''), 3000)
            }
          } catch (e) {
            console.log('[WakeWord] check error:', e)
          }
          if (enabledRef.current && !pausedRef.current) setWakeState('listening')
        },
        onVADMisfire: () => console.log('[WakeWord] Silero: misfire (too short for wake word)'),
      })
      micVadRef.current = vad
    } catch (e) {
      console.error('[WakeWord] Silero VAD failed, will retry in 1.5s:', e)
      setWakeState('off')
      // Retry once — mic may still be held by a just-closed VoiceLogger session
      setTimeout(() => {
        if (enabledRef.current && !micVadRef.current) startListeningRef.current?.()
      }, 1500)
    }
  }, [teardown])

  // Keep startListeningRef current so the VAD retry closure always calls the latest version
  useEffect(() => { startListeningRef.current = startListening }, [startListening])

  useEffect(() => {
    const onIdle = () => {
      pausedRef.current = false
      if (enabledRef.current) {
        console.log('[WakeWord] VoiceLogger idle — restarting listener')
        startListening()
      }
    }
    const onActive = () => {
      pausedRef.current = true
      micVadRef.current?.pause().catch(() => {})
    }
    window.addEventListener('alfred:idle',   onIdle)
    window.addEventListener('alfred:active', onActive)
    return () => {
      window.removeEventListener('alfred:idle',   onIdle)
      window.removeEventListener('alfred:active', onActive)
    }
  }, [startListening])

  // Class transcript mode — show blue indicator, clicking stops recording
  useEffect(() => {
    const onClassStart = () => {
      setClassActive(true)
      // Pause wake word while class mic is open to avoid interference
      pausedRef.current = true
      micVadRef.current?.pause().catch(() => {})
    }
    const onClassStop = () => {
      setClassActive(false)
      pausedRef.current = false
    }
    window.addEventListener('anima:class-active', onClassStart)
    window.addEventListener('anima:class-idle', onClassStop)
    return () => {
      window.removeEventListener('anima:class-active', onClassStart)
      window.removeEventListener('anima:class-idle', onClassStop)
    }
  }, [])

  const enable = useCallback(() => {
    enabledRef.current = true
    try { localStorage.setItem(STORAGE_KEY, 'true') } catch { /* */ }
    startListening()
  }, [startListening])

  const disable = useCallback(() => {
    enabledRef.current = false
    try { localStorage.removeItem(STORAGE_KEY) } catch { /* */ }
    teardown()
    setWakeState('off')
  }, [teardown])

  useEffect(() => {
    const init = async () => {
      // Check for a trained TF.js model before starting the listener
      try {
        const tf = await import('@tensorflow/tfjs')
        const models = await tf.io.listModels()
        hasTfModelRef.current = wakeModelKey(aiNameRef.current) in models
        if (hasTfModelRef.current) console.log('[WakeWord] TF.js model found — will use local inference')
      } catch { /* TF unavailable */ }
      try {
        if (localStorage.getItem(STORAGE_KEY) === 'true') {
          enabledRef.current = true
          startListening()
        }
      } catch { /* */ }
    }
    init()
    return () => { enabledRef.current = false; teardown() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="fixed z-40" style={{ bottom: '5.5rem', right: '1.25rem' }}>
      <AnimatePresence mode="wait">
        {classActive && (
          <motion.button key="class"
            initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }}
            onClick={() => window.dispatchEvent(new CustomEvent('anima:stop-class'))}
            title="Class transcript active — click to stop"
            className="flex items-center gap-2 px-3 py-1.5 rounded-full cursor-pointer"
            style={{ background: 'rgba(30,100,220,0.18)', border: '1px solid rgba(80,150,255,0.55)', boxShadow: '0 0 18px rgba(60,130,255,0.3)' }}
          >
            <motion.div
              animate={{ opacity: [1, 0.3, 1] }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: '#4a9eff' }}
            />
            <span className="text-[9px] font-mono tracking-[0.22em] uppercase" style={{ color: '#4a9eff' }}>Class</span>
            <span className="text-[8px] font-mono" style={{ color: 'rgba(74,158,255,0.5)' }}>■</span>
          </motion.button>
        )}
        {!classActive && wakeState === 'off' && (
          <motion.button key="off"
            initial={{ opacity: 0 }} animate={{ opacity: 0.45 }} exit={{ opacity: 0 }}
            whileHover={{ opacity: 1 }}
            onClick={enable}
            title={`Enable ${aiName} wake word`}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full cursor-pointer"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}
          >
            <span className="text-[9px] font-mono tracking-[0.16em] uppercase" style={{ color: 'rgba(255,255,255,0.35)' }}>
              Wake word
            </span>
          </motion.button>
        )}

        {!classActive && wakeState === 'detected' && (
          <motion.div key="detected"
            initial={{ opacity: 0, scale: 0.75 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.25 }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full pointer-events-none"
            style={{ background: 'rgba(0,180,255,0.12)', border: '1px solid rgba(0,180,255,0.6)', boxShadow: '0 0 20px rgba(0,180,255,0.4)' }}
          >
            <motion.div
              animate={{ scale: [1, 1.8, 1], opacity: [1, 0.4, 1] }}
              transition={{ duration: 0.3, repeat: 5 }}
              className="w-1.5 h-1.5 rounded-full" style={{ background: '#00b4ff' }}
            />
            <span className="text-[11px] font-mono tracking-[0.22em] uppercase" style={{ color: '#00b4ff' }}>{aiName}</span>
          </motion.div>
        )}

        {!classActive && (wakeState === 'listening' || wakeState === 'checking') && (
          <motion.div key="listening"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="flex flex-col items-end gap-1"
          >
            <button onClick={disable} title="Click to disable wake word"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full cursor-pointer group"
              style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.06)' }}
            >
              {wakeState === 'checking'
                ? <span className="text-[9px] font-mono px-1" style={{ color: 'rgba(255,255,255,0.25)' }}>···</span>
                : [0, 1, 2, 3, 4].map(i => (
                    <motion.div key={i}
                      animate={{ scaleY: [0.3, i % 2 === 0 ? 1.6 : 1.0, 0.3], opacity: [0.15, 0.38, 0.15] }}
                      transition={{ duration: 1.4, delay: i * 0.15, repeat: Infinity, ease: 'easeInOut' }}
                      className="rounded-full"
                      style={{ width: '2px', height: '10px', background: 'rgba(255,255,255,0.35)' }}
                    />
                  ))
              }
              <MicOff size={9}
                className="ml-0.5 opacity-20 group-hover:opacity-60 transition-opacity"
                style={{ color: 'rgba(255,255,255,0.8)' }}
              />
            </button>
            {lastMissTranscript && (
              <motion.span
                initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="text-[9px] font-mono px-2 py-0.5 rounded-full max-w-[160px] truncate"
                style={{ background: 'rgba(200,80,80,0.1)', border: '1px solid rgba(200,80,80,0.2)', color: 'rgba(200,130,130,0.7)' }}
              >
                heard: {lastMissTranscript}
              </motion.span>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
