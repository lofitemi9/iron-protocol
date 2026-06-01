import Groq from 'groq-sdk'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { format } from 'date-fns'
import { getKimi, KIMI_MODEL } from '@/lib/ai/provider'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

let _groq: Groq | null = null
function getGroq(): Groq {
  if (!_groq) _groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
  return _groq
}

let _gemini: GoogleGenerativeAI | null = null
function getGemini(): GoogleGenerativeAI {
  if (!_gemini) _gemini = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)
  return _gemini
}

function mimeToExt(mime: string): string {
  const map: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/m4a': 'm4a' }
  return map[mime] ?? 'webm'
}

async function transcribeWithGroq(audioBase64: string, mimeType: string): Promise<string> {
  const ext = mimeToExt(mimeType)
  const buffer = Buffer.from(audioBase64, 'base64')
  const file = new File([buffer], `class.${ext}`, { type: mimeType })
  const result = await getGroq().audio.transcriptions.create({
    file,
    model: 'whisper-large-v3-turbo',
    language: 'en',
    temperature: 0,
    prompt: 'Class lecture. Academic content. Teacher and students speaking.',
  })
  return result.text?.trim() || ''
}

async function transcribeWithGemini(audioBase64: string, mimeType: string): Promise<string> {
  const model = getGemini().getGenerativeModel({ model: 'gemini-1.5-flash' })
  const result = await model.generateContent([
    { inlineData: { data: audioBase64, mimeType } },
    'Transcribe this class lecture audio exactly as spoken. Return only the spoken words — no labels, no commentary.',
  ])
  return result.response.text().trim()
}

const CLASS_NOTES_PROMPT = `You are an expert class note-taker. You receive a raw transcript of a lecture or class session and return a structured JSON object.

Rules:
- Extract every factual statement, definition, formula, date, and concept — be thorough with keyPoints
- Identify tasks/assignments/homework from context (due dates, "for next class", "hand in", "submit", "assignment", "homework", "read", "study", etc.)
- Infer the subject from content if not explicitly stated
- Speakers: if there are clear teacher/student exchanges note them, otherwise just "Lecturer"
- notes field: clean organized prose notes grouped by topic — no markdown symbols

Return ONLY valid JSON matching this exact shape:
{
  "subject": "string — course name or topic, e.g. 'Biology 101' or 'Calculus'",
  "summary": "string — 2-3 sentences covering what was taught",
  "topics": ["array of main topic headings covered"],
  "keyPoints": ["array of key facts, definitions, formulas, dates, concepts — be exhaustive"],
  "tasks": [
    { "title": "string", "deadline": "string or null", "priority": "high|medium|low" }
  ],
  "speakers": ["Teacher", "Student"],
  "notes": "string — full organized plain-text notes"
}`

export async function POST(req: Request) {
  try {
    const userId = await uid()
    const { audioData, mimeType, localDate, snapshot, existingTranscript } = await req.json()
    const today = (localDate as string) || format(new Date(), 'yyyy-MM-dd')

    if (!audioData && !existingTranscript) return NextResponse.json({ error: 'No audio data' }, { status: 400 })
    if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: 'GROQ_API_KEY not configured' }, { status: 503 })

    // Transcribe new audio chunk (Groq → Gemini fallback)
    let newChunkText = ''
    if (audioData) {
      const mime = ((mimeType as string) || 'audio/webm').split(';')[0]
      let groqOk = false
      try {
        newChunkText = await transcribeWithGroq(audioData as string, mime)
        groqOk = true
        prisma.apiUsage.upsert({ where: { id: 'api_usage_primary' }, update: { groqRequests: { increment: 1 } }, create: { groqRequests: 1, claudeInputTokens: 0, claudeOutputTokens: 0, claudeRequests: 0 } }).catch(() => {})
      } catch { /* fall through to Gemini */ }

      if (!groqOk) {
        if (!process.env.GEMINI_API_KEY) {
          return NextResponse.json({ error: 'Transcription failed — Groq unavailable and no GEMINI_API_KEY set' }, { status: 500 })
        }
        try {
          newChunkText = await transcribeWithGemini(audioData as string, mime)
          prisma.apiUsage.upsert({ where: { id: 'api_usage_primary' }, update: { geminiRequests: { increment: 1 } }, create: { geminiRequests: 1, claudeInputTokens: 0, claudeOutputTokens: 0, claudeRequests: 0, groqRequests: 0 } }).catch(() => {})
        } catch {
          return NextResponse.json({ error: 'Transcription failed — both Groq and Gemini unavailable' }, { status: 500 })
        }
      }
    }

    const prior = ((existingTranscript as string) || '').trim()
    const transcript = prior ? (newChunkText ? `${prior} ${newChunkText}` : prior) : newChunkText

    if (!transcript || transcript.length < 20) {
      return NextResponse.json({ error: 'No usable speech detected in recording' }, { status: 400 })
    }

    // Analyze with Kimi
    const kimi = getKimi()
    const response = await kimi.chat.completions.create({
      model: KIMI_MODEL,
      max_tokens: 4096,
      messages: [
        { role: 'system', content: CLASS_NOTES_PROMPT },
        { role: 'user', content: `TRANSCRIPT:\n${transcript}` },
      ],
    })

    const rawText = response.choices[0]?.message?.content || ''

    type ClassNotes = {
      subject: string
      summary: string
      topics: string[]
      keyPoints: string[]
      tasks: Array<{ title: string; deadline: string | null; priority: string }>
      speakers: string[]
      notes: string
    }

    let notes: ClassNotes
    try {
      // Strip code fences, then find the outermost JSON object in the response
      const stripped = rawText.replace(/^```json?\n?/m, '').replace(/\n?```$/m, '').trim()
      const match = stripped.match(/\{[\s\S]*\}/)
      const jsonStr = match ? match[0] : stripped
      notes = JSON.parse(jsonStr) as ClassNotes
    } catch {
      return NextResponse.json({ error: 'Could not parse structured notes from Claude' }, { status: 500 })
    }

    // Auto-create tasks and save brain dump only for final (non-snapshot) calls
    const tasksCreated: string[] = []
    if (!snapshot) {
      for (const task of (notes.tasks || [])) {
        await prisma.task.create({
          data: {
            userId,
            title: task.title,
            category: 'learning',
            priority: (task.priority as string) || 'medium',
            completed: false,
            date: today,
            type: 'daily',
            recurring: false,
            tags: ['class'],
          },
        })
        tasksCreated.push(task.title)
      }

      const dumpContent = [
        `[${notes.subject}]`,
        notes.summary,
        '',
        'KEY POINTS:',
        ...notes.keyPoints.map(p => `• ${p}`),
        '',
        'FULL NOTES:',
        notes.notes,
        '',
        'TRANSCRIPT:',
        transcript,
      ].join('\n')

      await prisma.brainDump.create({
        data: {
          userId,
          content: dumpContent,
          summary: `${notes.subject}: ${notes.summary}`,
          tags: ['class'],
        },
      })
    }

    prisma.apiUsage.upsert({
      where: { id: 'api_usage_primary' },
      update: { claudeInputTokens: { increment: response.usage?.prompt_tokens ?? 0 }, claudeOutputTokens: { increment: response.usage?.completion_tokens ?? 0 }, claudeRequests: { increment: 1 } },
      create: { claudeInputTokens: response.usage?.prompt_tokens ?? 0, claudeOutputTokens: response.usage?.completion_tokens ?? 0, claudeRequests: 1, groqRequests: 0 },
    }).catch(() => {})

    return NextResponse.json({ ...notes, tasksCreated, transcript })
  } catch (e) {
    console.error('Class notes error:', e)
    return NextResponse.json({ error: 'Class notes unavailable' }, { status: 500 })
  }
}
