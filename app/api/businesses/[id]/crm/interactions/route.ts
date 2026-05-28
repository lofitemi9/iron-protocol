import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { format } from 'date-fns'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

function internalHeaders(): Record<string, string> {
  return { Cookie: `iron_auth=${process.env.SITE_PASSWORD || ''}` }
}

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

async function extractKeyPoints(content: string, type: string): Promise<{ keyPoints: string[]; sentiment: string }> {
  try {
    const res = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 256,
      messages: [{
        role: 'user',
        content: `Extract 2-4 key points from this ${type === 'email_sent' || type === 'email_received' ? 'email' : 'interaction'} and detect sentiment. Return ONLY JSON:
{"keyPoints": ["point 1", "point 2"], "sentiment": "positive|neutral|negative"}

Content: ${content.slice(0, 800)}`,
      }],
    })
    const text = res.content[0].type === 'text' ? res.content[0].text : ''
    const match = text.match(/\{[\s\S]*\}/)
    if (match) {
      const parsed = JSON.parse(match[0]) as { keyPoints?: string[]; sentiment?: string }
      return {
        keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 4) : [],
        sentiment: ['positive', 'neutral', 'negative'].includes(parsed.sentiment || '') ? parsed.sentiment! : 'neutral',
      }
    }
  } catch { /* best effort */ }
  return { keyPoints: [], sentiment: 'neutral' }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const url = new URL(req.url)
  const contactId = url.searchParams.get('contactId')
  const interactions = await prisma.crmInteraction.findMany({
    where: { businessId: id, ...(contactId ? { contactId } : {}), userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  return NextResponse.json(interactions)
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const today = format(new Date(), 'yyyy-MM-dd')
  const type = (body.type as string) || 'note'
  const content = (body.content as string) || ''

  let keyPoints: string[] = (body.keyPoints as string[]) || []
  let sentiment: string = (body.sentiment as string) || 'neutral'

  // Auto-extract for email types if keyPoints weren't provided
  if (keyPoints.length === 0 && content && (type === 'email_sent' || type === 'email_received')) {
    const extracted = await extractKeyPoints(content, type)
    keyPoints = extracted.keyPoints
    sentiment = extracted.sentiment
  }

  const interaction = await prisma.crmInteraction.create({
    data: {
      userId,
      businessId: id,
      contactId: (body.contactId as string) || null,
      type,
      subject: (body.subject as string) || null,
      content,
      keyPoints,
      sentiment,
      date: (body.date as string) || today,
    },
  })

  // Touch contact updatedAt so it surfaces at top of list. Scope by userId +
  // businessId so a caller can't bump another tenant's contact by id.
  if (body.contactId) {
    await prisma.crmContact.updateMany({
      where: { id: body.contactId as string, userId, businessId: id },
      data: { updatedAt: new Date() },
    }).catch(() => {})
  }

  // Auto-create Google Calendar event for meetings when requested
  if (type === 'meeting' && body.createCalendarEvent) {
    try {
      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
      await fetch(`${baseUrl}/api/google/calendar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body: JSON.stringify({
          title: (body.subject as string) || `Meeting: ${content.slice(0, 60)}`,
          description: content,
          date: (body.date as string) || today,
          start_time: (body.startTime as string) || null,
          end_time: (body.endTime as string) || null,
        }),
      })
    } catch { /* calendar creation is best-effort */ }
  }

  return NextResponse.json(interaction)
}
