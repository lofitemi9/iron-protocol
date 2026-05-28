/** Format BusinessPitchSession feedback for Alfred context + tools. */

export type PitchDimension = { key?: string; label: string; score: number; feedback: string }

export type PitchFeedbackJson = {
  overallScore?: number
  dimensions?: PitchDimension[]
  hook?: { score: number; feedback: string }
  valueProp?: { score: number; feedback: string }
  clarity?: { score: number; feedback: string }
  confidence?: { score: number; feedback: string }
  cta?: { score: number; feedback: string }
  strengths?: string[]
  improvements?: string[]
  nextStep?: string
  timeAssessment?: string
}

export type PitchSessionRow = {
  score: number
  duration: number
  pitchType: string
  createdAt: Date | string
  feedback: unknown
}

export function getPitchDimensions(fb: PitchFeedbackJson): PitchDimension[] {
  if (fb.dimensions && Array.isArray(fb.dimensions)) return fb.dimensions
  const legacy: PitchDimension[] = []
  if (fb.hook) legacy.push({ label: 'Hook', score: fb.hook.score, feedback: fb.hook.feedback })
  if (fb.valueProp) legacy.push({ label: 'Value Prop', score: fb.valueProp.score, feedback: fb.valueProp.feedback })
  if (fb.clarity) legacy.push({ label: 'Clarity', score: fb.clarity.score, feedback: fb.clarity.feedback })
  if (fb.confidence) legacy.push({ label: 'Confidence', score: fb.confidence.score, feedback: fb.confidence.feedback })
  if (fb.cta) legacy.push({ label: 'Call to Action', score: fb.cta.score, feedback: fb.cta.feedback })
  return legacy
}

export function getLowestDimension(fb: PitchFeedbackJson): PitchDimension | null {
  const dims = getPitchDimensions(fb)
  if (!dims.length) return null
  return dims.reduce((min, d) => (d.score < min.score ? d : min), dims[0]!)
}

export function formatPitchSessionSummary(session: PitchSessionRow, index?: number): string {
  const fb = (session.feedback ?? {}) as PitchFeedbackJson
  const dims = getPitchDimensions(fb)
  const date = typeof session.createdAt === 'string'
    ? session.createdAt.slice(0, 10)
    : session.createdAt.toISOString().slice(0, 10)
  const prefix = index !== undefined ? `Session ${index + 1}` : 'Latest pitch'
  const dimLine = dims.length
    ? dims.map(d => `${d.label} ${d.score}/10`).join(', ')
    : 'no dimension scores'
  const improvements = (fb.improvements ?? []).slice(0, 2).join('; ')
  const nextStep = fb.nextStep ?? ''
  return [
    `${prefix} (${session.pitchType}, ${date}, ${session.duration}s, score ${session.score}/10): ${dimLine}`,
    improvements ? `Improvements: ${improvements}` : '',
    nextStep ? `Next step: ${nextStep}` : '',
  ].filter(Boolean).join('\n')
}

export function formatPitchSituationHint(ventureName: string, session: PitchSessionRow): string {
  const fb = (session.feedback ?? {}) as PitchFeedbackJson
  const lowest = getLowestDimension(fb)
  if (!lowest) return ''
  const date = typeof session.createdAt === 'string'
    ? session.createdAt.slice(0, 10)
    : session.createdAt.toISOString().slice(0, 10)
  return `[Pitch Situation] ${ventureName} — last pitch ${date} (${session.pitchType}, ${session.score}/10). Weakest dimension: ${lowest.label} (${lowest.score}/10) — ${lowest.feedback.slice(0, 120)}${lowest.feedback.length > 120 ? '…' : ''}. Next step from coach: ${fb.nextStep ?? 'not recorded'}. Surface this when Temi asks about pitch, founder work, or "let's get to work" on this venture.`
}
