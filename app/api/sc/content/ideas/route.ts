import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

const MODEL = 'claude-haiku-4-5-20251001'

type Platform = 'instagram-reel' | 'tiktok' | 'linkedin'
const PLATFORMS: Platform[] = ['instagram-reel', 'tiktok', 'linkedin']

type Idea = { topic: string; hook: string; platform: Platform }

/** Strip ```json fences and pull the first JSON array out of the model text. */
function parseIdeas(text: string): Idea[] | null {
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim()
  const m = cleaned.match(/\[[\s\S]*\]/)
  if (!m) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(m[0])
  } catch {
    return null
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null

  const ideas: Idea[] = []
  for (const raw of parsed) {
    const r = raw as Record<string, unknown>
    const topic = typeof r.topic === 'string' ? r.topic.trim().slice(0, 80) : ''
    const hook = typeof r.hook === 'string' ? r.hook.trim().slice(0, 120) : ''
    const platform = r.platform
    if (!topic || !hook) return null
    if (typeof platform !== 'string' || !(PLATFORMS as string[]).includes(platform)) return null
    ideas.push({ topic, hook, platform: platform as Platform })
  }
  return ideas.length ? ideas : null
}

/** POST /api/sc/content/ideas — AI-generated content topic ideas */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return NextResponse.json({ error: 'Rate limit exceeded — try again in a few minutes' }, { status: 429 })
    }

    // Optional { weekOf?: string }; falls back to the server's current month.
    const body = (await req.json().catch(() => ({}))) as { weekOf?: string }
    const anchor = body.weekOf ? new Date(body.weekOf + 'T12:00:00') : new Date()
    const dateRef = Number.isNaN(anchor.getTime()) ? new Date() : anchor
    const dateLabel = dateRef.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

    const prompt = `You are a content strategist for an independent US financial advisor (a CFP/RIA based in California) who is building an audience on Instagram Reels, TikTok, and LinkedIn.

Today is ${dateLabel}. Consider US seasonal financial moments relevant to right now — tax deadlines (IRS filing, estimated taxes), open enrollment, year-end planning, retirement contribution deadlines (401(k), IRA, Roth, HSA), and general market events — and turn them into timely content.

Generate EXACTLY 6 content topic ideas. Spread them across platforms with AT LEAST one idea for each of: instagram-reel, tiktok, linkedin.

Return STRICT JSON ONLY — a JSON array of exactly 6 objects, no prose, no commentary, no markdown code fences. Each object has this shape:
{ "topic": string (<= 80 chars, the content topic/title), "hook": string (<= 120 chars, a scroll-stopping opening line), "platform": "instagram-reel" | "tiktok" | "linkedin" }

US financial context ONLY (401(k), Roth IRA, IRA, HSA, IRS, Federal Reserve, California tax). Never reference TFSA, RRSP, CRA, or any Canadian concepts.`

    const message = await getClient().messages.create({
      model: MODEL,
      max_tokens: 700,
      messages: [{ role: 'user', content: prompt }],
    })

    const text = message.content[0]?.type === 'text' ? message.content[0].text : ''
    const ideas = parseIdeas(text)
    if (!ideas) {
      return NextResponse.json({ error: 'Could not generate ideas' }, { status: 502 })
    }

    return NextResponse.json({ ideas })
  } catch {
    return NextResponse.json({ error: 'Could not generate ideas' }, { status: 502 })
  }
}
