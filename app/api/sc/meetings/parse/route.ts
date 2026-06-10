import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'

const MAX_TEXT = 50_000
const PARSE_MODEL = 'claude-haiku-4-5-20251001'

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

type NextStep = { person: string; items: string[] }
type SuggestedFollowUp = { title: string; daysFromNow: number }
type Parsed = {
  clientName: string | null
  date: string | null
  quickRecap: string
  summary: string
  keyPoints: string[]
  nextSteps: NextStep[]
  suggestedFollowUp: SuggestedFollowUp | null
}

/** Case-insensitive fuzzy match: token-containment in both directions. */
function fuzzyMatch(
  clientName: string | null,
  contacts: { id: string; name: string }[],
): { id: string; name: string } | null {
  if (!clientName) return null
  const target = clientName.trim().toLowerCase()
  if (!target) return null
  const targetTokens = target.split(/\s+/).filter(Boolean)

  for (const c of contacts) {
    const name = c.name.trim().toLowerCase()
    if (!name) continue
    // exact / substring either direction
    if (name === target || name.includes(target) || target.includes(name)) return c
    // any shared first/last token (e.g. "Ada" ↔ "Ada Okonkwo")
    const nameTokens = name.split(/\s+/).filter(Boolean)
    const shared = targetTokens.some(t =>
      nameTokens.some(n => n === t || n.startsWith(t) || t.startsWith(n)),
    )
    if (shared) return c
  }
  return null
}

/**
 * POST /api/sc/meetings/parse
 * Body: { text: string } — a pasted Zoom AI meeting-recap email.
 * Returns: { parsed, matchedContactId, matchedContactName, contacts }
 */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return NextResponse.json(
        { error: 'Rate limit exceeded — try again in a few minutes' },
        { status: 429 },
      )
    }

    let body: { text?: unknown }
    try {
      body = (await req.json()) as { text?: unknown }
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (!text) {
      return NextResponse.json({ error: 'text is required' }, { status: 400 })
    }
    if (text.length > MAX_TEXT) {
      return NextResponse.json(
        { error: `text exceeds ${MAX_TEXT} character limit` },
        { status: 413 },
      )
    }

    // Advisor name so the model knows who NOT to pick as the client.
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    })
    const advisorName = user?.name?.trim() || 'the advisor'

    const contacts = await prisma.crmContact.findMany({
      where: { userId },
      select: { id: true, name: true },
    })

    const prompt = `You are an information-extraction engine for a financial advisory CRM. You will be given the raw text of a Zoom AI "meeting recap" email that an advisor pasted in. These emails follow a loose structure: an intro line, a "Quick recap" paragraph, a "Next steps" section listing per-person action items, and a "Summary" section with several titled sub-sections.

The advisor (the CRM user) is named: "${advisorName}". This is the person reading the email — NEVER pick the advisor as the client. The client is the OTHER external participant in the meeting (the advisor's prospect or customer).

Extract the meeting into STRICT JSON with EXACTLY this shape and nothing else:
{
  "clientName": "best-guess name of the external participant who is NOT ${advisorName}, or null if you truly cannot tell",
  "date": "the date the meeting took place in yyyy-MM-dd format, or null if no explicit meeting date is present in the text",
  "quickRecap": "a 1-2 sentence recap of the meeting",
  "summary": "a condensed prose summary of the meeting, at most 1500 characters",
  "keyPoints": ["between 3 and 8 short key discussion points"],
  "nextSteps": [{ "person": "participant name", "items": ["action item", "..."] }],
  "suggestedFollowUp": { "title": "short reminder title", "daysFromNow": 3 } | null
}

Rules:
- Return ONLY the JSON object. No markdown fences, no commentary, no leading or trailing text.
- "date" is ONLY for a date the meeting ALREADY happened on. Do NOT put future follow-up dates here. If a follow-up is mentioned (e.g. "scheduled a follow-up meeting for Friday at 2 PM"), capture that in "suggestedFollowUp" (estimate daysFromNow as a small integer, default 3 if vague) — never in "date".
- If the text is clearly NOT a meeting summary/recap (e.g. random notes, marketing, an unrelated email), return exactly: {"error": "not_a_meeting"}
- Keep clientName to the participant's natural name as written. If both participants could plausibly be the client, pick the one that is not ${advisorName}.

Meeting email text:
"""
${text}
"""`

    const message = await getClient().messages.create({
      model: PARSE_MODEL,
      max_tokens: 1500,
      messages: [{ role: 'user', content: prompt }],
    })

    const raw = message.content[0]?.type === 'text' ? message.content[0].text : ''
    const jsonMatch = raw.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      return NextResponse.json({ error: 'parse_failed' }, { status: 422 })
    }

    let obj: Record<string, unknown>
    try {
      obj = JSON.parse(jsonMatch[0]) as Record<string, unknown>
    } catch {
      return NextResponse.json({ error: 'parse_failed' }, { status: 422 })
    }

    if (obj.error === 'not_a_meeting') {
      return NextResponse.json({ error: 'not_a_meeting' }, { status: 422 })
    }

    // Normalize / harden the model output into a strict Parsed shape.
    const asString = (v: unknown): string => (typeof v === 'string' ? v : '')
    const asStringArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

    const nextSteps: NextStep[] = Array.isArray(obj.nextSteps)
      ? (obj.nextSteps as unknown[])
          .map(s => {
            const o = (s ?? {}) as Record<string, unknown>
            return { person: asString(o.person), items: asStringArr(o.items) }
          })
          .filter(s => s.person || s.items.length > 0)
      : []

    let suggestedFollowUp: SuggestedFollowUp | null = null
    if (obj.suggestedFollowUp && typeof obj.suggestedFollowUp === 'object') {
      const f = obj.suggestedFollowUp as Record<string, unknown>
      const title = asString(f.title)
      const days = typeof f.daysFromNow === 'number' ? f.daysFromNow : 3
      if (title) suggestedFollowUp = { title, daysFromNow: days }
    }

    const summaryRaw = asString(obj.summary)
    const parsed: Parsed = {
      clientName: typeof obj.clientName === 'string' && obj.clientName.trim() ? obj.clientName.trim() : null,
      date: typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date) ? obj.date : null,
      quickRecap: asString(obj.quickRecap),
      summary: summaryRaw.length > 1500 ? summaryRaw.slice(0, 1500) : summaryRaw,
      keyPoints: asStringArr(obj.keyPoints),
      nextSteps,
      suggestedFollowUp,
    }

    // Deterministic advisor guard: the prompt forbids picking the advisor as
    // the client, but near-identical advisor/client names have
    // fooled the model. If the picked client matches the advisor, swap to the
    // other meeting participant instead.
    const sameName = (a: string | null, b: string): boolean => {
      if (!a) return false
      const at = a.trim().toLowerCase().split(/\s+/).filter(Boolean)
      const bt = b.trim().toLowerCase().split(/\s+/).filter(Boolean)
      if (!at.length || !bt.length) return false
      return at.some(x => bt.some(y => x === y || x.startsWith(y) || y.startsWith(x)))
    }
    if (sameName(parsed.clientName, advisorName)) {
      const other = nextSteps
        .map(s => s.person)
        .find(p => p && !sameName(p, advisorName) && !sameName(p, parsed.clientName ?? ''))
      parsed.clientName = other ?? null
    }

    const match = fuzzyMatch(parsed.clientName, contacts)

    return NextResponse.json({
      parsed,
      matchedContactId: match?.id ?? null,
      matchedContactName: match?.name ?? null,
      contacts,
    })
  } catch (err) {
    if (err instanceof Error && (err.message === 'Unauthenticated' || err.message === 'Invalid session')) {
      return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
    }
    console.error('[sc/meetings/parse] POST error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
