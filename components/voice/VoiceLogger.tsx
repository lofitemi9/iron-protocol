/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { Mic, X, Loader2, Volume2, AlignLeft, Zap, BookOpen, ChevronDown, Download, Copy, Check, ExternalLink, Mail, Send, Calendar, CheckSquare, StickyNote, Bell, Users, Globe, Brain, Clock } from 'lucide-react'
import { format } from 'date-fns'
import JarvisOrb from './JarvisOrb'
import AmbientMode, { type LiveEvent } from './AmbientMode'
import StatPopover from './StatPopover'
import { useToast } from '@/components/ui/Toast'
import { formatTurnsForCopy } from '@/lib/utils/formatVoiceTranscript'
import type { UiCommand, UiProactiveChip } from '@/lib/anima/ui-commands'
import type { MicVAD as MicVADType } from '@ricky0123/vad-web'
import { stripWakeWords } from '@/lib/wake-word'

type Status = 'idle' | 'listening' | 'recording' | 'transcribing' | 'thinking' | 'speaking' | 'error'
type NoteMode = 'quick' | 'long' | 'class'
type ClassData = {
  subject: string
  summary: string
  topics: string[]
  keyPoints: string[]
  notes: string
  transcript: string
  tasksCreated: string[]
}
type Turn = {
  userText: string
  alfredText: string
  actions: string[]
  classData?: ClassData
  isLive?: boolean
  links?: { title: string; url: string }[]
}

type SuggestedReply = { label: string; message: string }

type AlfredResponse = {
  response?: string
  ttsText?: string
  actions?: string[]
  transcript?: string
  uiCommands?: UiCommand[]
  proactiveChips?: UiProactiveChip[]
  suggestedReplies?: SuggestedReply[]
  close?: boolean
  silent?: boolean
  error?: string
  sttModel?: string
  llmModel?: string
  pitchSaved?: { sessionId: string; businessId: string; score: number }
}

// Strip ElevenLabs speech markers (e.g. [pause], [exhales softly]) from display text.
// These are passed through to TTS but shouldn't appear in the chat transcript.
function stripSpeechMarkers(text: string): string {
  return text.replace(/\[[a-z][a-z\s]{0,30}\]/gi, '').replace(/\s{2,}/g, ' ').trim()
}

// ── Activity pills ────────────────────────────────────────────────────────────
type ActionPill = { label: string; icon: React.ReactNode; error: boolean }

const FRIENDLY_ACTIONS: Record<string, { label: string; icon: React.ReactNode }> = {
  open_website:         { label: 'Opened the website',                  icon: <Globe size={11} /> },
  send_to_phone:        { label: 'Pinged your phone',                   icon: <Send size={11} /> },
  get_emails:           { label: 'Searched the inbox',                  icon: <Mail size={11} /> },
  send_email:           { label: 'Email sent',                          icon: <Send size={11} /> },
  get_calendar:         { label: 'Checked the calendar',               icon: <Calendar size={11} /> },
  add_calendar_event:   { label: 'Added to calendar',                  icon: <Calendar size={11} /> },
  add_task:             { label: 'Task added',                          icon: <CheckSquare size={11} /> },
  complete_task:        { label: 'Task completed',                      icon: <CheckSquare size={11} /> },
  edit_task:            { label: 'Task updated',                        icon: <CheckSquare size={11} /> },
  save_note:            { label: 'Note saved',                          icon: <StickyNote size={11} /> },
  save_brain_dump:      { label: 'Captured the thought',               icon: <Brain size={11} /> },
  sc_log_meeting:       { label: 'Meeting logged to the client record', icon: <Users size={11} /> },
  sc_schedule_followup: { label: 'Follow-up scheduled',                icon: <Bell size={11} /> },
  sc_log_client_note:   { label: 'Client note saved',                  icon: <StickyNote size={11} /> },
  web_search:           { label: 'Searched the web',                   icon: <Globe size={11} /> },
  web_fetch:            { label: 'Searched the web',                   icon: <Globe size={11} /> },
  web_research:         { label: 'Searched the web',                   icon: <Globe size={11} /> },
  memory:               { label: 'Memory updated',                      icon: <Brain size={11} /> },
  schedule_ping:        { label: 'Ping scheduled',                      icon: <Clock size={11} /> },
}

function prettifyToolName(raw: string): string {
  // Strip common prefixes, replace underscores, sentence-case
  const stripped = raw.replace(/^(sc_|log_)/, '').replace(/_/g, ' ')
  return stripped.charAt(0).toUpperCase() + stripped.slice(1)
}

function isFailedAction(result: string): boolean {
  const lower = result.toLowerCase()
  return lower.startsWith('failed') || lower.includes('not connected') || lower.includes('could not')
}

function parseActionPills(actions: string[]): ActionPill[] {
  const pills: ActionPill[] = []
  for (const action of actions) {
    const colonIdx = action.indexOf(':')
    const toolName = colonIdx > -1 ? action.slice(0, colonIdx).replace(/^[✓\s]+/, '').trim() : action.trim()
    const result   = colonIdx > -1 ? action.slice(colonIdx + 1).trim() : ''
    const friendly = FRIENDLY_ACTIONS[toolName]
    const label    = friendly ? friendly.label : prettifyToolName(toolName)
    const icon     = friendly ? friendly.icon  : <Check size={11} />
    const error    = isFailedAction(result)
    pills.push({ label: error ? `${label} — needs attention` : label, icon, error })
  }
  // Deduplicate consecutive identical labels, show ×N count
  const deduped: (ActionPill & { count: number })[] = []
  for (const pill of pills) {
    const prev = deduped[deduped.length - 1]
    if (prev && prev.label === pill.label && prev.error === pill.error) {
      prev.count++
    } else {
      deduped.push({ ...pill, count: 1 })
    }
  }
  return deduped.map(p => ({ ...p, label: p.count > 1 ? `${p.label} ×${p.count}` : p.label }))
}

// ── Thinking phrases ──────────────────────────────────────────────────────────
const THINKING_PHRASES = ['Thinking…', 'Working on it…', 'Pulling things together…', 'Almost there…']

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

const SILENCE_MS = 2400          // ms of continuous silence before recording stops; 2200 cut off mid-sentence, 2800 was safe but slow
const SPEECH_ONSET_SAMPLES = 4   // 4 × 80ms = 320ms sustained signal required
const NOISE_WINDOW = 75          // 6s of RMS history at 80ms — adaptive noise floor
const RELATIVE_MULT = 2.2        // trigger when RMS > floor × 2.2 (up from 1.9)
const ABSOLUTE_FLOOR = 0.010     // minimum threshold even in total silence
const CALIBRATION_FRAMES = 6     // 6 × 80ms = 480ms ambient calibration on each mic open
const TURNS_STORAGE_KEY = 'alfred-voice-turns'
const POST_TTS_WAKE_DELAY_MS = 700  // soft AEC — let speaker echo tail decay before wake restarts
const MIC_HANDOFF_DELAY_MS = 350    // mic release buffer before WakeWordIndicator grabs the stream (documented invariant)

// ── Confidence-gated barge-in (Silero VAD) ────────────────────────────────────
// While the assistant speaks, sounds no longer stop it. A dedicated Silero VAD
// listens; on speech onset the TTS only DUCKS. The voice stops only when the
// utterance proves to be confident sustained speech — and that captured utterance
// is then sent as the user's turn (their first words aren't lost). Coughs and
// chair squeaks fail the confidence test and the volume simply recovers.
const BARGE_PROB_THRESHOLD = 0.85    // Silero per-frame speech probability gate
const BARGE_MIN_SPEECH_MS = 600      // shorter sounds → onVADMisfire → volume restored
const BARGE_CONFIDENT_FRAMES = 6     // ≥6 frames over the gate (~575ms legacy model)
const BARGE_DUCK_LEVEL = 0.25        // TTS gain while a candidate sound is evaluated
// RMS fallback (only if the VAD model fails to load) — much stricter than before
const BARGE_RMS_ONSET_SAMPLES = 10   // 10 × 80ms = 800ms sustained signal
const BARGE_RMS_MULT_EXTRA = 1.45    // ≈3.2× ambient overall (2.2 × 1.45)

// Adaptive VAD threshold — self-calibrates to background music / ambient noise.
// Uses the 55th percentile (typical energy incl. moderate transients) as the noise
// floor so jazz dynamics (quiet baseline → loud drum hits) don't trigger the detector.
// Close-mic voice easily exceeds floor × 2.2.
// Cold-start: return 0.050 (above most background music) until 5 samples are collected.
// The calibration phase (CALIBRATION_FRAMES) pre-fills the buffer before speech detection
// activates, so this cold-start branch is rarely hit in practice.
function adaptiveThreshold(buf: number[]): number {
  if (buf.length < 5) return 0.050
  const sorted = [...buf].sort((a, b) => a - b)
  return Math.max(ABSOLUTE_FLOOR, (sorted[Math.floor(sorted.length * 0.55)] ?? 0) * RELATIVE_MULT)
}

export default function VoiceLogger() {
  const router = useRouter()
  const toast = useToast()
  const [status, setStatus] = useState<Status>('idle')
  const [turns, setTurns] = useState<Turn[]>([])
  const [proactiveChips, setProactiveChips] = useState<UiProactiveChip[]>([])
  const [suggestedReplies, setSuggestedReplies] = useState<SuggestedReply[]>([])
  const [copyDone, setCopyDone] = useState(false)
  const [focusEndsAt, setFocusEndsAt] = useState<number | null>(null)
  const [focusLabel, setFocusLabel] = useState<string | null>(null)
  const [focusSecsLeft, setFocusSecsLeft] = useState(0)
  const [errorMsg, setErrorMsg] = useState('')
  const [panelOpen, setPanelOpen] = useState(false)
  const [panelMin, setPanelMin] = useState(true)   // minimized by default so command mode has clear space
  const [ambientOpen, setAmbientOpen] = useState(false)
  const [liveEvent, setLiveEvent] = useState<LiveEvent>(null)
  const [hasActions, setHasActions] = useState(false)
  const [audioLevel, setAudioLevel] = useState(0)
  const [silencePending, setSilencePending] = useState(false)
  const [noteMode, setNoteMode] = useState<NoteMode>('quick')
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [classExpanded, setClassExpanded] = useState<number | null>(null)
  const [textFallback, setTextFallback] = useState('')
  const [sttModel, setSttModel] = useState('')
  const [llmModel, setLlmModel] = useState('')
  const [aiName, setAiName] = useState('Anima')
  const [thinkingPhraseIdx, setThinkingPhraseIdx] = useState(0)

  const learnedDismissalsRef = useRef<string[]>([])

  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const vadTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [wakeActive, setWakeActive] = useState(false)
  const ttsCtxRef = useRef<AudioContext | null>(null)
  const ttsSourceRef = useRef<AudioBufferSourceNode | null>(null)
  const ttsAnalyserRef = useRef<AnalyserNode | null>(null)
  const ttsPlayGenRef = useRef(0)  // increments on every stop/play; guards onDone against overlap
  const panelRef = useRef<HTMLDivElement | null>(null)
  const statusRef = useRef<Status>('idle')
  const noteModeRef = useRef<NoteMode>('quick')
  const openMicRef = useRef<(() => Promise<void>) | null>(null)
  const speechOnsetRef = useRef(0)
  // Stable refs for wake handler — keep latest values without re-registering the listener
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sendTextRef = useRef<((msg: string) => Promise<void>) | null>(null)
  const aiNameRef = useRef('Anima')
  const bargeinStreamRef = useRef<MediaStream | null>(null)
  const bargeinCtxRef = useRef<AudioContext | null>(null)
  const bargeinTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const bargeinOnsetRef = useRef(0)
  const bargeinVadRef = useRef<MicVADType | null>(null)
  const bargeinVadActiveRef = useRef(false)
  const bargeinVadFailedRef = useRef(false)
  const bargeinConfidentFramesRef = useRef(0)
  const bargeUtteranceRef = useRef<((audio: Float32Array) => void) | null>(null)
  const ttsGainRef = useRef<GainNode | null>(null)
  const listenIdleFramesRef = useRef(0)
  const classSnapshotTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const snapshotInProgressRef = useRef(false)
  const runningTranscriptRef = useRef('')
  const lastSnapshotChunkIdxRef = useRef(0)
  // Set to true when the session is force-closed (X button) so onstop doesn't fire a stale POST
  const abortRef = useRef(false)
  const noiseBufferRef = useRef<number[]>([])
  const calibrationCountRef = useRef(0)
  const smoothedRmsRef = useRef(0)
  const bargeinNoiseBufferRef = useRef<number[]>([])
  const prevBroadcastStatusRef = useRef<Status>('idle')
  const idleBroadcastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const idleDelayOverrideRef = useRef<number | null>(null)

  // Load AI name from user config on mount
  useEffect(() => {
    fetch('/api/user/config').then(r => r.ok ? r.json() : null).then(cfg => {
      if (cfg?.aiName) setAiName(cfg.aiName)
    }).catch(() => {})
  }, [])

  const setStatusSync = useCallback((s: Status) => {
    statusRef.current = s
    setStatus(s)
  }, [])

  const cancelPendingIdleBroadcast = useCallback(() => {
    if (idleBroadcastTimerRef.current) {
      clearTimeout(idleBroadcastTimerRef.current)
      idleBroadcastTimerRef.current = null
    }
  }, [])

  const dispatchAlfredActive = useCallback(() => {
    cancelPendingIdleBroadcast()
    window.dispatchEvent(new CustomEvent('alfred:active'))
  }, [cancelPendingIdleBroadcast])

  const dispatchAlfredIdle = useCallback((delayMs: number) => {
    cancelPendingIdleBroadcast()
    if (delayMs <= 0) {
      window.dispatchEvent(new CustomEvent('alfred:idle'))
      return
    }
    idleBroadcastTimerRef.current = setTimeout(() => {
      idleBroadcastTimerRef.current = null
      window.dispatchEvent(new CustomEvent('alfred:idle'))
    }, delayMs)
  }, [cancelPendingIdleBroadcast])

  const cleanupMic = useCallback(() => {
    if (classSnapshotTimerRef.current) { clearInterval(classSnapshotTimerRef.current); classSnapshotTimerRef.current = null }
    if (vadTimerRef.current) { clearInterval(vadTimerRef.current); vadTimerRef.current = null }
    if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null }
    if (audioContextRef.current) { audioContextRef.current.close().catch(() => {}); audioContextRef.current = null }
    analyserRef.current = null
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try { recorderRef.current.stop() } catch { /* already stopped */ }
    }
    recorderRef.current = null
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    chunksRef.current = []
    speechOnsetRef.current = 0
    calibrationCountRef.current = 0
    smoothedRmsRef.current = 0
    noiseBufferRef.current = []
    runningTranscriptRef.current = ''
    lastSnapshotChunkIdxRef.current = 0
    setAudioLevel(0)
    setSilencePending(false)
  }, [])

  const stopBargein = useCallback(() => {
    if (bargeinTimerRef.current) { clearInterval(bargeinTimerRef.current); bargeinTimerRef.current = null }
    if (bargeinCtxRef.current) { bargeinCtxRef.current.close().catch(() => {}); bargeinCtxRef.current = null }
    bargeinStreamRef.current?.getTracks().forEach(t => t.stop())
    bargeinStreamRef.current = null
    bargeinOnsetRef.current = 0
    bargeinConfidentFramesRef.current = 0
    if (bargeinVadActiveRef.current) {
      try { bargeinVadRef.current?.pause() } catch { /* already paused */ }
      bargeinVadActiveRef.current = false
    }
  }, [])

  // Fully release the barge-in VAD (mic stream included) — session end / unmount
  const destroyBargeinVad = useCallback(() => {
    stopBargein()
    try { bargeinVadRef.current?.destroy() } catch { /* already destroyed */ }
    bargeinVadRef.current = null
  }, [stopBargein])

  const stopTts = useCallback(() => {
    // Bump generation BEFORE stopping — onended fires synchronously on stop(),
    // so incrementing first ensures the old onDone callback sees a stale gen and no-ops.
    ttsPlayGenRef.current++
    ttsGainRef.current = null
    ttsAnalyserRef.current = null
    const src = ttsSourceRef.current
    ttsSourceRef.current = null
    try { src?.stop() } catch { /* already ended */ }
  }, [])

  // Duck/restore the TTS while a candidate sound is being evaluated — the voice
  // dips instead of stopping, and recovers if the sound wasn't real speech.
  const duckTts = useCallback(() => {
    const ctx = ttsCtxRef.current, gain = ttsGainRef.current
    if (!ctx || !gain) return
    try {
      gain.gain.cancelScheduledValues(ctx.currentTime)
      gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime)
      gain.gain.linearRampToValueAtTime(BARGE_DUCK_LEVEL, ctx.currentTime + 0.1)
    } catch { /* context closed */ }
  }, [])

  const restoreTts = useCallback(() => {
    const ctx = ttsCtxRef.current, gain = ttsGainRef.current
    if (!ctx || !gain) return
    try {
      gain.gain.cancelScheduledValues(ctx.currentTime)
      gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime)
      gain.gain.linearRampToValueAtTime(1.0, ctx.currentTime + 0.15)
    } catch { /* context closed */ }
  }, [])

  const playTts = useCallback(async (text: string, onDone: () => void): Promise<void> => {
    // Invalidate prev onDone BEFORE calling stop() — onended may fire synchronously on
    // some browsers when stop() is called, so gen must be stale before that happens.
    const myGen = ++ttsPlayGenRef.current  // any onDone from this call dies if gen changes
    const prevSrc = ttsSourceRef.current
    ttsSourceRef.current = null
    ttsGainRef.current = null
    ttsAnalyserRef.current = null
    try { prevSrc?.stop() } catch { /* already ended */ }

    const ctx = ttsCtxRef.current
    if (!ctx || ctx.state === 'closed') { if (ttsPlayGenRef.current === myGen) onDone(); return }
    if (ctx.state === 'suspended') {
      try {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((_, rej) => setTimeout(() => rej(new Error('resume timeout')), 1500)),
        ])
      } catch { if (ttsPlayGenRef.current === myGen) onDone(); return }
    }
    // Bail if context still isn't running (iOS may refuse resume outside user gesture)
    if (ctx.state !== 'running') { if (ttsPlayGenRef.current === myGen) onDone(); return }
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      if (!res.ok) {
        console.error('[Alfred TTS] non-ok response:', res.status)
        if (ttsPlayGenRef.current === myGen) onDone()
        return
      }
      // Bail if superseded while awaiting fetch (another playTts or stopTts fired)
      if (ttsPlayGenRef.current !== myGen) return
      const arrayBuf = await res.arrayBuffer()
      // Re-check state after async fetch — context may have been suspended
      // Cast needed: TS narrows ctx.state to 'running' from line 123 and doesn't re-widen through await
      if ((ctx.state as AudioContextState) === 'suspended') { await ctx.resume().catch(() => {}) }
      if (ctx.state !== 'running') { if (ttsPlayGenRef.current === myGen) onDone(); return }
      if (ttsPlayGenRef.current !== myGen) return  // bail if superseded during resume
      const audioBuf = await ctx.decodeAudioData(arrayBuf)
      if (ttsPlayGenRef.current !== myGen) return  // bail if superseded during decode
      const source   = ctx.createBufferSource()
      source.buffer  = audioBuf
      // Wire TTS through gain (barge-in ducking) + analyser (JarvisOrb amplitude)
      const gain = ctx.createGain()
      gain.gain.value = 1.0
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.75
      source.connect(gain)
      gain.connect(analyser)
      analyser.connect(ctx.destination)
      ttsGainRef.current = gain
      ttsAnalyserRef.current = analyser
      source.onended = () => {
        // Only advance the flow if this playback is still the current one.
        // stopTts() and a new playTts() both bump ttsPlayGenRef, so a stale
        // onended from an interrupted or superseded source becomes a no-op.
        if (ttsPlayGenRef.current !== myGen) return
        ttsSourceRef.current = null
        ttsAnalyserRef.current = null
        ttsGainRef.current = null
        onDone()
      }
      ttsSourceRef.current = source
      source.start(0)
    } catch (err) {
      console.error('[Alfred TTS] playback error:', err)
      if (ttsPlayGenRef.current === myGen) onDone()
    }
  }, [])

  // RMS fallback — only used when the Silero model fails to load. Stricter than the
  // old detector (800ms sustained at ~3.2× ambient) so noises rarely stop the voice.
  const startBargeinRms = useCallback(() => {
    navigator.mediaDevices.getUserMedia({
      audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
    }).then(stream => {
      bargeinStreamRef.current = stream
      const ctx = new AudioContext()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      analyser.smoothingTimeConstant = 0.25
      source.connect(analyser)
      bargeinCtxRef.current = ctx
      const data = new Float32Array(analyser.fftSize)
      bargeinTimerRef.current = setInterval(() => {
        if (statusRef.current !== 'speaking') { stopBargein(); return }
        analyser.getFloatTimeDomainData(data)
        const rms = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length)
        bargeinNoiseBufferRef.current.push(rms)
        if (bargeinNoiseBufferRef.current.length > NOISE_WINDOW) bargeinNoiseBufferRef.current.shift()
        if (rms > adaptiveThreshold(bargeinNoiseBufferRef.current) * BARGE_RMS_MULT_EXTRA) {
          bargeinOnsetRef.current++
          if (bargeinOnsetRef.current >= BARGE_RMS_ONSET_SAMPLES) {
            stopBargein()
            stopTts()
            setStatusSync('listening')
            openMicRef.current?.()
          }
        } else {
          bargeinOnsetRef.current = 0
        }
      }, 80)
    }).catch(() => {})
  }, [stopBargein, stopTts, setStatusSync])

  // Confidence-gated barge-in: a dedicated Silero VAD listens while the assistant
  // speaks. Speech onset only DUCKS the voice; it stops only for confident sustained
  // speech, and the captured utterance becomes the user's turn (no words lost).
  const startBargein = useCallback(() => {
    stopBargein()
    if (bargeinVadFailedRef.current) { startBargeinRms(); return }
    ;(async () => {
      try {
        if (!bargeinVadRef.current) {
          const { MicVAD } = await import('@ricky0123/vad-web')
          const { ort } = await import('@ricky0123/vad-web/dist/real-time-vad')
          ort.env.wasm.numThreads = 1
          bargeinVadRef.current = await MicVAD.new({
            baseAssetPath:           '/vad/',
            onnxWASMBasePath:        '/vad/',
            model:                   'legacy',
            positiveSpeechThreshold: BARGE_PROB_THRESHOLD,
            negativeSpeechThreshold: 0.55,
            minSpeechMs:             BARGE_MIN_SPEECH_MS,
            preSpeechPadMs:          300,
            redemptionMs:            600,
            startOnLoad:             false,
            onSpeechStart: () => {
              if (statusRef.current !== 'speaking') return
              bargeinConfidentFramesRef.current = 0
              duckTts()
            },
            onFrameProcessed: (probs, frame) => {
              if (statusRef.current !== 'speaking' || !bargeinVadActiveRef.current) return
              if (probs.isSpeech >= BARGE_PROB_THRESHOLD) {
                // require real energy too — quiet TV bleed can score as speech
                let energy = 0
                for (let i = 0; i < frame.length; i++) energy += frame[i]! * frame[i]!
                if (Math.sqrt(energy / frame.length) >= ABSOLUTE_FLOOR) {
                  bargeinConfidentFramesRef.current++
                }
              }
            },
            onVADMisfire: () => {
              // short sound (cough, squeak) — never was speech; volume recovers
              bargeinConfidentFramesRef.current = 0
              restoreTts()
            },
            onSpeechEnd: (audio: Float32Array) => {
              const confident =
                (audio.length / 16000) * 1000 >= BARGE_MIN_SPEECH_MS &&
                bargeinConfidentFramesRef.current >= BARGE_CONFIDENT_FRAMES
              bargeinConfidentFramesRef.current = 0
              if (!confident || statusRef.current !== 'speaking' || !bargeinVadActiveRef.current) {
                restoreTts()
                return
              }
              // Real interruption — stop the voice and answer what was just said
              stopBargein()
              stopTts()
              bargeUtteranceRef.current?.(audio)
            },
          })
        }
        if (statusRef.current !== 'speaking') return
        bargeinConfidentFramesRef.current = 0
        bargeinVadRef.current.start()
        bargeinVadActiveRef.current = true
      } catch (err) {
        console.error('[Bargein] Silero VAD unavailable — falling back to RMS:', err)
        bargeinVadFailedRef.current = true
        if (statusRef.current === 'speaking') startBargeinRms()
      }
    })()
  }, [stopBargein, stopTts, duckTts, restoreTts, startBargeinRms])

  const closeSession = useCallback(() => {
    abortRef.current = true   // prevent onstop from firing a stale /api/alfred POST
    stopTts()
    destroyBargeinVad()       // fully release the barge-in mic (tab indicator clears)
    cleanupMic()
    try { sessionStorage.removeItem(TURNS_STORAGE_KEY) } catch { /* ignore */ }
    setStatus('idle')
    statusRef.current = 'idle'
    setTurns([])
    setErrorMsg('')
    setPanelOpen(false)
    setPanelMin(false)
    setAmbientOpen(false) // "bring it down" collapses command mode with the session
    setHasActions(false)
    setProactiveChips([])
    setFocusEndsAt(null)
    setFocusLabel(null)
    document.body.classList.remove('anima-focus')
    window.dispatchEvent(new CustomEvent('anima:class-idle'))
    // Mic handoff delay — status effect schedules alfred:idle via idleDelayOverrideRef
    idleDelayOverrideRef.current = MIC_HANDOFF_DELAY_MS
  }, [cleanupMic, destroyBargeinVad, stopTts])

  // Persist a phrase the user used to dismiss the session — builds personal lingo map
  const learnDismissal = useCallback((phrase: string) => {
    if (!phrase) return
    const clean = phrase.toLowerCase().trim().replace(/[.,!?]+$/, '')
    if (!clean || learnedDismissalsRef.current.includes(clean)) return
    learnedDismissalsRef.current = [...learnedDismissalsRef.current, clean]
    try { localStorage.setItem(`${aiName.toLowerCase()}-learned-stops`, JSON.stringify(learnedDismissalsRef.current)) } catch { /* ignore */ }
  }, [aiName])

  // Load learned dismissals on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`${aiName.toLowerCase()}-learned-stops`)
      if (saved) learnedDismissalsRef.current = JSON.parse(saved)
    } catch { /* ignore */ }
  }, [aiName])

  // Cycle thinking phrase every 1.6 s while processing
  useEffect(() => {
    const processing = status === 'thinking' || status === 'transcribing'
    if (!processing) { setThinkingPhraseIdx(0); return }
    const id = setInterval(() => {
      setThinkingPhraseIdx(i => (i + 1) % THINKING_PHRASES.length)
    }, 1600)
    return () => clearInterval(id)
  }, [status])

  const applyUiCommands = useCallback((cmds: UiCommand[] | undefined) => {
    if (!cmds?.length) return
    let links: { title: string; url: string }[] = []
    for (const cmd of cmds) {
      if (cmd.type === 'navigate') {
        router.push(cmd.path)
      } else if (cmd.type === 'open_url') {
        // Voice "open <website>" — try a new tab. Popup blockers kill window.open
        // outside a user gesture (this runs after the async response), so fall back
        // to a tappable chip on the last turn instead of failing silently.
        const win = window.open(cmd.url, '_blank', 'noopener,noreferrer')
        if (!win) {
          let domain = cmd.url
          try { domain = new URL(cmd.url).hostname.replace(/^www\./, '') } catch { /* keep full url */ }
          links = [...links, { title: `Tap to open ${domain}`, url: cmd.url }]
        }
      } else if (cmd.type === 'show_ambient') {
        setAmbientOpen(true)
        setPanelMin(true) // keep the corner panel out of the cinematic view
      } else if (cmd.type === 'hide_ambient') {
        setAmbientOpen(false)
        setPanelMin(false) // bring the conversation panel back — no invisible session
      } else if (cmd.type === 'show_tile') {
        window.dispatchEvent(new CustomEvent('ambient:show-tile', { detail: { tile: cmd.tile, slot: cmd.slot } }))
        setAmbientOpen(true) // arranging a tile implies command mode
        setPanelMin(true)
      } else if (cmd.type === 'hide_tile') {
        window.dispatchEvent(new CustomEvent('ambient:hide-tile', { detail: { tile: cmd.tile } }))
      } else if (cmd.type === 'focus_mode') {
        const min = cmd.durationMin ?? 25
        setFocusEndsAt(Date.now() + min * 60 * 1000)
        setFocusLabel(cmd.ventureName ?? 'Focus session')
        document.body.classList.add('anima-focus')
        if (cmd.ventureId) {
          try { sessionStorage.setItem('anima-open-venture-id', cmd.ventureId) } catch { /* ignore */ }
        }
        router.push('/founder')
      } else if (cmd.type === 'open_links') {
        links = [...links, ...cmd.links]
      } else if (cmd.type === 'open_pitch_recorder') {
        try {
          sessionStorage.setItem('anima-founder-tab', 'pitch')
          if (cmd.ventureId) sessionStorage.setItem('anima-open-venture-id', cmd.ventureId)
        } catch { /* ignore */ }
        router.push('/founder')
      } else if (cmd.type === 'open_founder_tab') {
        try {
          sessionStorage.setItem('anima-founder-tab', cmd.tab)
          if (cmd.ventureId) sessionStorage.setItem('anima-open-venture-id', cmd.ventureId)
          if (cmd.expandPitchSessionId) sessionStorage.setItem('anima-expand-pitch-id', cmd.expandPitchSessionId)
        } catch { /* ignore */ }
        router.push('/founder')
      }
    }
    if (links.length) {
      setTurns(prev => {
        if (!prev.length) return prev
        const next = [...prev]
        const last = { ...next[next.length - 1], links }
        next[next.length - 1] = last
        return next
      })
    }
  }, [router])

  // Apply uiCommands fired from elsewhere in the app (e.g. the Automations
  // "Test" button) so a test run behaves exactly like a spoken run.
  useEffect(() => {
    const handler = (e: Event) => {
      const cmds = (e as CustomEvent).detail as UiCommand[] | undefined
      if (cmds?.length) applyUiCommands(cmds)
    }
    window.addEventListener('alfred:apply-ui-commands', handler)
    return () => window.removeEventListener('alfred:apply-ui-commands', handler)
  }, [applyUiCommands])

  const applyAlfredResponse = useCallback((data: AlfredResponse, userText: string) => {
    const links = data.uiCommands
      ?.filter((c): c is Extract<UiCommand, { type: 'open_links' }> => c.type === 'open_links')
      .flatMap(c => c.links) ?? []
    const newTurn: Turn = {
      // Session-open markers are synthetic — show only the assistant's greeting
      userText: userText.startsWith('[session_open') ? '' : userText,
      alfredText: stripSpeechMarkers(data.response || ''),
      actions: data.actions || [],
      links: links.length ? links.slice(0, 4) : undefined,
    }
    setTurns(prev => [...prev, newTurn])
    if (data.proactiveChips?.length) setProactiveChips(data.proactiveChips)
    setSuggestedReplies(data.suggestedReplies ?? [])
    applyUiCommands(data.uiCommands)
    if ((data.actions || []).length > 0 || data.pitchSaved) {
      setHasActions(true)
      window.dispatchEvent(new CustomEvent('alfred:action'))
    }
    if (data.pitchSaved) {
      window.dispatchEvent(new CustomEvent('anima:pitch-saved', { detail: data.pitchSaved }))
    }
    // Detect live event type for AmbientMode visual panel
    const actionStr = (data.actions || []).join(' ').toLowerCase()
    const respStr = (data.response || '').toLowerCase()
    if (/\b(email|draft|compose|wrote|message)\b/.test(actionStr) || /\bsubject:|^(here'?s? (your|the) email|email draft|draft:)/m.test(respStr)) {
      setLiveEvent({ type: 'email', content: data.response || '', actions: data.actions || [] })
    } else if (/\b(news|headline|article|report)\b/.test(actionStr) || /\b(here are|latest|today'?s) (news|headlines|articles)\b/.test(respStr)) {
      setLiveEvent({ type: 'news', content: data.response || '', actions: data.actions || [] })
    } else if (/\b(search|research|found|results|web)\b/.test(actionStr)) {
      setLiveEvent({ type: 'research', content: data.response || '', actions: data.actions || [] })
    } else if ((data.actions || []).length > 0) {
      setLiveEvent({ type: 'task', content: data.response || '', actions: data.actions || [] })
    } else {
      setLiveEvent(null)
    }
    setTimeout(() => {
      if (panelRef.current) panelRef.current.scrollTop = panelRef.current.scrollHeight
    }, 50)
  }, [applyUiCommands])

  const copyTranscript = useCallback(async () => {
    const text = formatTurnsForCopy(turns)
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopyDone(true)
      toast.success('Transcript copied')
      setTimeout(() => setCopyDone(false), 1500)
    } catch {
      toast.error('Could not copy — check browser permissions')
    }
  }, [turns, toast])

  useEffect(() => {
    if (!focusEndsAt) return
    const tick = () => {
      const left = Math.max(0, Math.ceil((focusEndsAt - Date.now()) / 1000))
      setFocusSecsLeft(left)
      if (left <= 0) {
        setFocusEndsAt(null)
        setFocusLabel(null)
        document.body.classList.remove('anima-focus')
      }
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [focusEndsAt])

  const sendText = useCallback(async (msg: string) => {
    if (!msg.trim()) return
    const text = msg.trim()
    // Check learned dismissals locally first — zero API call, instant close
    const normalizedText = text.toLowerCase().replace(/[.,!?]+$/, '')
    if (learnedDismissalsRef.current.includes(normalizedText)) {
      closeSession()
      return
    }
    setTextFallback('')
    setErrorMsg('')
    setStatusSync('thinking')
    try {
      const res = await fetch('/api/alfred', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, localDate: format(new Date(), 'yyyy-MM-dd'), localHour: new Date().getHours(), learnedDismissals: learnedDismissalsRef.current }),
      })
      const data = await res.json()
      if (data.sttModel) setSttModel(data.sttModel)
      if (data.llmModel) setLlmModel(data.llmModel)
      if (data.error) { setErrorMsg(data.error); setStatusSync('error'); return }
      if (data.close) { learnDismissal(data.transcript || text); closeSession(); return }
      const hasClassMode = data.uiCommands?.some((c: UiCommand) => c.type === 'start_class_mode') ?? false
      applyAlfredResponse(data, text)
      if (data.response) {
        setStatusSync('speaking')
        await playTts(data.ttsText || data.response, () => {
          stopBargein()
          if (hasClassMode) {
            window.dispatchEvent(new CustomEvent('anima:start-class'))
          } else {
            openMicRef.current?.()
          }
        })
        setTimeout(() => { if (statusRef.current === 'speaking') startBargein() }, 800)
      } else if (hasClassMode) {
        window.dispatchEvent(new CustomEvent('anima:start-class'))
      } else {
        openMicRef.current?.()
      }
    } catch (err) {
      console.error('sendText error:', err)
      setErrorMsg('Network error — check your connection.')
      setStatusSync('error')
    }
  }, [setStatusSync, startBargein, stopBargein, playTts, closeSession, learnDismissal, applyAlfredResponse])

  useEffect(() => () => {
    cancelPendingIdleBroadcast()
    cleanupMic()
    stopBargein()
    stopTts()
    document.body.classList.remove('anima-focus')
    if (ttsCtxRef.current) { ttsCtxRef.current.close().catch(() => {}); ttsCtxRef.current = null }
  }, [cancelPendingIdleBroadcast, cleanupMic, stopBargein, stopTts])

  // Track wake-word active state for ambient FAB ring
  useEffect(() => {
    const WAKE_KEY = 'alfred-wake-enabled'
    try { setWakeActive(localStorage.getItem(WAKE_KEY) === 'true') } catch { /* */ }
    const onIdle   = () => { try { setWakeActive(localStorage.getItem(WAKE_KEY) === 'true') } catch { /* */ } }
    const onActive = () => {}
    window.addEventListener('alfred:idle', onIdle)
    window.addEventListener('alfred:active', onActive)
    return () => {
      window.removeEventListener('alfred:idle', onIdle)
      window.removeEventListener('alfred:active', onActive)
    }
  }, [])

  // SSE subscription — receives proactive events from server trigger engine.
  // Speaks them via TTS and displays in the conversation panel.
  useEffect(() => {

    let es: EventSource | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null

    const connect = () => {
      try {
        es = new EventSource('/api/alfred/stream')
        es.onmessage = (e) => {
          try {
            const payload = JSON.parse(e.data) as { id?: string; text?: string; type?: string }
            if (!payload?.text) return
            const turn = { userText: '', alfredText: stripSpeechMarkers(payload.text), actions: [] }
            setTurns(prev => [...prev, turn])
            setPanelOpen(true)
            setHasActions(false)
            // Speak the proactive event via TTS — guard with ttsSourceRef to prevent
            // overlap with a regular response that raced past the status check.
            if (statusRef.current === 'idle' && !ttsSourceRef.current) {
              setStatusSync('speaking')
              playTts(payload.text, () => {
                setStatusSync('idle')
              })
            }
            // Acknowledge to server
            if (payload.id) {
              fetch('/api/alfred/stream', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: payload.id, action: 'spoken' }),
              }).catch(() => {})
            }
          } catch { /* malformed event */ }
        }
        es.onerror = () => {
          es?.close()
          es = null
          retryTimer = setTimeout(connect, 15000) // retry after 15s
        }
      } catch { /* SSE not supported */ }
    }

    connect()
    return () => {
      es?.close()
      if (retryTimer) clearTimeout(retryTimer)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Restore last session turns on mount
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(TURNS_STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved) as Turn[]
        if (parsed.length > 0) {
          setTurns(parsed)
          setPanelOpen(true)
          if (parsed.some(t => t.actions.length > 0)) setHasActions(true)
        }
      }
    } catch { /* ignore */ }
  }, [])

  // Persist last 3 turns across refreshes
  useEffect(() => {
    if (turns.length === 0) return
    try { sessionStorage.setItem(TURNS_STORAGE_KEY, JSON.stringify(turns.slice(-3))) } catch { /* ignore */ }
  }, [turns])

  const processAudio = useCallback(async (blob: Blob, mimeType: string, attempt = 0, isClass = false, existingTranscript?: string, isBargeIn = false) => {
    async function finalizeFromTranscript(existingTx: string) {
      try {
        const r = await fetch('/api/class-notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mimeType, localDate: format(new Date(), 'yyyy-MM-dd'), existingTranscript: existingTx }),
        })
        const d = await r.json()
        if (d.error) { setStatusSync('idle'); return }
        const cd: ClassData = {
          subject: d.subject || 'Class Notes',
          summary: d.summary || '',
          topics: d.topics || [],
          keyPoints: d.keyPoints || [],
          notes: d.notes || '',
          transcript: d.transcript || existingTx,
          tasksCreated: d.tasksCreated || [],
        }
        setTurns(prev => {
          let liveIdx = -1
          for (let i = prev.length - 1; i >= 0; i--) { if (prev[i].isLive) { liveIdx = i; break } }
          const newTurn: Turn = { userText: '', alfredText: cd.summary, actions: cd.tasksCreated.map(t => `Task created: ${t}`), classData: cd, isLive: false }
          if (liveIdx >= 0) { const next = [...prev]; next[liveIdx] = newTurn; return next }
          return [...prev, newTurn]
        })
        if (cd.tasksCreated.length > 0) { setHasActions(true); window.dispatchEvent(new CustomEvent('alfred:action')) }
        setTimeout(() => { if (panelRef.current) panelRef.current.scrollTop = panelRef.current.scrollHeight }, 50)
        setStatusSync('idle')
      } catch { setStatusSync('idle') }
    }

    if (blob.size < 500 && !existingTranscript) {
      if (!isClass) openMicRef.current?.()
      return
    }
    setStatusSync('transcribing')
    try {
      const hasNewAudio = blob.size >= 500

      if (isClass) {
        // Class-notes path: JSON + base64 unchanged
        const audioData = hasNewAudio ? await toBase64(blob) : undefined
        setStatusSync('thinking')
        const res = await fetch('/api/class-notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audioData, mimeType, localDate: format(new Date(), 'yyyy-MM-dd'), existingTranscript }),
        })
        const data = await res.json()
        if (data.error) {
          if (existingTranscript && existingTranscript.length > 50) { await finalizeFromTranscript(existingTranscript); return }
          setStatusSync('idle')
          return
        }
        const cd: ClassData = {
          subject: data.subject || 'Class Notes',
          summary: data.summary || '',
          topics: data.topics || [],
          keyPoints: data.keyPoints || [],
          notes: data.notes || '',
          transcript: data.transcript || '',
          tasksCreated: data.tasksCreated || [],
        }
        const newTurn: Turn = {
          userText: '',
          alfredText: cd.summary,
          actions: cd.tasksCreated.map(t => `Task created: ${t}`),
          classData: cd,
          isLive: false,
        }
        setTurns(prev => {
          let liveIdx = -1
          for (let i = prev.length - 1; i >= 0; i--) { if (prev[i].isLive) { liveIdx = i; break } }
          if (liveIdx >= 0) { const next = [...prev]; next[liveIdx] = newTurn; return next }
          return [...prev, newTurn]
        })
        if (cd.tasksCreated.length > 0) {
          setHasActions(true)
          window.dispatchEvent(new CustomEvent('alfred:action'))
        }
        setTimeout(() => { if (panelRef.current) panelRef.current.scrollTop = panelRef.current.scrollHeight }, 50)
        setStatusSync('idle')
        return
      }

      // Alfred path: binary FormData upload — no base64 encoding, ~25% smaller payload
      setStatusSync('thinking')
      let alfredBody: BodyInit
      let alfredHeaders: HeadersInit = {}
      if (hasNewAudio) {
        const form = new FormData()
        form.append('audio', blob, 'audio.webm')
        form.append('meta', JSON.stringify({ mimeType, localDate: format(new Date(), 'yyyy-MM-dd'), learnedDismissals: learnedDismissalsRef.current, bargeIn: isBargeIn }))
        alfredBody = form
        // No Content-Type header — browser sets multipart/form-data with boundary
      } else {
        alfredBody = JSON.stringify({ mimeType, localDate: format(new Date(), 'yyyy-MM-dd'), learnedDismissals: learnedDismissalsRef.current, bargeIn: isBargeIn })
        alfredHeaders = { 'Content-Type': 'application/json' }
      }
      const res = await fetch('/api/alfred', { method: 'POST', headers: alfredHeaders, body: alfredBody })
      const data = await res.json()
      if (data.sttModel) setSttModel(data.sttModel)
      if (data.llmModel) setLlmModel(data.llmModel)
      // silent:true = Deepgram found no speech (music/ambient clip) — reopen mic quietly
      if (data.silent) {
        if (!isClass) openMicRef.current?.()
        return
      }
      if (data.error) {
        if (attempt === 0) {
          // Auto-retry once on transient failure before surfacing error
          setTimeout(() => processAudio(blob, mimeType, 1, isClass, existingTranscript, isBargeIn), 1800)
          return
        }
        setErrorMsg(data.error)
        setStatusSync('error')
        return
      }
      // Stop / dismiss command — learn the phrase, close session after brief confirmation
      if (data.close) {
        learnDismissal(data.transcript || '')
        if (data.response) {
          setStatusSync('speaking')
          await playTts(data.response, closeSession)
        } else {
          closeSession()
        }
        return
      }
      const hasClassMode = data.uiCommands?.some((c: UiCommand) => c.type === 'start_class_mode') ?? false
      applyAlfredResponse(data, data.transcript || '')
      if (data.response) {
        setStatusSync('speaking')
        await playTts(data.ttsText || data.response, () => {
          stopBargein()
          if (hasClassMode) {
            window.dispatchEvent(new CustomEvent('anima:start-class'))
          } else {
            openMicRef.current?.()
          }
        })
        // 800ms grace before enabling barge-in — lets echo cancellation warm up so
        // speaker bleed doesn't immediately trip the cold-start VAD threshold
        setTimeout(() => { if (statusRef.current === 'speaking') startBargein() }, 800)
      } else if (hasClassMode) {
        window.dispatchEvent(new CustomEvent('anima:start-class'))
      } else {
        openMicRef.current?.()
      }
    } catch {
      if (attempt === 0) {
        setTimeout(() => processAudio(blob, mimeType, 1, isClass, existingTranscript, isBargeIn), 1200)
      } else if (isClass && existingTranscript && existingTranscript.length > 50) {
        await finalizeFromTranscript(existingTranscript)
      } else {
        setErrorMsg('Network error — check your connection.')
        setStatusSync('error')
      }
    }
  }, [setStatusSync, startBargein, stopBargein, playTts, closeSession, learnDismissal, applyAlfredResponse])

  // Bridge: the barge-in VAD hands the captured interruption here — encode it as
  // WAV and run it through the normal turn pipeline so the assistant answers the
  // exact sentence the user spoke over it.
  useEffect(() => {
    bargeUtteranceRef.current = (audio: Float32Array) => {
      setStatusSync('transcribing')
      import('@ricky0123/vad-web')
        .then(({ utils }) => {
          const wavBuf = utils.encodeWAV(audio)
          // bargeIn flag → the server discards the clip if it's just our own TTS echo
          processAudio(new Blob([wavBuf], { type: 'audio/wav' }), 'audio/wav', 0, false, undefined, true)
        })
        .catch(() => {
          // encoding failed — just open the mic so the user can repeat
          setStatusSync('listening')
          openMicRef.current?.()
        })
    }
  }, [processAudio, setStatusSync])

  // Release the barge-in VAD's mic when the component unmounts
  useEffect(() => () => { destroyBargeinVad() }, [destroyBargeinVad])

  const processClassSnapshot = useCallback(async (mimeType: string) => {
    if (snapshotInProgressRef.current) return
    const startIdx = lastSnapshotChunkIdxRef.current
    const endIdx = chunksRef.current.length
    if (endIdx <= startIdx) return
    // Always prepend chunk[0] (EBML init segment) — WebM blobs without it are corrupt
    const initChunk = startIdx > 0 && chunksRef.current[0] ? [chunksRef.current[0]] : []
    const newChunks = [...initChunk, ...chunksRef.current.slice(startIdx, endIdx)]
    const newBlob = new Blob(newChunks, { type: mimeType })
    if (newBlob.size < 1000) return
    snapshotInProgressRef.current = true
    try {
      const audioData = await toBase64(newBlob)
      const res = await fetch('/api/class-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioData, mimeType, localDate: format(new Date(), 'yyyy-MM-dd'),
          snapshot: true, existingTranscript: runningTranscriptRef.current,
        }),
      })
      const data = await res.json()
      if (data.error || !data.subject) return
      runningTranscriptRef.current = data.transcript || runningTranscriptRef.current
      lastSnapshotChunkIdxRef.current = endIdx
      const cd: ClassData = {
        subject: data.subject,
        summary: data.summary || '',
        topics: data.topics || [],
        keyPoints: data.keyPoints || [],
        notes: data.notes || '',
        transcript: data.transcript || '',
        tasksCreated: [],
      }
      setTurns(prev => {
        let liveIdx = -1
        for (let i = prev.length - 1; i >= 0; i--) { if (prev[i].isLive) { liveIdx = i; break } }
        const newTurn: Turn = { userText: '', alfredText: cd.summary, actions: [], classData: cd, isLive: true }
        if (liveIdx >= 0) { const next = [...prev]; next[liveIdx] = newTurn; return next }
        return [...prev, newTurn]
      })
      setPanelOpen(true)
      setTimeout(() => { if (panelRef.current) panelRef.current.scrollTop = panelRef.current.scrollHeight }, 50)
    } catch { /* ignore snapshot errors */ } finally {
      snapshotInProgressRef.current = false
    }
  }, [])

  const openMic = useCallback(async () => {
    abortRef.current = false   // new session — allow onstop to process normally
    cleanupMic()
    setErrorMsg('')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
      })
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name
      setErrorMsg(
        name === 'NotAllowedError' ? 'Microphone blocked — allow it in your browser settings.'
        : name === 'NotFoundError' ? 'No microphone found on this device.'
        : 'Could not access microphone.'
      )
      setStatusSync('error')
      return
    }
    streamRef.current = stream
    const ctx = new AudioContext()
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.25
    source.connect(analyser)
    audioContextRef.current = ctx
    analyserRef.current = analyser
    const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg', 'audio/mp4']
      .find(m => MediaRecorder.isTypeSupported(m)) || ''
    const recorder = preferredMime
      ? new MediaRecorder(stream, { mimeType: preferredMime })
      : new MediaRecorder(stream)
    recorderRef.current = recorder
    chunksRef.current = []
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data) }
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop())
      // Session was force-closed (X button) — discard audio, don't POST to /api/alfred
      if (abortRef.current) { chunksRef.current = []; return }
      const mime = recorder.mimeType || 'audio/webm'
      const wasClass = noteModeRef.current === 'class'
      const blobChunks = wasClass && lastSnapshotChunkIdxRef.current > 0
        ? chunksRef.current.slice(lastSnapshotChunkIdxRef.current)
        : chunksRef.current
      const existingTx = wasClass && runningTranscriptRef.current ? runningTranscriptRef.current : undefined
      processAudio(new Blob(blobChunks, { type: mime }), mime, 0, wasClass, existingTx)
    }
    recorder.onerror = () => {
      setErrorMsg('Recording failed. Try again.')
      setStatusSync('error')
    }
    if (noteModeRef.current === 'class') {
      // Class mode: timeslice every 250ms so 60s snapshots can access rolling chunks
      const snapMime = preferredMime || 'audio/webm'
      recorder.start(250)
      classSnapshotTimerRef.current = setInterval(() => {
        if (statusRef.current !== 'recording') return
        processClassSnapshot(snapMime)
      }, 60000)
    } else {
      // Quick/long mode: no timeslice — ondataavailable fires once on stop(), producing
      // a single atomic WebM blob that Deepgram can always parse (no partial-chunk corruption)
      recorder.start()
    }
    setStatusSync('listening')
    listenIdleFramesRef.current = 0
    const dataArray = new Float32Array(analyser.fftSize)
    vadTimerRef.current = setInterval(() => {
      if (!analyserRef.current) return
      // Nothing said at all for 15s in quick mode → hand back to wake mode instead
      // of listening invisibly forever (orphaned-mic guard)
      if (statusRef.current === 'listening' && noteModeRef.current === 'quick') {
        listenIdleFramesRef.current++
        if (listenIdleFramesRef.current >= 188) { // 15s at 80ms
          closeSession()
          return
        }
      } else {
        listenIdleFramesRef.current = 0
      }
      analyserRef.current.getFloatTimeDomainData(dataArray)
      const rms = Math.sqrt(dataArray.reduce((s, v) => s + v * v, 0) / dataArray.length)
      setAudioLevel(Math.min(1, rms / 0.08))
      // Freeze noise floor while recording — sustained speech would inflate the buffer
      // and raise the threshold, making quiet words falsely register as silence
      if (statusRef.current !== 'recording') {
        noiseBufferRef.current.push(rms)
        if (noiseBufferRef.current.length > NOISE_WINDOW) noiseBufferRef.current.shift()
      }
      // Calibration phase: first CALIBRATION_FRAMES after mic opens, only fill the noise
      // buffer without evaluating speech. This lets the adaptive threshold measure the
      // actual ambient level (music, AC, etc.) before the first syllable is checked.
      if (calibrationCountRef.current < CALIBRATION_FRAMES) {
        calibrationCountRef.current++
        return
      }
      // Exponential smoothing (τ ≈ 480 ms) — drum hits and music transients raise
      // instantaneous RMS but barely move the smoothed value. Only sustained voice does.
      const threshold = adaptiveThreshold(noiseBufferRef.current)
      smoothedRmsRef.current = smoothedRmsRef.current * 0.85 + rms * 0.15
      const isSpeech = rms > threshold
      const isSustainedSpeech = smoothedRmsRef.current > threshold
      const cur = statusRef.current
      const isLongOrClass = noteModeRef.current === 'long' || noteModeRef.current === 'class'
      if (isSpeech) {
        speechOnsetRef.current = Math.min(speechOnsetRef.current + 1, SPEECH_ONSET_SAMPLES)
        // Only cancel the silence timer on SUSTAINED speech — prevents music transients
        // (drum hits, loud notes) from repeatedly resetting the timer.
        if (silenceTimerRef.current && isSustainedSpeech) {
          clearTimeout(silenceTimerRef.current)
          silenceTimerRef.current = null
          setSilencePending(false)
        }
        if (cur === 'listening' && speechOnsetRef.current >= SPEECH_ONSET_SAMPLES) setStatusSync('recording')
      } else {
        // Decay rather than hard reset — micro-pauses between syllables don't nuke the counter
        speechOnsetRef.current = Math.max(0, speechOnsetRef.current - 1)
        if (!isLongOrClass && cur === 'recording' && !silenceTimerRef.current) {
          setSilencePending(true)
          silenceTimerRef.current = setTimeout(() => {
            if (vadTimerRef.current) { clearInterval(vadTimerRef.current); vadTimerRef.current = null }
            if (audioContextRef.current) { audioContextRef.current.close().catch(() => {}); audioContextRef.current = null }
            analyserRef.current = null
            setSilencePending(false)
            setAudioLevel(0)
            if (recorderRef.current && recorderRef.current.state === 'recording') {
              recorderRef.current.stop()
            }
          }, SILENCE_MS)
        }
      }
    }, 80)
  }, [cleanupMic, processAudio, processClassSnapshot, setStatusSync, closeSession])

  // Orphaned-mic watchdog: if the voice panel is gone while the mic is still in
  // listening/recording, force a full teardown so the wake word takes over again.
  useEffect(() => {
    if (!panelOpen && (status === 'listening' || status === 'recording') && noteModeRef.current !== 'class') {
      closeSession()
    }
  }, [panelOpen, status, closeSession])

  useEffect(() => { openMicRef.current = openMic }, [openMic])
  useEffect(() => { noteModeRef.current = noteMode }, [noteMode])
  useEffect(() => { sendTextRef.current = sendText }, [sendText])
  useEffect(() => { aiNameRef.current = aiName }, [aiName])

  // Broadcast active/idle so WakeWordIndicator can pause during Anima's voice.
  // 'error' is treated as idle — nothing is using the mic, wake word should restart.
  // Debounced idle: 700ms after TTS (echo tail), 350ms on closeSession (mic handoff).
  useEffect(() => {
    const prev = prevBroadcastStatusRef.current
    prevBroadcastStatusRef.current = status

    if (status === 'idle' || status === 'error') {
      let delay = 0
      if (idleDelayOverrideRef.current !== null) {
        delay = idleDelayOverrideRef.current
        idleDelayOverrideRef.current = null
      } else if (prev === 'speaking') {
        delay = POST_TTS_WAKE_DELAY_MS
      }
      dispatchAlfredIdle(delay)
    } else {
      dispatchAlfredActive()
    }
  }, [status, dispatchAlfredIdle, dispatchAlfredActive])

  // Wake word trigger — "alfred:wake" dispatched by WakeWordIndicator hook
  // Registered once (empty deps); sendTextRef/aiNameRef stay current via sync effects above.
  useEffect(() => {
    const handler = (e: Event) => {
      if (statusRef.current !== 'idle' && statusRef.current !== 'error') return
      // Best-effort AudioContext unlock — works on desktop; on iOS requires prior FAB tap
      if (!ttsCtxRef.current || ttsCtxRef.current.state === 'closed') {
        try {
          const ctx = new AudioContext()
          ttsCtxRef.current = ctx
          const buf = ctx.createBuffer(1, 1, ctx.sampleRate)
          const src = ctx.createBufferSource()
          src.buffer = buf
          src.connect(ctx.destination)
          src.start(0)
        } catch { /* ignore */ }
      } else if (ttsCtxRef.current.state === 'suspended') {
        ttsCtxRef.current.resume().catch(() => {})
      }
      setNoteMode('quick')
      noteModeRef.current = 'quick'
      setPanelOpen(true)
      setAmbientOpen(true)
      setErrorMsg('')

      // If the wake phrase is itself a substantive greeting, treat it as the full request
      // so Alfred responds immediately with a briefing — no need to wait for mic follow-up.
      const rawTranscript = ((e as CustomEvent).detail?.transcript ?? '').toLowerCase()
      const isSubstantiveGreeting = /\b(good\s+morning|good\s+afternoon|good\s+evening|morning|evening)\b/.test(rawTranscript)
      if (isSubstantiveGreeting) {
        // Strip "anima" and all phonetic variants from the phrase, pass the pure greeting
        const greetingText = stripWakeWords(rawTranscript, aiNameRef.current) || 'good morning'
        sendTextRef.current?.(greetingText)
        return
      }

      // Bare wake ("hey alfred") — the assistant speaks FIRST, concierge-style:
      // full greeting + one data headline on the first session of the day,
      // a short greeting afterwards. Mic opens automatically after the TTS.
      try {
        const key = `alfred-greeted-${format(new Date(), 'yyyy-MM-dd')}`
        const greetedToday = localStorage.getItem(key) === 'true'
        localStorage.setItem(key, 'true')
        sendTextRef.current?.(greetedToday ? '[session_open_brief]' : '[session_open]')
        return
      } catch { /* storage unavailable — fall through to silent listen */ }

      openMicRef.current?.()
    }
    window.addEventListener('alfred:wake', handler)
    return () => window.removeEventListener('alfred:wake', handler)
  }, [])

  // Haptic pulse when Alfred starts speaking
  useEffect(() => {
    if (status === 'speaking') navigator.vibrate?.(80)
  }, [status])

  // Elapsed timer for long note mode
  useEffect(() => {
    if (status !== 'recording') { setRecordingSeconds(0); return }
    const t = setInterval(() => setRecordingSeconds(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [status])

  const unlockTtsCtx = useCallback(() => {
    if (!ttsCtxRef.current || ttsCtxRef.current.state === 'closed') {
      const ctx = new AudioContext()
      ttsCtxRef.current = ctx
      // Play a silent 1-sample buffer immediately to warm up the context on iOS/Safari.
      // Without this, ctx.resume() called later (outside a user gesture) may be ignored.
      try {
        const buf = ctx.createBuffer(1, 1, ctx.sampleRate)
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.connect(ctx.destination)
        src.start(0)
      } catch { /* ignore — warm-up is best-effort */ }
    } else if (ttsCtxRef.current.state === 'suspended') {
      ttsCtxRef.current.resume().catch(() => {})
    }
  }, [])

  const handleFabClick = useCallback(() => {
    unlockTtsCtx()

    const cur = statusRef.current

    if (cur === 'idle' || cur === 'error') {
      if (!panelOpen) {
        // First tap — open panel and immediately start mic in quick mode
        setNoteMode('quick')
        noteModeRef.current = 'quick'
        setPanelOpen(true)
        setAmbientOpen(true)
        setErrorMsg('')
        openMic()
      } else {
        // Panel already open (mid-session idle) — start mic again
        openMic()
      }
    } else if (cur === 'listening') {
      cleanupMic()
      if (turns.length === 0) { setPanelOpen(false) }
      setStatusSync('idle')
    } else if (cur === 'recording') {
      if (silenceTimerRef.current) { clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null }
      if (vadTimerRef.current) { clearInterval(vadTimerRef.current); vadTimerRef.current = null }
      if (audioContextRef.current) { audioContextRef.current.close().catch(() => {}); audioContextRef.current = null }
      analyserRef.current = null
      setSilencePending(false)
      setAudioLevel(0)
      if (recorderRef.current && recorderRef.current.state === 'recording') recorderRef.current.stop()
    } else if (cur === 'speaking') {
      stopBargein()
      stopTts()
      setStatusSync('listening')
      openMic()
    }
  }, [unlockTtsCtx, openMic, cleanupMic, setStatusSync, stopBargein, stopTts, turns.length, panelOpen])

  const continueClassRecording = useCallback((existingTx: string) => {
    unlockTtsCtx()
    runningTranscriptRef.current = existingTx
    lastSnapshotChunkIdxRef.current = 0
    noteModeRef.current = 'class'
    setNoteMode('class')
    setPanelOpen(true)
    setErrorMsg('')
    openMicRef.current?.()
  }, [unlockTtsCtx])

  // Background class transcript — started by Anima uiCommand or direct event
  useEffect(() => {
    const startHandler = () => {
      const cur = statusRef.current
      // Block only when mic is actively capturing — idle/error/speaking are all safe to override
      if (cur === 'listening' || cur === 'recording' || cur === 'transcribing' || cur === 'thinking') return
      if (cur === 'speaking') { stopTts(); stopBargein() }
      unlockTtsCtx()
      runningTranscriptRef.current = ''
      lastSnapshotChunkIdxRef.current = 0
      noteModeRef.current = 'class'
      setNoteMode('class')
      setPanelOpen(false)  // background — no panel, indicator in WakeWordIndicator
      setErrorMsg('')
      openMicRef.current?.()
      window.dispatchEvent(new CustomEvent('anima:class-active'))
    }
    const stopHandler = () => {
      if (noteModeRef.current !== 'class') return
      recorderRef.current?.stop()
      window.dispatchEvent(new CustomEvent('anima:class-idle'))
    }
    window.addEventListener('anima:start-class', startHandler)
    window.addEventListener('anima:stop-class', stopHandler)
    return () => {
      window.removeEventListener('anima:start-class', startHandler)
      window.removeEventListener('anima:stop-class', stopHandler)
    }
  }, [unlockTtsCtx, stopTts, stopBargein])

  const isProcessing = status === 'transcribing' || status === 'thinking'
  const isActive = status === 'listening' || status === 'recording'
  const isLong = noteMode === 'long'
  const isClass = noteMode === 'class'
  const isIdleWithPanel = status === 'idle' && panelOpen

  const fmtTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  const fmtFocusTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  const headerLabel: Record<Status, string> = {
    idle: isClass ? 'Class Mode' : aiName,
    listening: isClass ? 'Class mode — speak when ready…' : isLong ? 'Long note — speak…' : 'Listening…',
    recording: isClass ? `Class ${fmtTime(recordingSeconds)} — notes updating` : isLong ? `Recording ${fmtTime(recordingSeconds)} — tap to send` : silencePending ? 'Sending in a moment…' : 'Hearing you…',
    transcribing: isClass ? 'Transcribing class…' : 'Transcribing…',
    thinking: isClass ? 'Extracting notes…' : `${aiName} is thinking…`,
    speaking: `${aiName} is speaking…`,
    error: 'Error',
  }

  const longActiveBg = 'rgba(60,100,180,0.88)'
  const longActiveBorder = 'rgba(100,150,220,0.65)'
  const longActiveGlow = '0 4px 24px rgba(80,130,220,0.55), 0 0 48px rgba(80,130,220,0.18)'
  const classActiveBg = 'rgba(40,120,80,0.88)'
  const classActiveBorder = 'rgba(80,180,120,0.65)'
  const classActiveGlow = '0 4px 24px rgba(60,160,100,0.55), 0 0 48px rgba(60,160,100,0.18)'

  const cycleMode = () => {
    const next: NoteMode = noteMode === 'quick' ? 'long' : noteMode === 'long' ? 'class' : 'quick'
    setNoteMode(next)
    noteModeRef.current = next
  }
  const modeIcon = isClass ? <BookOpen size={10} /> : isLong ? <AlignLeft size={10} /> : <Zap size={10} />
  const modeLabel = isClass ? 'Class' : isLong ? 'Long' : 'Quick'
  const modeColor = isClass ? '#5ABF8A' : isLong ? '#6496DC' : 'rgba(200,160,72,0.45)'
  const modeBg = isClass ? 'rgba(60,160,100,0.18)' : isLong ? 'rgba(100,150,220,0.18)' : 'rgba(200,160,72,0.06)'
  const modeBorder = isClass ? '1px solid rgba(80,180,120,0.4)' : isLong ? '1px solid rgba(100,150,220,0.4)' : '1px solid rgba(200,160,72,0.14)'

  return (
    <>
      {/* FAB — with always-listening visualizer above */}
      <div className="fixed bottom-[100px] right-5 md:bottom-8 md:right-8 z-50 flex flex-col items-center gap-2">

        {/* Wake-word bars — same width as button, symmetrical, raised above */}
        <AnimatePresence>
          {wakeActive && status === 'idle' && (
            <motion.div
              key="wake-bars"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.22 }}
              className="w-14 flex items-end justify-center gap-[3px]"
              style={{ height: '20px' }}
            >
              {[0.3, 0.6, 1, 0.6, 0.3].map((base, i) => (
                <motion.div
                  key={i}
                  className="rounded-full"
                  style={{ width: '5px', background: 'rgba(200,160,72,0.38)' }}
                  animate={{
                    height: [`${Math.round(base * 4)}px`, `${Math.round(base * 18)}px`, `${Math.round(base * 4)}px`],
                    opacity: [0.28, 0.62, 0.28],
                  }}
                  transition={{
                    duration: 1.8 + i * 0.15,
                    repeat: Infinity,
                    ease: 'easeInOut',
                    delay: i * 0.2,
                  }}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
        onClick={handleFabClick}
        disabled={isProcessing}
        className="w-14 h-14 rounded-full flex items-center justify-center"
        style={{
          background: isActive && isClass
            ? classActiveBg
            : isActive && isLong
            ? longActiveBg
            : isActive
            ? 'rgba(160,110,20,0.92)'
            : status === 'error'
            ? 'rgba(140,60,60,0.85)'
            : 'linear-gradient(135deg, #D4B060, #8A6828)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: isActive && isClass
            ? `1px solid ${classActiveBorder}`
            : isActive && isLong
            ? `1px solid ${longActiveBorder}`
            : `1px solid rgba(200,160,72,${isActive ? '0.65' : '0.45'})`,
          boxShadow: isActive && isClass
            ? classActiveGlow
            : isActive && isLong
            ? longActiveGlow
            : isActive
            ? '0 4px 24px rgba(200,160,72,0.5), 0 0 48px rgba(200,160,72,0.18)'
            : '0 4px 28px rgba(200,160,72,0.35), 0 0 60px rgba(200,160,72,0.12)',
          cursor: isProcessing ? 'default' : 'pointer',
          opacity: isProcessing ? 0.75 : 1,
        }}
        whileTap={!isProcessing ? { scale: 0.92 } : {}}
        animate={
          status === 'recording' ? { scale: [1, 1.1, 1] }
          : status === 'listening' ? { scale: [1, 1.04, 1] }
          : status === 'speaking' ? { scale: [1, 1.04, 1] }
          : {}
        }
        transition={
          isActive || status === 'speaking'
            ? { duration: status === 'recording' ? (isLong ? 1.2 : 0.7) : 1.4, repeat: Infinity, ease: 'easeInOut' }
            : {}
        }
        aria-label={`Talk to ${aiName}`}
        data-tour="voice-fab"
      >
        {isProcessing
          ? <Loader2 size={22} className="text-white animate-spin" />
          : status === 'speaking'
          ? <Volume2 size={22} className="text-white" />
          : <Mic size={22} className="text-white" />
        }
      </motion.button>
      </div>

      {/* Command Mode — fullscreen ambient HUD */}
      <AmbientMode
        open={ambientOpen}
        status={status}
        mode={noteMode}
        micAnalyserRef={analyserRef}
        ttsAnalyserRef={ttsAnalyserRef}
        aiName={aiName}
        lastLine={turns.length ? turns[turns.length - 1].alfredText : ''}
        liveEvent={liveEvent}
        onClose={() => { setAmbientOpen(false); setPanelMin(false) }}
      />

      {/* Conversation panel */}
      <AnimatePresence>
        {panelOpen && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-[172px] md:bottom-28 right-5 md:right-8 z-50 w-80 max-w-[calc(100vw-2.5rem)]"
          >
            <div className="card-warm" style={{ boxShadow: '0 8px 40px rgba(0,0,0,0.85)' }}>

              {/* Header */}
              <div
                className="flex items-center justify-between px-4 pt-4 pb-3"
                style={{ borderBottom: '1px solid rgba(80,120,200,0.10)' }}
              >
                <div className="flex items-center gap-2.5">
                  {/* JARVIS orb — always visible, reactive to mic/TTS amplitude */}
                  <JarvisOrb
                    status={status}
                    mode={noteMode}
                    micAnalyserRef={analyserRef}
                    ttsAnalyserRef={ttsAnalyserRef}
                    size={32}
                  />
                  {isProcessing && (
                    <Loader2 size={10} className="animate-spin flex-shrink-0" style={{ color: '#C8A048' }} />
                  )}
                  <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--color-espresso-muted)' }}>
                    {headerLabel[status]}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {/* Mode cycle button: Quick → Long → Class → Quick */}
                  <button
                    onClick={() => { if (!isProcessing) cycleMode() }}
                    disabled={isProcessing}
                    title={`Switch mode (current: ${modeLabel})`}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg transition-all"
                    style={{ background: modeBg, border: modeBorder, color: modeColor, opacity: isProcessing ? 0.4 : 1 }}
                  >
                    {modeIcon}
                    <span className="text-[9px] font-bold uppercase tracking-widest">{modeLabel}</span>
                  </button>

                  {turns.length > 0 && (
                    <button
                      onClick={copyTranscript}
                      title="Copy conversation"
                      className="opacity-40 hover:opacity-90 transition-opacity p-1 rounded"
                      aria-label="Copy transcript"
                    >
                      {copyDone
                        ? <Check size={12} style={{ color: '#C8A048' }} />
                        : <Copy size={12} style={{ color: 'var(--color-espresso-muted)' }} />}
                    </button>
                  )}

                  {/* Minimize — collapse to the status bar so the panel never blocks page UI */}
                  <button
                    onClick={() => setPanelMin(m => !m)}
                    title={panelMin ? 'Expand panel' : 'Minimize panel'}
                    className="opacity-40 hover:opacity-90 transition-opacity p-0.5"
                    aria-label={panelMin ? 'Expand panel' : 'Minimize panel'}
                  >
                    <ChevronDown
                      size={13}
                      style={{ color: 'var(--color-espresso-muted)', transform: panelMin ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}
                    />
                  </button>

                  <button onClick={closeSession} className="opacity-40 hover:opacity-90 transition-opacity" aria-label="Close">
                    <X size={13} style={{ color: 'var(--color-espresso-muted)' }} />
                  </button>
                </div>
              </div>

              {!panelMin && (<>

              {focusEndsAt && focusLabel && (
                <div
                  className="mx-4 mt-2 px-3 py-2 rounded-lg flex items-center justify-between gap-2"
                  style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.22)' }}
                >
                  <span className="text-[10px] font-semibold tracking-wide" style={{ color: '#C8A048' }}>
                    Focus · {focusLabel}
                  </span>
                  <span className="text-[10px] font-mono tabular-nums" style={{ color: 'rgba(200,160,72,0.75)' }}>
                    {Math.floor(focusSecsLeft / 60)}:{String(focusSecsLeft % 60).padStart(2, '0')}
                  </span>
                </div>
              )}

              {(proactiveChips.length > 0 || suggestedReplies.length > 0) && (
                <div className="px-4 pt-2 flex flex-wrap gap-1.5">
                  {proactiveChips.map(chip => (
                    <button
                      key={chip.label}
                      onClick={() => router.push(chip.path)}
                      className="text-[9px] font-semibold px-2 py-1 rounded-full transition-opacity hover:opacity-90"
                      style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.25)', color: 'rgba(200,160,72,0.85)' }}
                    >
                      {chip.label}
                    </button>
                  ))}
                  {suggestedReplies.map(reply => (
                    <button
                      key={reply.label}
                      onClick={() => sendText(reply.message)}
                      disabled={status !== 'idle' && status !== 'listening'}
                      className="text-[9px] font-semibold px-2 py-1 rounded-full transition-opacity hover:opacity-90 disabled:opacity-40"
                      style={{ background: 'rgba(80,140,220,0.12)', border: '1px solid rgba(80,140,220,0.28)', color: 'rgba(140,180,230,0.9)' }}
                    >
                      {reply.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Conversation turns */}
              {turns.length > 0 && (
                <div
                  ref={panelRef}
                  className="px-4 space-y-4 overflow-y-auto"
                  style={{ maxHeight: '18rem', paddingTop: '0.75rem', paddingBottom: '0.75rem' }}
                >
                  {turns.map((turn, i) => (
                    <div key={i} className="space-y-2">
                      {turn.classData ? (
                        // ── Class Notes Card ──────────────────────────────
                        <div className="rounded-xl overflow-hidden" style={{ border: '1px solid rgba(80,180,120,0.25)', background: 'rgba(40,80,60,0.12)' }}>
                          {/* Header */}
                          <div className="flex items-center gap-2 px-3 py-2" style={{ background: 'rgba(60,160,100,0.12)', borderBottom: '1px solid rgba(80,180,120,0.18)' }}>
                            <BookOpen size={11} style={{ color: '#5ABF8A' }} />
                            <span className="text-[10px] font-bold tracking-widest uppercase flex-1" style={{ color: '#5ABF8A' }}>{turn.classData.subject}</span>
                            {turn.isLive && (
                              <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full animate-pulse" style={{ background: 'rgba(60,160,100,0.2)', color: '#5ABF8A', border: '1px solid rgba(80,180,120,0.3)' }}>LIVE</span>
                            )}
                          </div>
                          {/* Summary */}
                          <div className="px-3 pt-2.5 pb-1">
                            <p className="text-[11px] leading-relaxed" style={{ color: 'rgba(200,230,210,0.85)' }}>{turn.classData.summary}</p>
                          </div>
                          {/* Topics */}
                          {turn.classData.topics.length > 0 && (
                            <div className="px-3 pb-2 flex flex-wrap gap-1">
                              {turn.classData.topics.map((t, ti) => (
                                <span key={ti} className="text-[9px] font-semibold px-1.5 py-0.5 rounded" style={{ background: 'rgba(80,180,120,0.12)', color: 'rgba(90,191,138,0.8)', border: '1px solid rgba(80,180,120,0.2)' }}>{t}</span>
                              ))}
                            </div>
                          )}
                          {/* Key Points */}
                          {turn.classData.keyPoints.length > 0 && (
                            <div className="px-3 pb-2">
                              <p className="text-[9px] font-bold tracking-widest mb-1" style={{ color: 'rgba(90,191,138,0.5)' }}>KEY POINTS</p>
                              <div className="space-y-0.5">
                                {turn.classData.keyPoints.slice(0, classExpanded === i ? undefined : 4).map((kp, ki) => (
                                  <p key={ki} className="text-[10px] leading-snug" style={{ color: 'rgba(200,230,210,0.75)' }}>· {kp}</p>
                                ))}
                                {turn.classData.keyPoints.length > 4 && (
                                  <button onClick={() => setClassExpanded(classExpanded === i ? null : i)} className="flex items-center gap-0.5 mt-1" style={{ color: 'rgba(90,191,138,0.6)' }}>
                                    <ChevronDown size={10} style={{ transform: classExpanded === i ? 'rotate(180deg)' : undefined }} />
                                    <span className="text-[9px] font-semibold">{classExpanded === i ? 'Less' : `+${turn.classData.keyPoints.length - 4} more`}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                          {/* Footer: save button + tasks */}
                          <div className="px-3 pb-2.5" style={{ borderTop: '1px solid rgba(80,180,120,0.12)', paddingTop: '0.5rem' }}>
                            {(turn.classData.transcript || turn.classData.notes) && (
                              <button
                                onClick={() => {
                                  const cd = turn.classData!
                                  const lines = [
                                    `CLASS NOTES — ${cd.subject}`,
                                    `Date: ${format(new Date(), 'yyyy-MM-dd')}`,
                                    '',
                                    'SUMMARY',
                                    cd.summary,
                                    '',
                                    'TOPICS',
                                    ...cd.topics.map(t => `• ${t}`),
                                    '',
                                    'KEY POINTS',
                                    ...cd.keyPoints.map(kp => `• ${kp}`),
                                    '',
                                    'FULL NOTES',
                                    cd.notes,
                                    ...(cd.transcript ? ['', 'RAW TRANSCRIPT', cd.transcript] : []),
                                  ]
                                  const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
                                  const url = URL.createObjectURL(blob)
                                  const a = document.createElement('a')
                                  a.href = url
                                  a.download = `${cd.subject.replace(/[^a-z0-9]/gi, '_')}_${format(new Date(), 'yyyy-MM-dd')}.txt`
                                  a.click()
                                  URL.revokeObjectURL(url)
                                }}
                                className="flex items-center gap-1.5 mb-2 transition-opacity hover:opacity-80"
                                style={{ color: 'rgba(90,191,138,0.65)' }}
                              >
                                <Download size={9} />
                                <span className="text-[9px] font-semibold">Save notes & transcript</span>
                              </button>
                            )}
                            {!turn.isLive && (
                              <button
                                onClick={() => continueClassRecording(turn.classData!.transcript)}
                                className="flex items-center gap-1.5 mb-2 transition-opacity hover:opacity-80"
                                style={{ color: 'rgba(90,191,138,0.65)' }}
                              >
                                <Mic size={9} />
                                <span className="text-[9px] font-semibold">Continue recording</span>
                              </button>
                            )}
                            {turn.classData.tasksCreated.length > 0 && (
                              <div className="space-y-0.5">
                                {turn.classData.tasksCreated.map((t, ti) => (
                                  <p key={ti} className="text-[10px]" style={{ color: 'rgba(100,200,140,0.85)' }}>✓ {t}</p>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        // ── Regular Alfred Turn ───────────────────────────
                        <>
                          {turn.userText && (
                            <div className="flex justify-end">
                              <p className="text-[11px] italic px-3 py-2 rounded-xl max-w-[85%] leading-relaxed" style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.14)', color: 'rgba(200,160,72,0.85)' }}>
                                "{turn.userText}"
                              </p>
                            </div>
                          )}
                          {turn.alfredText && (
                            <div className="space-y-1.5">
                              <div className="flex items-start gap-2.5">
                                <div className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 text-[9px] font-bold" style={{ background: 'rgba(200,160,72,0.18)', color: '#C8A048' }}>A</div>
                                <p className="text-xs leading-relaxed flex-1" style={{ color: 'var(--color-espresso-light)' }}>{turn.alfredText}</p>
                              </div>
                              {turn.actions.length > 0 && (
                                <div className="ml-7 flex flex-wrap gap-1 pt-0.5">
                                  {parseActionPills(turn.actions).map((pill, j) => (
                                    <motion.div
                                      key={j}
                                      initial={{ opacity: 0, y: 4 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      transition={{ duration: 0.22, delay: j * 0.06 }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
                                      style={{
                                        background: pill.error ? 'rgba(180,60,60,0.10)' : 'rgba(200,160,72,0.08)',
                                        border: pill.error ? '1px solid rgba(180,60,60,0.22)' : '1px solid rgba(200,160,72,0.18)',
                                        color: pill.error ? 'rgba(200,100,100,0.85)' : 'rgba(200,160,72,0.75)',
                                        fontSize: '10px',
                                        lineHeight: '1.4',
                                        flexShrink: 0,
                                      }}
                                    >
                                      <span style={{ display: 'flex', alignItems: 'center', opacity: 0.85 }}>{pill.icon}</span>
                                      <span>{pill.label}</span>
                                    </motion.div>
                                  ))}
                                </div>
                              )}
                              <StatPopover
                                alfredText={turn.alfredText}
                                visible={i === turns.length - 1}
                              />
                              {turn.links && turn.links.length > 0 && (
                                <div className="ml-7 flex flex-col gap-1.5 mt-1">
                                  {turn.links.map(link => (
                                    <button
                                      key={link.url}
                                      onClick={() => window.open(link.url, '_blank', 'noopener,noreferrer')}
                                      className="flex items-center gap-1.5 text-left text-[10px] px-2 py-1.5 rounded-lg transition-opacity hover:opacity-90 max-w-full"
                                      style={{ background: 'rgba(74,106,138,0.14)', border: '1px solid rgba(74,106,138,0.28)', color: 'rgba(180,200,220,0.9)' }}
                                    >
                                      <ExternalLink size={10} className="flex-shrink-0" style={{ color: '#6A8AAA' }} />
                                      <span className="truncate">{link.title}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Status hint */}
              {!isIdleWithPanel && (
                <div className="px-4 pb-4" style={{ paddingTop: turns.length > 0 ? '0.5rem' : '0' }}>
                  {status === 'listening' && (
                    <p className="text-xs" style={{ color: isClass ? 'rgba(90,191,138,0.7)' : 'var(--color-espresso-muted)', borderTop: turns.length > 0 ? '1px solid rgba(80,120,200,0.10)' : 'none', paddingTop: turns.length > 0 ? '0.75rem' : '0' }}>
                      {isClass ? 'Recording until you tap mic — works for full lectures.' : isLong ? 'Speak freely — tap mic when done.' : `Speak — ${aiName} sends when you pause.`}
                    </p>
                  )}
                  {status === 'recording' && (
                    <p className="text-xs" style={{ color: isClass ? 'rgba(90,191,138,0.85)' : isLong ? 'rgba(100,150,220,0.85)' : silencePending ? 'rgba(200,160,72,0.85)' : 'var(--color-espresso-muted)', borderTop: turns.length > 0 ? '1px solid rgba(80,120,200,0.10)' : 'none', paddingTop: turns.length > 0 ? '0.75rem' : '0' }}>
                      {isClass ? 'Tap mic when class is done — notes will be extracted.' : isLong ? 'Tap mic to stop and send.' : silencePending ? 'Sending in a moment…' : 'Tap mic to send early.'}
                    </p>
                  )}
                  {(status === 'transcribing' || status === 'thinking') && (
                    <div
                      className="flex flex-col gap-2"
                      style={{
                        borderTop: turns.length > 0 ? '1px solid rgba(80,120,200,0.10)' : 'none',
                        paddingTop: turns.length > 0 ? '0.75rem' : '0',
                      }}
                    >
                      {/* Three soft gold dots */}
                      <div className="flex items-center gap-1.5">
                        {[0, 1, 2].map(d => (
                          <motion.div
                            key={d}
                            className="rounded-full"
                            style={{ width: 5, height: 5, background: isClass ? 'rgba(90,191,138,0.55)' : 'rgba(200,160,72,0.55)' }}
                            animate={{ opacity: [0.3, 1, 0.3], scale: [0.85, 1.15, 0.85] }}
                            transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut', delay: d * 0.22 }}
                          />
                        ))}
                        {/* Cycling status word with fade transition */}
                        <AnimatePresence mode="wait">
                          <motion.span
                            key={thinkingPhraseIdx}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.38 }}
                            className="text-[10px] ml-1"
                            style={{ color: isClass ? 'rgba(90,191,138,0.7)' : 'var(--color-espresso-muted)' }}
                          >
                            {isClass
                              ? (status === 'transcribing' ? 'Transcribing class audio…' : 'Extracting notes, tasks, and key points…')
                              : THINKING_PHRASES[thinkingPhraseIdx]}
                          </motion.span>
                        </AnimatePresence>
                      </div>
                    </div>
                  )}
                  {status === 'speaking' && (
                    <p className="text-xs" style={{ color: 'var(--color-espresso-muted)', borderTop: turns.length > 0 ? '1px solid rgba(80,120,200,0.10)' : 'none', paddingTop: turns.length > 0 ? '0.75rem' : '0' }}>
                      Tap mic to interrupt.
                    </p>
                  )}
                  {status === 'error' && (
                    <div className="space-y-2" style={{ borderTop: turns.length > 0 ? '1px solid rgba(80,120,200,0.10)' : 'none', paddingTop: turns.length > 0 ? '0.75rem' : '0' }}>
                      <p className="text-xs leading-relaxed" style={{ color: '#C86070' }}>{errorMsg}</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Type instead…"
                          value={textFallback}
                          onChange={e => setTextFallback(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') sendText(textFallback) }}
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg outline-none"
                          style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(200,160,72,0.18)', color: 'rgba(200,220,240,0.8)' }}
                        />
                        <button
                          onClick={() => sendText(textFallback)}
                          className="text-[11px] font-semibold px-3 py-1.5 rounded-lg"
                          style={{ background: 'rgba(200,160,72,0.10)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.22)' }}
                        >
                          Send
                        </button>
                      </div>
                      <button
                        onClick={() => openMic()}
                        className="text-[10px] font-semibold transition-opacity"
                        style={{ color: 'rgba(130,160,200,0.5)' }}
                      >
                        Try mic again
                      </button>
                    </div>
                  )}
                  {status === 'idle' && turns.length > 0 && (
                    <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)', borderTop: '1px solid rgba(80,120,200,0.10)', paddingTop: '0.75rem' }}>
                      Tap the mic to continue.
                    </p>
                  )}
                </div>
              )}

              </>)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
