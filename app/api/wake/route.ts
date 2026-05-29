import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import {
  detectWakeKeyword,
  isEnglishTranscript,
  buildWakePattern,
  WAKE_MIN_BLOB_BYTES,
  AI_PRESET_NAMES,
} from '@/lib/wake-word'
import { getCurrentUserId } from '@/lib/auth'

async function resolveWakeName(clientWakeWord?: string): Promise<string> {
  if (clientWakeWord && (AI_PRESET_NAMES as readonly string[]).includes(clientWakeWord)) {
    return clientWakeWord
  }
  try {
    const userId = await getCurrentUserId()
    const cfg = await prisma.userConfig.findUnique({ where: { userId }, select: { aiName: true } })
    if (cfg?.aiName) return cfg.aiName
  } catch { /* unauthenticated public call — fall through */ }
  return 'Anima'
}

async function transcribeWake(buffer: Buffer, mime: string, aiName: string): Promise<string | null> {
  if (!process.env.DEEPGRAM_API_KEY) return null

  const dgRes = await fetch(
    `https://api.deepgram.com/v1/listen?model=nova-3&language=en&smart_format=false&punctuate=false&keyterm=${encodeURIComponent(aiName)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`,
        'Content-Type': mime,
      },
      body: new Uint8Array(buffer),
    }
  )

  if (!dgRes.ok) {
    const errBody = await dgRes.text().catch(() => '')
    console.error(`[wake] Deepgram HTTP ${dgRes.status}:`, errBody)
    return null
  }

  prisma.apiUsage
    .upsert({
      where: { id: 'api_usage_primary' },
      update: { deepgramRequests: { increment: 1 } },
      create: {
        deepgramRequests: 1,
        claudeInputTokens: 0,
        claudeOutputTokens: 0,
        claudeRequests: 0,
        groqRequests: 0,
        geminiRequests: 0,
      },
    })
    .catch(() => {})

  const dgData = (await dgRes.json()) as {
    results?: { channels?: Array<{ alternatives?: Array<{ transcript: string }> }> }
  }
  return (dgData.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '').toLowerCase().trim()
}

export async function POST(req: Request) {
  try {
    const { audioData, mimeType, wakeWord } = await req.json()
    if (!audioData) return NextResponse.json({ keyword: false })

    const buffer = Buffer.from(audioData, 'base64')
    if (buffer.length < WAKE_MIN_BLOB_BYTES) {
      console.log(`[wake] clip too small (${buffer.length}B) — skipping STT`)
      return NextResponse.json({ keyword: false, rejectReason: 'too_short' })
    }

    const mime = ((mimeType as string) || 'audio/wav').split(';')[0]

    if (!process.env.DEEPGRAM_API_KEY) {
      console.error('[wake] DEEPGRAM_API_KEY not configured')
      return NextResponse.json({ keyword: false })
    }

    const aiName = await resolveWakeName(wakeWord as string | undefined)
    const pattern = buildWakePattern(aiName)

    const transcript = await transcribeWake(buffer, mime, aiName)
    if (!transcript) {
      return NextResponse.json({ keyword: false })
    }

    if (!isEnglishTranscript(transcript, pattern)) {
      console.log('[wake] non-English / ambient hallucination rejected:', transcript)
      return NextResponse.json({ keyword: false, transcript, rejectReason: 'non_english' })
    }

    const { keyword, rejectReason } = detectWakeKeyword(transcript, aiName)

    if (!keyword) {
      console.log('[wake] transcript:', transcript, '| keyword: false | reason:', rejectReason ?? 'no_match')
      return NextResponse.json({ keyword: false, transcript, rejectReason })
    }

    console.log('[wake] transcript:', transcript, '| keyword: true | name:', aiName)
    return NextResponse.json({ keyword: true, transcript })
  } catch (e) {
    console.error('[wake] error:', e)
    return NextResponse.json({ keyword: false })
  }
}
