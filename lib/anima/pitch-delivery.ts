import type { AnimaSituation } from './situation-engine'
import type { PitchType } from '@/lib/pitch-analysis'

const EXPLICIT_PITCH_RE =
  /\b(listen to my pitch|here('s| is) my pitch|my pitch is|rate (this |my )?pitch|feedback on (this |my )?pitch|here'?s the pitch|i('m| am) pitching|give me feedback on (this |my )?pitch)\b/i

const PITCH_KEYWORDS =
  /\b(founder|startup|market|customer|solution|problem|business|entrepreneur|product|research|validate|platform|saas|revenue|opportunity|segment)\b/gi

/** True when the utterance is likely a delivered pitch monologue (not just pitch prep chat). */
export function isPitchDelivery(message: string, situation: AnimaSituation): boolean {
  const m = message.trim()
  if (m.length < 100) return false
  if (EXPLICIT_PITCH_RE.test(m)) return true

  const words = m.split(/\s+/).filter(Boolean).length
  const keywordHits = (m.match(PITCH_KEYWORDS) || []).length

  if (situation === 'pitch_prep' && words >= 35 && keywordHits >= 4) return true
  if (words >= 55 && keywordHits >= 5) return true

  return false
}

export function estimatePitchDurationSec(message: string): number {
  const words = message.split(/\s+/).filter(Boolean).length
  return Math.max(15, Math.round(words / 2.4))
}

export function inferPitchTypeFromTranscript(message: string, durationSec: number): PitchType {
  const m = message.toLowerCase()
  if (/\b(30.?second|thirty second|half.?minute)\b/.test(m)) return 'thirty_second'
  if (/\b(elevator pitch|60.?second|ninety second|90.?second|one minute)\b/.test(m)) return 'elevator'
  if (/\b(long pitch|3.?minute|five minute|demo day|full pitch)\b/.test(m)) return 'long'
  if (durationSec <= 50) return 'thirty_second'
  if (durationSec >= 150) return 'long'
  return 'elevator'
}
