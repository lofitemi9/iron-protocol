import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'
import { SIGNED_STATUS } from '@/lib/sc/client-status'

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

function getWeekOf(date = new Date()): string {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  d.setDate(diff)
  return d.toISOString().split('T')[0]!
}

/** GET /api/sc/broadcast?weekOf=yyyy-MM-dd — fetch both day broadcasts for a week */
export async function GET(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const url = new URL(req.url)
    const weekOf = url.searchParams.get('weekOf') ?? getWeekOf()

    const broadcasts = await prisma.scBroadcast.findMany({
      where: { userId, weekOf },
      orderBy: { createdAt: 'desc' },
    })

    const monday = broadcasts.find(b => b.day === 'monday') ?? null
    const friday = broadcasts.find(b => b.day === 'friday') ?? null

    // history: last 8 broadcasts per day
    const history = await prisma.scBroadcast.findMany({
      where: { userId, sentAt: { not: null } },
      orderBy: { sentAt: 'desc' },
      take: 16,
    })

    return NextResponse.json({ monday, friday, history, weekOf })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** POST /api/sc/broadcast — save/update a broadcast draft */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { day, content, weekOf, markSent } = await req.json() as {
      day: 'monday' | 'friday'
      content?: string
      weekOf?: string
      markSent?: boolean
    }

    const wk = weekOf ?? getWeekOf()

    const existing = await prisma.scBroadcast.findFirst({ where: { userId, day, weekOf: wk } })

    let broadcast
    if (existing) {
      broadcast = await prisma.scBroadcast.update({
        where: { id: existing.id },
        data: {
          ...(content !== undefined && { content }),
          ...(markSent && { sentAt: new Date() }),
        },
      })
    } else {
      broadcast = await prisma.scBroadcast.create({
        data: {
          userId,
          day,
          content: content ?? '',
          weekOf: wk,
          ...(markSent && { sentAt: new Date() }),
        },
      })
    }

    return NextResponse.json({ broadcast })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** POST /api/sc/broadcast/generate — AI-generate broadcast content */
export async function PUT(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return NextResponse.json({ error: 'Rate limit exceeded — try again in a few minutes' }, { status: 429 })
    }
    const { day, weekOf, direction, draft, feedback } = await req.json() as {
      day: 'monday' | 'friday'; weekOf?: string
      direction?: string   // steer a fresh generation
      draft?: string       // existing draft to refine
      feedback?: string    // how to revise the draft
    }

    // Get signed client count for context
    const clientCount = await prisma.crmContact.count({
      where: { userId, businessId: 'shoks_capital_biz', status: SIGNED_STATUS },
    })

    const wk = weekOf ?? getWeekOf()
    const weekDate = new Date(wk)
    const weekLabel = weekDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    const dayLabel = day === 'monday' ? 'Monday' : 'Friday'

    const safeDirection = String(direction ?? '').slice(0, 500).trim()
    const safeDraft = String(draft ?? '').slice(0, 2000).trim()
    const safeFeedback = String(feedback ?? '').slice(0, 500).trim()
    const isRefine = !!(safeDraft && safeFeedback)

    const baseContext = `You are writing a broadcast message for the advisor at Shoks Capital — a personal financial advisory and pitch strategy firm.

Context:
- Week of: ${weekLabel}
- Broadcast day: ${dayLabel}
- Active clients: ${clientCount}
- The advisor posts YouTube (Tue/Thu/Sat) and LinkedIn (Mon/Wed/Fri)`

    const styleRules = `Keep it under 120 words. Warm, professional, personal. No generic filler. Write in first person as the advisor. US/California financial context only.

Plain text only — no markdown formatting (no **, no #). This message is pasted directly into WhatsApp/email.`

    const prompt = isRefine
      ? `${baseContext}

Here is the current draft of the ${dayLabel} broadcast:
"""
${safeDraft}
"""

Revise it according to this instruction from the advisor: "${safeFeedback}"

Keep what works; change only what the instruction asks. Return the full revised message.

${styleRules}`
      : `${baseContext}

Write a professional broadcast message to send to all clients on ${dayLabel}.
${day === 'monday' ? 'Monday broadcasts: set the tone for the week, share a financial insight or market thought, mention upcoming content.' : 'Friday broadcasts: recap the week, share a key takeaway, look ahead to next week.'}${safeDirection ? `\n\nThe advisor wants this broadcast to focus on: ${safeDirection}` : ''}

${styleRules}`

    const message = await getClient().messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      messages: [{ role: 'user', content: prompt }],
    })

    const text = message.content[0]?.type === 'text' ? message.content[0].text : ''
    return NextResponse.json({ content: text })
  } catch {
    return NextResponse.json({ error: 'Failed to generate' }, { status: 500 })
  }
}
