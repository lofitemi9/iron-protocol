import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'
import { getModuleConfig } from '@/lib/module-config'

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

type ContentType = 'instagram-reel' | 'tiktok' | 'linkedin' | 'rest'

// Default cadence (used until the user customizes their schedule):
// Mon=instagram-reel, Tue=tiktok, Wed=linkedin, Thu=instagram-reel, Fri=linkedin, Sat=tiktok, Sun=rest
const DEFAULT_SCHEDULE: Record<number, ContentType> = {
  0: 'rest',            // Sun
  1: 'instagram-reel', // Mon
  2: 'tiktok',         // Tue
  3: 'linkedin',       // Wed
  4: 'instagram-reel', // Thu
  5: 'linkedin',       // Fri
  6: 'tiktok',         // Sat
}

const VALID_TYPES: ContentType[] = ['instagram-reel', 'tiktok', 'linkedin', 'rest']

/** Per-user weekly schedule from UserModule.config('sc-content'), falling back to the default. */
async function getSchedule(userId: string): Promise<Record<number, ContentType>> {
  const cfg = await getModuleConfig(userId, 'sc-content')
  const saved = cfg.schedule as Record<string, string> | undefined
  if (!saved) return DEFAULT_SCHEDULE
  const merged: Record<number, ContentType> = { ...DEFAULT_SCHEDULE }
  for (let d = 0; d < 7; d++) {
    const v = saved[String(d)]
    if (v && (VALID_TYPES as string[]).includes(v)) merged[d] = v as ContentType
  }
  return merged
}

function get7Days(anchor: string): string[] {
  const dates: string[] = []
  const start = new Date(anchor + 'T12:00:00')
  const day = start.getDay()
  const monday = new Date(start)
  monday.setDate(start.getDate() - day + (day === 0 ? -6 : 1))
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    dates.push(d.toISOString().split('T')[0]!)
  }
  return dates
}

/** GET /api/sc/content?weekOf=yyyy-MM-dd — 7-day content grid */
export async function GET(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const url = new URL(req.url)
    const today = new Date().toISOString().split('T')[0]!
    const anchor = url.searchParams.get('weekOf') ?? today
    const dates = get7Days(anchor)

    const schedule = await getSchedule(userId)
    const rows = await prisma.scContent.findMany({
      where: { userId, date: { in: dates } },
    })

    const rowByDate = Object.fromEntries(rows.map(r => [r.date, r]))

    const grid = dates.map(date => {
      const d = new Date(date + 'T12:00:00')
      const saved = rowByDate[date]
      // A saved row's own type wins (per-day override); otherwise the weekly schedule.
      const type = (saved?.type as ContentType) ?? schedule[d.getDay()]!
      return {
        date,
        dayLabel: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
        type,
        status: saved?.status ?? (type === 'rest' ? 'rest' : 'planned'),
        topic: saved?.topic ?? null,
        rules: saved?.rules ?? null,
        scriptDraft: saved?.scriptDraft ?? null,
        linkedinDraft: saved?.linkedinDraft ?? null,
        id: saved?.id ?? null,
      }
    })

    return NextResponse.json({ grid, weekOf: dates[0] })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** POST /api/sc/content — upsert a content day */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { date, status, topic, rules: bodyRules, scriptDraft, linkedinDraft, type: bodyType } = await req.json() as {
      date: string
      status?: string
      topic?: string
      rules?: string
      scriptDraft?: string
      linkedinDraft?: string
      type?: string
    }

    // Cap rules at 2000 chars
    const rules = bodyRules !== undefined ? String(bodyRules).slice(0, 2000) : undefined

    const d = new Date(date + 'T12:00:00')
    const schedule = await getSchedule(userId)
    // Use the explicit type if the client set one (per-day override), else the weekly schedule.
    const type = (bodyType && (VALID_TYPES as string[]).includes(bodyType)) ? bodyType as ContentType : schedule[d.getDay()]!

    const row = await prisma.scContent.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, type, status: status ?? 'planned', topic, rules, scriptDraft, linkedinDraft },
      update: {
        type,
        ...(status !== undefined && { status }),
        ...(topic !== undefined && { topic }),
        ...(rules !== undefined && { rules }),
        ...(scriptDraft !== undefined && { scriptDraft }),
        ...(linkedinDraft !== undefined && { linkedinDraft }),
      },
    })

    return NextResponse.json({ row })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

const LINKEDIN_DAY_CONTEXT: Record<number, { tone: string; format: string }> = {
  1: { tone: 'Motivational / new week energy', format: 'Open with a mindset shift or financial truth → one actionable step for the week → forward-looking question' },
  3: { tone: 'Educational deep-dive', format: 'Start with a bold or surprising fact → explain the concept simply → one specific thing they can do TODAY → close with a question' },
  5: { tone: 'Reflection / story / client win', format: 'Open with a short story or real observation → the insight or lesson → connect to their financial journey → invitation to share' },
}

const POST_TYPE_INSTRUCTIONS: Record<string, string> = {
  'financial-tip': 'Share one specific, actionable US personal finance tip. Reference real US vehicles (401(k), Roth IRA, Traditional IRA, HSA, 529 plan) where relevant.',
  'market-insight': 'Share your perspective on a market trend or economic development relevant to US investors. Be practical, not alarmist.',
  'story': 'Share a relatable, anonymised client situation OR a personal financial lesson. Make it human and specific.',
  'how-to': 'Explain step-by-step how to do one specific financial task a young US professional would benefit from.',
  'qa': 'Start with a question your clients actually ask you. Then answer it clearly in 3-4 short paragraphs. End with "DM me if you want to talk about your situation."',
}

function rulesBlock(rules: string | null | undefined): string {
  if (!rules || !rules.trim()) return ''
  return `\nSTRICT RULES for this piece (follow exactly):\n${rules.trim()}\n`
}

/** PUT /api/sc/content — AI script/post/caption generation */
export async function PUT(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return NextResponse.json({ error: 'Rate limit exceeded — try again in a few minutes' }, { status: 429 })
    }

    const raw = await req.json() as {
      date?: string
      mode?: string
      type?: 'instagram-reel' | 'tiktok' | 'linkedin'
      topic?: string
      dayOfWeek?: number
      postType?: string
      rules?: string
      draft?: string       // refine mode: existing script to revise
      feedback?: string    // refine mode: how to revise it
    }

    const mode = raw.mode ?? 'script'
    const topic = String(raw.topic ?? '').slice(0, 200).trim()
    const dayOfWeek = raw.dayOfWeek ?? 1
    const postType = String(raw.postType ?? 'financial-tip')
    const rules = raw.rules ? String(raw.rules).slice(0, 2000).trim() : null

    // --- Refine mode: iterate on an existing draft with a feedback instruction ---
    if (mode === 'refine') {
      const draft = String(raw.draft ?? '').slice(0, 4000).trim()
      const feedback = String(raw.feedback ?? '').slice(0, 500).trim()
      if (!draft || !feedback) {
        return NextResponse.json({ error: 'draft and feedback required for refine mode' }, { status: 400 })
      }
      const platform = raw.type === 'instagram-reel' ? 'Instagram Reel script'
        : raw.type === 'tiktok' ? 'TikTok script'
        : raw.type === 'linkedin' ? 'LinkedIn post' : 'short-form script'
      const refinePrompt = `You are helping the advisor at Shoks Capital (California-based US personal financial advisor, CFP/RIA) revise a ${platform}.
${topic ? `Topic: "${topic}"\n` : ''}${rulesBlock(rules)}
Here is the current draft:
"""
${draft}
"""

Revise it according to this instruction from the advisor: "${feedback}"

Keep the existing section structure and everything that already works; change only what the instruction asks for.
US financial context only (401(k), Roth IRA, HSA, IRS, Federal Reserve, California tax). Never mention TFSA, RRSP, or CRA.

Output PLAIN TEXT only — never use markdown symbols (no **, no #). Output only the revised script, no preamble.`

      const message = await getClient().messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 700,
        messages: [{ role: 'user', content: refinePrompt }],
      })
      const text = message.content[0]?.type === 'text' ? message.content[0].text : ''
      return NextResponse.json({ draft: text })
    }

    // --- Caption mode (instagram-reel / tiktok only) ---
    if (mode === 'caption') {
      const date = raw.date
      if (!date) return NextResponse.json({ error: 'date required for caption mode' }, { status: 400 })

      // Resolve type from saved row or schedule
      const schedule = await getSchedule(userId)
      const savedRow = await prisma.scContent.findUnique({ where: { userId_date: { userId, date } } })
      const resolvedType = (savedRow?.type as ContentType | undefined) ?? schedule[new Date(date + 'T12:00:00').getDay()]!

      if (resolvedType !== 'instagram-reel' && resolvedType !== 'tiktok') {
        return NextResponse.json({ error: 'Caption mode is only available for instagram-reel and tiktok days' }, { status: 400 })
      }

      const effectiveTopic = savedRow?.topic ?? topic
      const effectiveRules = savedRow?.rules ?? rules

      const platformLabel = resolvedType === 'instagram-reel' ? 'Instagram Reel' : 'TikTok'
      const platformTone = resolvedType === 'instagram-reel'
        ? 'polished but relatable — aspirational finance with a personal touch'
        : 'punchy, fast, trend-aware — finance made digestible for scroll-stoppers'

      const captionPrompt = `You are writing a ${platformLabel} caption for the advisor at Shoks Capital — a California-based US personal financial advisor (CFP/RIA) creating short-form financial education content.

Topic: "${effectiveTopic || 'US personal finance'}"
Platform tone: ${platformTone}
${rulesBlock(effectiveRules)}
Write EXACTLY this structure:
1. HOOK LINE — one punchy opening line (stops the scroll)
2. CAPTION — 2–3 sentences expanding on the topic (keep it tight, no fluff)
3. HASHTAGS — exactly 5–8 hashtags: mix of broad finance (#personalfinance, #investing) and niche (#RothIRA, #401k, #financialadvisor, #wealthbuilding, #financialeducation)

Rules:
- US financial context only (401(k), Roth IRA, IRA, HSA, IRS, Federal Reserve, California tax)
- Never mention TFSA, RRSP, CRA, or Canadian content
- Sound like a real human, not a content template
- No quotation marks around the hook line

Output PLAIN TEXT only — never use markdown symbols (no **, no #, no bullets with *). Use the uppercase labels exactly as shown, with one blank line between sections.

Output only the caption text (hook + caption + hashtags). No preamble.`

      const message = await getClient().messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 300,
        messages: [{ role: 'user', content: captionPrompt }],
      })

      const text = message.content[0]?.type === 'text' ? message.content[0].text : ''
      return NextResponse.json({ draft: text })
    }

    // --- Script / post generation mode ---
    const type = raw.type
    if (!type || !(['instagram-reel', 'tiktok', 'linkedin'] as string[]).includes(type)) {
      return NextResponse.json({ error: 'type must be one of: instagram-reel, tiktok, linkedin' }, { status: 400 })
    }

    let prompt: string

    if (type === 'instagram-reel') {
      prompt = `You are helping the advisor at Shoks Capital (California-based US personal financial advisor, CFP/RIA) write an Instagram Reel script.

Topic: "${topic}"
Audience: Young US professionals, first-time investors, entrepreneurs aged 22–40.
Voice: Warm, direct, educational — like a knowledgeable friend who happens to be a financial expert.
${rulesBlock(rules)}
Write a Reel SCRIPT with EXACTLY these sections:

HOOK (first 3 seconds): one punchy line or question that stops the scroll. No slow build-up.
BEAT 1: first talking point (10–15 sec): set up the problem or context
BEAT 2: second talking point (15–20 sec): the insight or key idea
BEAT 3: third talking point (10–15 sec): the practical takeaway or action step
ON-SCREEN TEXT: 3–5 short text overlays to reinforce key points visually (e.g. "Roth IRA limit 2025: $7,000")
CTA: a direct, single call to action (follow, comment, save, or DM)

Keep each section tight. Use US financial context (401(k), Roth IRA, HSA, IRS, etc.) where relevant. Total spoken time: 30–60 seconds.

Output PLAIN TEXT only — never use markdown symbols (no **, no #, no bullets with *). Use the uppercase labels exactly as shown, with one blank line between sections.`
    } else if (type === 'tiktok') {
      prompt = `You are helping the advisor at Shoks Capital (California-based US personal financial advisor, CFP/RIA) write a TikTok script.

Topic: "${topic}"
Audience: Young US professionals, first-time investors, side-hustlers aged 18–35.
Voice: Fast, punchy, trend-aware — finance made exciting. Energy of a creator, authority of an advisor.
${rulesBlock(rules)}
Write a TikTok SCRIPT with EXACTLY these sections:

HOOK (first 3 seconds): ultra-punchy opener. Make it a bold claim, surprising stat, or relatable pain point. This is your scroll-stopper.
BEAT 1: first point (8–12 sec): fast setup or context
BEAT 2: second point (10–15 sec): the core insight, delivered quickly
BEAT 3: third point (8–10 sec): the action or punchline
ON-SCREEN TEXT: 3–5 short text overlays for visual emphasis (bold, scannable)
CTA: one fast, conversational call to action (follow for more, comment "ROTH" to learn more, etc.)

Use TikTok-native phrasing where natural. US financial context only (401(k), Roth IRA, HSA, IRS). Total spoken time: 30–60 seconds.

Output PLAIN TEXT only — never use markdown symbols (no **, no #, no bullets with *). Use the uppercase labels exactly as shown, with one blank line between sections.`
    } else {
      // linkedin
      const dayCtx = LINKEDIN_DAY_CONTEXT[dayOfWeek] ?? LINKEDIN_DAY_CONTEXT[1]!
      const typeInstructions = POST_TYPE_INSTRUCTIONS[postType] ?? POST_TYPE_INSTRUCTIONS['financial-tip']!
      prompt = `You are writing a LinkedIn post for the advisor at Shoks Capital — a US personal financial advisor (CFP/RIA, California-based) and pitch strategist for young professionals.

Topic: "${topic}"
Post type: ${postType.replace('-', ' ')}
Day tone: ${dayCtx.tone}
Format guidance: ${dayCtx.format}
Content instructions: ${typeInstructions}
${rulesBlock(rules)}
Rules:
- 150–220 words maximum
- NO "I" as the first word — start with the hook directly
- Use short paragraphs (1–2 sentences each) — LinkedIn rewards white space
- NO hashtags
- End with a specific question that invites comments
- Sound like a real person sharing genuine insight, not a content template
- Mention US context (401(k), Roth IRA, HSA, USD) where naturally relevant
- Never mention TFSA, RRSP, CRA, or Canadian financial instruments

Output PLAIN TEXT only — never use markdown symbols (no **, no #, no bullets with *). Use the uppercase labels exactly as shown, with one blank line between sections.

Output only the post text. No preamble, no "Here's your post:" — just the post.`
    }

    const message = await getClient().messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 600,
      messages: [{ role: 'user', content: prompt }],
    })

    const text = message.content[0]?.type === 'text' ? message.content[0].text : ''
    return NextResponse.json({ draft: text })
  } catch {
    return NextResponse.json({ error: 'Failed to generate' }, { status: 500 })
  }
}
