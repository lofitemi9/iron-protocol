import Groq from 'groq-sdk'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import {
  analyzePitchTranscript,
  normalizePitchType,
  type PitchType,
} from '@/lib/pitch-analysis'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

let _groq: Groq | null = null
const getGroq = () => { if (!_groq) _groq = new Groq({ apiKey: process.env.GROQ_API_KEY }); return _groq }
let _gemini: GoogleGenerativeAI | null = null
const getGemini = () => { if (!_gemini) _gemini = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!); return _gemini }

function mimeToExt(mime: string) {
  const map: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' }
  return map[mime] ?? 'webm'
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const sessions = await prisma.businessPitchSession.findMany({
    where: { businessId: id },
    orderBy: { createdAt: 'desc' },
    take: 10,
  })
  return NextResponse.json(sessions)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { sessionId } = await req.json()
  await prisma.businessPitchSession.deleteMany({ where: { id: sessionId, businessId: id } }).catch(() => {})
  return NextResponse.json({ ok: true })
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  try {
    const body = await req.json()
    const { audioData, mimeType, duration, pitchType = 'elevator', transcript: transcriptIn } = body

    let transcript = (transcriptIn as string | undefined)?.trim() || ''
    const durationSec = (duration as number) || 0

    if (!transcript && audioData) {
      const type = normalizePitchType(pitchType as string, durationSec)
      const mime = ((mimeType as string) || 'audio/webm').split(';')[0]
      let groqOk = false

      try {
        const ext = mimeToExt(mime)
        const buffer = Buffer.from(audioData as string, 'base64')
        const file = new File([buffer], `pitch.${ext}`, { type: mime })
        const result = await getGroq().audio.transcriptions.create({
          file, model: 'whisper-large-v3-turbo', language: 'en', temperature: 0,
          prompt: 'Startup pitch. Confident speaker presenting a business idea to investors.',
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
        return NextResponse.json({ error: 'Could not transcribe — speak clearly and try again' }, { status: 400 })
      }

      const feedback = await analyzePitchTranscript(transcript, type, durationSec || 60)
      const session = await prisma.businessPitchSession.create({
        data: { businessId: id, transcript, feedback, score: feedback.overallScore, duration: durationSec, pitchType: type },
      })
      return NextResponse.json({ ...session, feedback, transcript })
    }

    if (!transcript || transcript.length < 40) {
      return NextResponse.json({ error: 'No pitch transcript — provide audio or transcript text' }, { status: 400 })
    }

    const type = normalizePitchType(pitchType as string, durationSec || Math.round(transcript.split(/\s+/).length / 2.4)) as PitchType
    const estDuration = durationSec || Math.round(transcript.split(/\s+/).length / 2.4)
    const feedback = await analyzePitchTranscript(transcript, type, estDuration)
    const session = await prisma.businessPitchSession.create({
      data: { businessId: id, transcript, feedback, score: feedback.overallScore, duration: estDuration, pitchType: type },
    })

    return NextResponse.json({ ...session, feedback, transcript })
  } catch (e) {
    console.error('Pitch error:', e)
    return NextResponse.json({ error: 'Pitch analysis unavailable' }, { status: 500 })
  }
}
