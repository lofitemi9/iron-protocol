/**
 * Regex-first situation detection; Haiku refines ambiguous "general" utterances only.
 */

import Anthropic from '@anthropic-ai/sdk'
import {
  detectSituation,
  type AnimaSituation,
  type SituationDetectInput,
} from './situation-engine'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

const VALID_SITUATIONS: AnimaSituation[] = [
  'schedule_meeting',
  'pitch_prep',
  'log_meeting',
  'deep_work',
  'need_help',
  'morning_status',
  'finance_check',
  'class_transcript',
  'revenue_plan',
  'bmc_workshop',
  'general',
]

const SKIP_HAIKU_RE =
  /^(yes|no|ok|okay|thanks|thank you|stop|bye|goodbye|cancel|never mind|sure|yep|nope)\.?$/i

async function refineWithHaiku(userMessage: string): Promise<AnimaSituation | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null
  if (userMessage.trim().length < 14) return null
  if (SKIP_HAIKU_RE.test(userMessage.trim())) return null

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 900)

  try {
    const res = await anthropic.messages.create(
      {
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 24,
        temperature: 0,
        system: `Classify Temi's voice utterance into exactly ONE situation label for a personal OS assistant.
Labels: schedule_meeting, pitch_prep, log_meeting, deep_work, need_help, morning_status, finance_check, class_transcript, revenue_plan, bmc_workshop, general.
Reply with ONLY the label, nothing else.`,
        messages: [{ role: 'user', content: userMessage.slice(0, 400) }],
      },
      { signal: controller.signal },
    )
    const raw = res.content
      .filter(b => b.type === 'text')
      .map(b => (b as { type: 'text'; text: string }).text)
      .join('')
      .trim()
      .toLowerCase()
      .replace(/[^a-z_]/g, '')

    const hit = VALID_SITUATIONS.find(s => raw === s || raw.startsWith(s))
    return hit && hit !== 'general' ? hit : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Regex fast path; optional Haiku when still general. */
export async function resolveSituation(input: SituationDetectInput): Promise<AnimaSituation> {
  const regex = detectSituation(input)
  if (regex !== 'general') return regex

  const refined = await refineWithHaiku(input.userMessage)
  return refined ?? regex
}
