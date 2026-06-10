import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'

const SC_BIZ_ID = 'shoks_capital_biz'
const MAX_BODY_BYTES = 200_000

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

export type StrategyOverview = { picture: string; focus: string; action: string }

/** Strip basic markdown so a fallback blob never shows raw #/** symbols. */
function stripMd(s: string): string {
  return s.replace(/[#*`_>]+/g, '').replace(/\s{2,}/g, ' ').trim()
}

/** Parse the model's JSON into structured fields; degrade gracefully to a
 *  markdown-stripped blob in "picture" if the shape isn't valid JSON. */
function parseStrategy(text: string): StrategyOverview {
  const m = text.match(/\{[\s\S]*\}/)
  if (m) {
    try {
      const p = JSON.parse(m[0]) as Partial<StrategyOverview>
      const picture = stripMd(String(p.picture ?? ''))
      const focus = stripMd(String(p.focus ?? ''))
      const action = stripMd(String(p.action ?? ''))
      if (picture || focus || action) return { picture, focus, action }
    } catch { /* fall through */ }
  }
  return { picture: stripMd(text), focus: '', action: '' }
}

/** GET /api/sc/intake — list all intakes */
export async function GET() {
  try {
    const userId = await getCurrentUserId()
    const intakes = await prisma.scIntake.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json({ intakes })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** POST /api/sc/intake — create intake + optionally create/update CrmContact */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return NextResponse.json({ error: 'Rate limit exceeded — try again in a few minutes' }, { status: 429 })
    }
    const rawBody = await req.text()
    if (rawBody.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload too large' }, { status: 413 })
    }
    const body = JSON.parse(rawBody || '{}') as {
      sections: Record<string, unknown>
      advisorNotes?: string
      contactId?: string
      // client info pulled out for CrmContact creation
      clientName?: string
      clientEmail?: string
      clientPhone?: string
    }

    let contactId = body.contactId ?? null

    // Create CrmContact if no existing contact and name provided
    if (!contactId && body.clientName) {
      const contact = await prisma.crmContact.create({
        data: {
          userId,
          businessId: SC_BIZ_ID,
          name: body.clientName,
          email: body.clientEmail ?? null,
          phone: body.clientPhone ?? null,
          status: 'outreach',
          role: 'Advisory',
          tags: ['intake'],
        },
      })
      contactId = contact.id
    }

    const intake = await prisma.scIntake.create({
      data: {
        userId,
        contactId,
        sections: body.sections as object,
        advisorNotes: body.advisorNotes ?? null,
      },
    })

    // Generate strategy overview via Claude
    const sections = body.sections as Record<string, unknown>
    const income = (sections.income as Record<string, unknown>) ?? {}
    const expenses = (sections.expenses as Record<string, unknown>) ?? {}
    const goals = (sections.goals as string) ?? ''
    const risk = (sections.riskTolerance as string) ?? ''

    // Determine client location context
    const clientSection = (sections.client as Record<string, unknown>) ?? {}
    const clientLocation = (clientSection.location as string) ?? 'US'
    let locationContext: string
    if (clientLocation === 'Canada') {
      locationContext =
        'Use CANADIAN context exclusively: RRSP, TFSA, FHSA, RESP, CPP, CRA. Never mention 401(k), IRA, or IRS.'
    } else if (clientLocation === 'UK') {
      locationContext =
        'Use UK context exclusively: workplace pension, ISA, SIPP, HMRC, State Pension. Never mention 401(k), IRA, or IRS.'
    } else {
      locationContext =
        'Use US context: 401(k), Roth/Traditional IRA, IRS, Social Security, California tax where relevant.'
    }

    const prompt = `You are a financial advisor at Shoks Capital reviewing a new client intake form.

${locationContext}

Client: ${body.clientName ?? 'Unknown'}
Monthly income: $${income.monthly ?? 0}
Monthly expenses: $${expenses.total ?? 0}
Goals: ${goals}
Risk tolerance: ${risk}

Write a brief strategy overview. Return STRICT JSON only — no markdown, no code fences, no symbols like # or **. Shape:
{"picture":"...","focus":"...","action":"..."}
- "picture": one sentence on their financial picture (income vs expenses / what stands out).
- "focus": one sentence on the primary focus area based on their goals.
- "action": one sentence with a single immediate next step.
Be direct and professional. Plain prose only.`

    const message = await getClient().messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 400,
      messages: [{ role: 'user', content: prompt }],
    })
    const rawText = message.content[0]?.type === 'text' ? message.content[0].text : ''
    const strategyOverview = parseStrategy(rawText)

    return NextResponse.json({ intake, contactId, strategyOverview })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** PATCH /api/sc/intake/[id] — update advisor notes */
export async function PATCH(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { id, advisorNotes } = await req.json() as { id: string; advisorNotes: string }
    const existing = await prisma.scIntake.findFirst({ where: { id, userId } })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    const intake = await prisma.scIntake.update({ where: { id }, data: { advisorNotes } })
    return NextResponse.json({ intake })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
