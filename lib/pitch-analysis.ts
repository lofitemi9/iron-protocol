import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export type PitchType = 'thirty_second' | 'elevator' | 'long'

export type PitchDimension = { key: string; label: string; score: number; feedback: string }
export type PitchFeedback = {
  overallScore: number
  dimensions: PitchDimension[]
  strengths: string[]
  improvements: string[]
  nextStep: string
  timeAssessment: string
}

export const PITCH_PROMPTS: Record<PitchType, string> = {
  thirty_second: `You are an expert pitch coach for 30-second pitches (target: 25-40 seconds).
Score ruthlessly. A 10 should be rare. Be specific, not generic.
Return ONLY a raw JSON object (no markdown, no code blocks, no extra text):
{
  "overallScore": 0,
  "dimensions": [
    { "key": "hook", "label": "Hook", "score": 0, "feedback": "your feedback here" },
    { "key": "problemClarity", "label": "Problem Clarity", "score": 0, "feedback": "your feedback here" },
    { "key": "solutionClarity", "label": "Solution Clarity", "score": 0, "feedback": "your feedback here" },
    { "key": "memorability", "label": "Memorability", "score": 0, "feedback": "your feedback here" },
    { "key": "cta", "label": "Call to Action", "score": 0, "feedback": "your feedback here" }
  ],
  "strengths": ["strength 1", "strength 2"],
  "improvements": ["highest impact improvement", "second improvement"],
  "nextStep": "single highest-leverage improvement",
  "timeAssessment": "too short"
}
Replace all placeholder values. timeAssessment must be exactly one of: too short, on target, too long.`,

  elevator: `You are an expert pitch coach for elevator pitches (target: 60-90 seconds).
Score ruthlessly. A 10 should be rare. Be specific, not generic.
Return ONLY a raw JSON object (no markdown, no code blocks, no extra text):
{
  "overallScore": 0,
  "dimensions": [
    { "key": "hook", "label": "Hook", "score": 0, "feedback": "your feedback here" },
    { "key": "problem", "label": "Problem", "score": 0, "feedback": "your feedback here" },
    { "key": "solution", "label": "Solution", "score": 0, "feedback": "your feedback here" },
    { "key": "market", "label": "Market", "score": 0, "feedback": "your feedback here" },
    { "key": "traction", "label": "Traction / Proof", "score": 0, "feedback": "your feedback here" },
    { "key": "cta", "label": "Call to Action", "score": 0, "feedback": "your feedback here" },
    { "key": "delivery", "label": "Delivery", "score": 0, "feedback": "your feedback here" }
  ],
  "strengths": ["strength 1", "strength 2"],
  "improvements": ["highest impact improvement", "second improvement"],
  "nextStep": "single highest-leverage improvement",
  "timeAssessment": "too short"
}
Replace all placeholder values. timeAssessment must be exactly one of: too short, on target, too long.`,

  long: `You are an expert pitch coach for long-form pitches (target: 3-5 minutes).
Score ruthlessly. A 10 should be rare. Be specific, not generic.
Return ONLY a raw JSON object (no markdown, no code blocks, no extra text):
{
  "overallScore": 0,
  "dimensions": [
    { "key": "hook", "label": "Hook / Opening", "score": 0, "feedback": "your feedback here" },
    { "key": "problem", "label": "Problem / Opportunity", "score": 0, "feedback": "your feedback here" },
    { "key": "solution", "label": "Solution / Product", "score": 0, "feedback": "your feedback here" },
    { "key": "market", "label": "Market Size", "score": 0, "feedback": "your feedback here" },
    { "key": "businessModel", "label": "Business Model", "score": 0, "feedback": "your feedback here" },
    { "key": "traction", "label": "Traction / Proof", "score": 0, "feedback": "your feedback here" },
    { "key": "team", "label": "Team", "score": 0, "feedback": "your feedback here" },
    { "key": "ask", "label": "The Ask", "score": 0, "feedback": "your feedback here" },
    { "key": "storyFlow", "label": "Story & Flow", "score": 0, "feedback": "your feedback here" }
  ],
  "strengths": ["strength 1", "strength 2"],
  "improvements": ["highest impact improvement", "second improvement"],
  "nextStep": "single highest-leverage improvement",
  "timeAssessment": "too short"
}
Replace all placeholder values. timeAssessment must be exactly one of: too short, on target, too long.`,
}

export function normalizePitchType(raw: string | undefined, durationSec: number): PitchType {
  if (raw === 'thirty_second' || raw === '30_second' || raw === '30s') return 'thirty_second'
  if (raw === 'long' || raw === 'long_pitch') return 'long'
  if (raw === 'elevator') return 'elevator'
  if (durationSec <= 50) return 'thirty_second'
  if (durationSec >= 150) return 'long'
  return 'elevator'
}

export async function analyzePitchTranscript(
  transcript: string,
  pitchType: PitchType,
  durationSec: number,
): Promise<PitchFeedback> {
  const type = pitchType in PITCH_PROMPTS ? pitchType : 'elevator'
  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 2000,
    system: PITCH_PROMPTS[type],
    messages: [{
      role: 'user',
      content: `PITCH TRANSCRIPT (${type.replace('_', '-')} pitch, ~${durationSec}s):\n${transcript.trim()}`,
    }],
  })

  const rawText = response.content
    .filter(b => b.type === 'text')
    .map(b => (b as Anthropic.TextBlock).text)
    .join('')

  const jsonMatch = rawText.match(/\{[\s\S]*\}/)
  if (!jsonMatch) throw new Error('Could not parse pitch feedback JSON')

  const feedback = JSON.parse(jsonMatch[0]) as PitchFeedback

  prisma.apiUsage.upsert({
    where: { id: 'api_usage_primary' },
    update: {
      claudeInputTokens: { increment: response.usage.input_tokens },
      claudeOutputTokens: { increment: response.usage.output_tokens },
      claudeRequests: { increment: 1 },
    },
    create: {
      claudeInputTokens: response.usage.input_tokens,
      claudeOutputTokens: response.usage.output_tokens,
      claudeRequests: 1,
      groqRequests: 0,
    },
  }).catch(() => {})

  return feedback
}

export type SavedPitchSession = {
  sessionId: string
  businessId: string
  businessName: string
  score: number
  pitchType: PitchType
  feedback: PitchFeedback
  transcript: string
  summary: string
}

export async function savePitchSessionForBusiness(
  businessId: string,
  businessName: string,
  transcript: string,
  pitchType: PitchType,
  durationSec: number,
): Promise<SavedPitchSession> {
  const trimmed = transcript.trim()
  if (trimmed.length < 40) {
    throw new Error('Transcript too short for pitch analysis')
  }

  const feedback = await analyzePitchTranscript(trimmed, pitchType, durationSec)
  const session = await prisma.businessPitchSession.create({
    data: {
      businessId,
      transcript: trimmed,
      feedback,
      score: feedback.overallScore,
      duration: durationSec,
      pitchType,
    },
  })

  const weakest = [...feedback.dimensions].sort((a, b) => a.score - b.score)[0]
  const summary = `Session saved (${pitchType}, ${durationSec}s) — score ${feedback.overallScore}/10. Weakest: ${weakest?.label ?? 'n/a'} (${weakest?.score ?? 0}/10). ID: ${session.id}`

  return {
    sessionId: session.id,
    businessId,
    businessName,
    score: feedback.overallScore,
    pitchType,
    feedback,
    transcript: trimmed,
    summary,
  }
}
