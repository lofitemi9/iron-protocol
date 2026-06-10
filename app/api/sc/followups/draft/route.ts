import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

/** POST /api/sc/followups/draft — AI-draft an outreach message for a client */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return NextResponse.json({ error: 'Rate limit exceeded — try again in a few minutes' }, { status: 429 })
    }

    const raw = await req.json() as {
      name: string
      type: string
      daysSince: number
      lastSummary: string | null
      lastDate: string | null
    }
    const name        = String(raw.name ?? '').slice(0, 100).trim()
    const type        = String(raw.type ?? '').slice(0, 50).trim()
    const daysSince   = Number(raw.daysSince) || 0
    const lastSummary = raw.lastSummary ? String(raw.lastSummary).slice(0, 500) : null
    const lastDate    = raw.lastDate ? String(raw.lastDate).slice(0, 30) : null

    const lastContactLine = lastSummary
      ? `Last interaction (${lastDate ?? 'unknown date'}): ${lastSummary}`
      : 'No previous interaction recorded.'

    const prompt = `You are drafting a professional follow-up message on behalf of the advisor at Shoks Capital — a personal financial advisory and pitch strategy firm.

Client: ${name}
Client type: ${type} client
Days since last contact: ${daysSince}
${lastContactLine}

Draft a warm, professional follow-up message (2–3 short paragraphs).
- First paragraph: check in naturally without being pushy
- Second paragraph: reference what you can offer (financial strategy review / pitch preparation, depending on type)
- Third paragraph: clear call to action (book a call, reply, etc.)

Keep it under 150 words. No subject line needed. Write in first person as the advisor.

Plain text only — no markdown formatting (no **, no #). This message is pasted directly into WhatsApp/email.`

    const message = await getClient().messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      messages: [{ role: 'user', content: prompt }],
    })

    const text = message.content[0]?.type === 'text' ? message.content[0].text : ''
    return NextResponse.json({ draft: text })
  } catch {
    return NextResponse.json({ error: 'Failed to generate draft' }, { status: 500 })
  }
}
