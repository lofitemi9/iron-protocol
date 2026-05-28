import Anthropic from '@anthropic-ai/sdk'
import Groq from 'groq-sdk'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

let _groq: Groq | null = null
const getGroq = () => { if (!_groq) _groq = new Groq({ apiKey: process.env.GROQ_API_KEY }); return _groq }

let _gemini: GoogleGenerativeAI | null = null
const getGemini = () => { if (!_gemini) _gemini = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!); return _gemini }

function mimeToExt(mime: string) {
  const map: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' }
  return map[mime] ?? 'webm'
}

const PITCH_PROMPT = `You are an expert startup pitch coach. Analyze this pitch transcript and return a structured JSON feedback object.

Rules:
- Be specific and actionable, not generic
- Score ruthlessly — a 10/10 should be rare
- nextStep must be the single highest-leverage improvement

Return ONLY valid JSON matching this shape:
{
  "overallScore": number 0-100,
  "hook": { "score": number 0-10, "feedback": "string" },
  "valueProp": { "score": number 0-10, "feedback": "string" },
  "clarity": { "score": number 0-10, "feedback": "string" },
  "confidence": { "score": number 0-10, "feedback": "string" },
  "cta": { "score": number 0-10, "feedback": "string" },
  "strengths": ["string"],
  "improvements": ["string ordered by impact"],
  "nextStep": "single most important improvement to practice"
}`

export async function DELETE(req: Request) {
  const userId = await uid()
  const { id } = await req.json()
  await prisma.pitchSession.deleteMany({ where: { id, userId } })
  return NextResponse.json({ ok: true })
}

export async function GET() {
  const userId = await uid()
  const sessions = await prisma.pitchSession.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 10,
  })
  return NextResponse.json(sessions)
}

export async function POST(req: Request) {
  const userId = await uid()
  try {
    const { audioData, mimeType, duration } = await req.json()
    if (!audioData) return NextResponse.json({ error: 'No audio data' }, { status: 400 })

    const mime = ((mimeType as string) || 'audio/webm').split(';')[0]

    // Transcribe — Groq → Gemini fallback
    let transcript = ''
    let groqOk = false
    try {
      const ext = mimeToExt(mime)
      const buffer = Buffer.from(audioData as string, 'base64')
      const file = new File([buffer], `pitch.${ext}`, { type: mime })
      const result = await getGroq().audio.transcriptions.create({
        file, model: 'whisper-large-v3-turbo', language: 'en', temperature: 0,
        prompt: 'Startup pitch. Confident speaker presenting a business idea.',
      })
      transcript = result.text?.trim() || ''
      groqOk = true
    } catch { /* fall through */ }

    if (!groqOk && process.env.GEMINI_API_KEY) {
      try {
        const model = getGemini().getGenerativeModel({ model: 'gemini-1.5-flash' })
        const result = await model.generateContent([
          { inlineData: { data: audioData as string, mimeType: mime } },
          'Transcribe this pitch audio exactly as spoken. Return only the words.',
        ])
        transcript = result.response.text().trim()
      } catch { /* ignore */ }
    }

    if (!transcript || transcript.length < 10) {
      return NextResponse.json({ error: 'Could not transcribe audio — speak clearly and try again' }, { status: 400 })
    }

    // Analyze with Claude
    const response = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1200,
      system: PITCH_PROMPT,
      messages: [{ role: 'user', content: `PITCH TRANSCRIPT:\n${transcript}` }],
    })

    const rawText = response.content.filter(b => b.type === 'text').map(b => (b as Anthropic.TextBlock).text).join('')

    type PitchFeedback = {
      overallScore: number
      hook: { score: number; feedback: string }
      valueProp: { score: number; feedback: string }
      clarity: { score: number; feedback: string }
      confidence: { score: number; feedback: string }
      cta: { score: number; feedback: string }
      strengths: string[]
      improvements: string[]
      nextStep: string
    }

    let feedback: PitchFeedback
    try {
      const cleaned = rawText.replace(/^```json?\n?/, '').replace(/\n?```$/, '').trim()
      feedback = JSON.parse(cleaned) as PitchFeedback
    } catch {
      return NextResponse.json({ error: 'Could not parse feedback' }, { status: 500 })
    }

    const session = await prisma.pitchSession.create({
      data: {
        userId,
        transcript,
        feedback,
        score: feedback.overallScore,
        duration: (duration as number) || 0,
      },
    })

    prisma.apiUsage.upsert({
      where: { id: 'api_usage_primary' },
      update: { claudeInputTokens: { increment: response.usage.input_tokens }, claudeOutputTokens: { increment: response.usage.output_tokens }, claudeRequests: { increment: 1 } },
      create: { claudeInputTokens: response.usage.input_tokens, claudeOutputTokens: response.usage.output_tokens, claudeRequests: 1, groqRequests: 0 },
    }).catch(() => {})

    return NextResponse.json({ ...session, feedback, transcript })
  } catch (e) {
    console.error('Pitch error:', e)
    return NextResponse.json({ error: 'Pitch analysis unavailable' }, { status: 500 })
  }
}
