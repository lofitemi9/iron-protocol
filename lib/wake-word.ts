/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
/** Shared wake-word detection helpers — used by /api/wake and WakeWordIndicator. */

export const AI_PRESET_NAMES = ['Anima', 'Alfred', 'Aria', 'Atlas', 'Sage', 'Nova', 'Echo', 'Cipher'] as const
export type AiPresetName = typeof AI_PRESET_NAMES[number]

/** Match "anima" and common STT mishearings of "ah-knee-mah". Kept byte-identical — the primary user's model is never retrained. */
export const ANIMA_PATTERN =
  /\banim[ae][rhmn]?\b|\banim[ae]s\b|\banimal\b|\banimo\b|\banom[ae][rh]?\b|\banam[ae][rh]?\b|\byanima\b|\bnimm?[ae][rh]?\b|\bnima\b|\ba[\s-]?h?[\s-]?nima\b|\banemas?\b|\banimah\b|\banimals\b/i

const WAKE_VARIANTS: Record<string, string[]> = {
  alfred: ['alfred', 'alfreds', 'alfrid', 'alfried', 'alferd', 'alfread', 'alfredo', 'alford', 'alfert', 'albert', 'alfie', 'elfred', 'ulfred', 'al fred', 'all fred', 'alf red'],
  aria:   ['aria', 'arias', 'arya', 'ariya', 'ariah', 'arieh', 'aaria', 'oria', 'area', 'ar ya', 'are ya'],
  atlas:  ['atlas', 'atlass', 'atlus', 'adlas', 'atlast', 'at last', 'at les', 'addles'],
  sage:   ['sage', 'sages', 'saige', 'sayge', 'sege', 'seige', 'say ge'],
  nova:   ['nova', 'novas', 'novah', 'nover', 'novia', 'no va', 'noova', 'nava'],
  echo:   ['echo', 'echos', 'echoes', 'ecko', 'ekko', 'eko', 'ecco', 'eco', 'e co'],
  cipher: ['cipher', 'ciphers', 'cypher', 'cyphers', 'cifer', 'cyfer', 'sifer', 'sypher', 'cyper', 'siper', 'cy fur'],
}

const patternCache = new Map<string, RegExp>()

export function buildWakePattern(aiName: string): RegExp {
  const lower = aiName.toLowerCase()
  if (lower === 'anima') return ANIMA_PATTERN
  if (patternCache.has(lower)) return patternCache.get(lower)!
  const variants = WAKE_VARIANTS[lower]
  if (!variants || variants.length === 0) return ANIMA_PATTERN
  const alts = variants.map(v => v.replace(/[\s-]+/g, '[\\s-]?').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const re = new RegExp(`\\b(?:${alts})\\b`, 'i')
  patternCache.set(lower, re)
  return re
}

/** Stable IndexedDB keys shared between WakeWordTrainer and WakeWordIndicator. */
export function wakeModelKey(aiName: string): string {
  const l = aiName.toLowerCase()
  return l === 'anima' ? 'indexeddb://anima-wake-model' : `indexeddb://wake-model-${l}`
}

export function wakeTransferName(aiName: string): string {
  const l = aiName.toLowerCase()
  return l === 'anima' ? 'anima-wake' : `wake-${l}`
}

// ── Internal helpers ──────────────────────────────────────────────────────────

const WAKE_FILLERS = new Set(['hey', 'hi', 'ok', 'okay', 'yo', 'please', 'the', 'a', 'um', 'uh'])

/** Non-Latin scripts Whisper/Deepgram hallucinate from ambient TV/audio. */
const NON_LATIN_RE = /[؀-ۿ一-鿿Ѐ-ӿ֐-׿ऀ-ॿঀ-৿฀-๿]/g

/** Ambient dialogue often mentions foreign languages — not wake intent. */
const LANGUAGE_MENTION_RE =
  /\b(farsi|persian|arabic|chinese|spanish|french|german|hindi|urdu|korean|japanese|portuguese|italian|russian|mandarin|cantonese)\b/i

export type WakeRejectReason =
  | 'empty'
  | 'non_english'
  | 'too_long'
  | 'no_wake_word'
  | 'wake_not_primary'

export type WakeCheckResult = {
  keyword: boolean
  rejectReason?: WakeRejectReason
}

/** Returns true when transcript looks like English wake speech, not TV/ambient hallucination. */
export function isEnglishTranscript(text: string, pattern?: RegExp): boolean {
  const clean = text.trim()
  if (!clean) return false

  const nonLatin = clean.match(NON_LATIN_RE)
  if (nonLatin && nonLatin.length > 0) return false

  const letters = clean.replace(/[^a-zA-ZÀ-ɏ']/g, '')
  const asciiLetters = clean.replace(/[^a-zA-Z']/g, '')
  if (letters.length > 0 && asciiLetters.length / letters.length < 0.9) return false

  const p = pattern ?? ANIMA_PATTERN
  const words = clean.split(/\s+/).filter(Boolean)
  if (LANGUAGE_MENTION_RE.test(clean) && words.length > 4 && !p.test(words.slice(0, 2).join(' '))) {
    return false
  }

  return true
}

function findWakeWordIndex(words: string[], pattern: RegExp): number {
  for (let i = 0; i < words.length; i++) {
    if (pattern.test(words[i]!)) return i
  }
  return -1
}

function isStandaloneWake(text: string, words: string[], pattern: RegExp): boolean {
  const stripped = text
    .replace(pattern, ' ')
    .replace(/\b(hey|hi|ok|okay|yo|please|the|a|um|uh)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!stripped) return true

  if (words.length <= 2) return pattern.test(text)

  const wakeIdx = findWakeWordIndex(words, pattern)
  if (wakeIdx < 0) return false
  const before = words.slice(0, wakeIdx).filter(w => !WAKE_FILLERS.has(w.replace(/[^a-z]/gi, '').toLowerCase()))
  return before.length === 0
}

/**
 * Wake keyword is true only when the wake word is primary intent:
 * - in first 3 words ("anima", "hey anima", "anima what's on today")
 * - short utterance (≤6 words) with no narrative lead-in
 * - standalone wake ("anima" / "hey anima" only)
 */
export function detectWakeKeyword(transcript: string, aiName = 'Anima'): WakeCheckResult {
  const text = transcript.toLowerCase().trim()
  if (!text) return { keyword: false, rejectReason: 'empty' }

  const pattern = buildWakePattern(aiName)

  if (!isEnglishTranscript(text, pattern)) {
    return { keyword: false, rejectReason: 'non_english' }
  }

  const words = text.split(/\s+/).filter(Boolean)
  if (!pattern.test(text)) {
    return { keyword: false, rejectReason: 'no_wake_word' }
  }

  const prefix = words.slice(0, 3).join(' ')
  if (pattern.test(prefix)) {
    return { keyword: true }
  }

  if (words.length <= 6) {
    const wakeIdx = findWakeWordIndex(words, pattern)
    if (wakeIdx >= 0 && wakeIdx === words.length - 1 && words.length > 4) {
      const before = words.slice(0, wakeIdx).filter(
        w => !WAKE_FILLERS.has(w.replace(/[^a-z]/gi, '').toLowerCase())
      )
      if (before.length >= 3) {
        return { keyword: false, rejectReason: 'wake_not_primary' }
      }
    }
    return { keyword: true }
  }

  if (isStandaloneWake(text, words, pattern)) {
    return { keyword: true }
  }

  if (words.length > 6) {
    return { keyword: false, rejectReason: 'too_long' }
  }

  return { keyword: false, rejectReason: 'wake_not_primary' }
}

export const WAKE_MIN_BLOB_BYTES = 8000
export const WAKE_GARBAGE_PAUSE_MS = 10_000
export const WAKE_GARBAGE_THRESHOLD = 3

/** Reject reasons that indicate ambient TV / hallucination — client circuit breaker uses these. */
export const WAKE_GARBAGE_REJECT_REASONS: WakeRejectReason[] = [
  'non_english',
  'too_long',
  'wake_not_primary',
]

/** Strip wake-word tokens from a greeting phrase (VoiceLogger wake handler). */
export function stripWakeWords(text: string, aiName = 'Anima'): string {
  const pattern = buildWakePattern(aiName)
  return text
    .replace(pattern, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
