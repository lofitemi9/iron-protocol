import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

type BriefingItem = {
  headline: string
  plainSummary: string
  whyItMatters: string
}

const SC_CONTEXT = `You are a research assistant for a licensed CFP/RIA financial advisor based in California, United States. The advisor serves US clients (many high-net-worth). California context: 13.3% top marginal state income tax, no special capital-gains break, high cost of living. Relevant US topics ONLY: Federal Reserve / interest rates, S&P 500 & NASDAQ, inflation (CPI/PCE), 10-year Treasury & bond yields, 401(k), IRA, Roth, IRS rules, Social Security, Medicare, ETFs, US/California real estate. NEVER reference Canadian concepts (TFSA, RRSP, CRA, Bank of Canada) — those are wrong for this audience.`

const OUTPUT_SPEC = `Return STRICT JSON only — no markdown, no code fences, no commentary before or after. Shape:
{"items":[{"headline":"...","plainSummary":"...","whyItMatters":"..."},{...},{...}]}
Exactly 3 items. For each item:
- "headline": a cleaned-up, readable headline, max 90 characters, no markdown.
- "plainSummary": ONE sentence in plain human words, no jargon — as if explaining to a friend.
- "whyItMatters": 1-2 sentences on concrete relevance to a California financial-advisory practice and its clients — what clients will ask about, or what advice angle it opens.`

const MAX_HEADLINE = 90
const MAX_SUMMARY = 280
const MAX_WHY = 400

function clampStr(v: unknown, max: number): string {
  const s = typeof v === 'string' ? v.trim() : ''
  return s.length > max ? s.slice(0, max).trim() : s
}

/** Parse model text → validated 3-item array, or null if shape is invalid. */
function parseItems(text: string): BriefingItem[] | null {
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(m[0])
  } catch {
    return null
  }
  const rawItems = (parsed as { items?: unknown })?.items
  if (!Array.isArray(rawItems) || rawItems.length < 3) return null

  const items: BriefingItem[] = []
  for (const raw of rawItems.slice(0, 3)) {
    const r = raw as Record<string, unknown>
    const headline = clampStr(r.headline, MAX_HEADLINE)
    const plainSummary = clampStr(r.plainSummary, MAX_SUMMARY)
    const whyItMatters = clampStr(r.whyItMatters, MAX_WHY)
    if (!headline || !plainSummary || !whyItMatters) return null
    items.push({ headline, plainSummary, whyItMatters })
  }
  return items.length === 3 ? items : null
}

/** Plain-text (no markdown) rendering of the 3 items for backward compat. */
function renderNews(items: BriefingItem[]): string {
  return items
    .map((it, i) => `${i + 1}. ${it.headline}\n${it.plainSummary}\nWhy it matters: ${it.whyItMatters}`)
    .join('\n\n')
}

/** POST /api/sc/market — AI news briefing → top 3 structured stories */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return NextResponse.json({ error: 'Rate limit exceeded — try again in a few minutes' }, { status: 429 })
    }

    const body = (await req.json().catch(() => ({}))) as { headlines?: string[]; mode?: string; focus?: string; steer?: string }
    const headlines: string[] = Array.isArray(body.headlines) ? body.headlines.filter((h) => typeof h === 'string') : []
    // Advisor's editorial direction: a persisted "focus" + an optional one-off "steer".
    const focus = String(body.focus ?? '').slice(0, 300).trim()
    const steer = String(body.steer ?? '').slice(0, 300).trim()
    const directionBlock = (focus || steer)
      ? `\n\nEDITORIAL DIRECTION from the advisor (prioritize stories and angles matching this; if nothing fits, pick the closest):\n${[focus, steer].filter(Boolean).join('\n')}`
      : ''

    const fromRss = headlines.length >= 2

    const task = fromRss
      ? `Here are today's raw financial news headlines:
${headlines.map((h, i) => `${i + 1}. ${h}`).join('\n')}

Pick the 3 MOST relevant stories for a US personal-finance advisor. Dedupe near-duplicate headlines. Skip celebrity, sports, and clickbait. Prefer stories about the Federal Reserve, markets, inflation, interest rates, retirement planning, taxes, and real estate.${directionBlock}`
      : `No live headlines were supplied. Generate 3 evergreen but current-theme briefing items a US personal-finance advisor would care about right now (e.g. Fed rate direction, inflation trend, S&P 500 / Treasury yields, retirement or tax planning). Make them feel current, not live-breaking.${directionBlock}`

    const buildPrompt = (terse: boolean) =>
      `${SC_CONTEXT}\n\n${task}\n\n${OUTPUT_SPEC}${terse ? '\n\nREMINDER: Output ONLY the raw JSON object. No prose, no backticks. Exactly 3 items.' : ''}`

    const callModel = async (terse: boolean): Promise<string> => {
      const msg = await getClient().messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1000,
        messages: [{ role: 'user', content: buildPrompt(terse) }],
      })
      return msg.content[0]?.type === 'text' ? msg.content[0].text : ''
    }

    let items = parseItems(await callModel(false))
    if (!items) {
      // Retry ONCE with a terser reminder.
      items = parseItems(await callModel(true))
    }
    if (!items) {
      return NextResponse.json({ error: 'briefing_failed' }, { status: 502 })
    }

    return NextResponse.json({
      items,
      news: renderNews(items), // backward-compat plain-text rendering
      timestamp: new Date().toISOString(),
      fromRss,
    })
  } catch (err) {
    console.error('Market news error:', err)
    return NextResponse.json({ error: 'Failed to fetch news' }, { status: 500 })
  }
}

/** PUT /api/sc/market — YouTube learning recommendations by topic */
export async function PUT(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return NextResponse.json({ error: 'Rate limit exceeded — try again in a few minutes' }, { status: 429 })
    }
    const { topic } = (await req.json()) as { topic: string; mode?: string }
    const safeTopic = String(topic ?? '').slice(0, 200).trim()
    if (!safeTopic) return NextResponse.json({ error: 'Topic required' }, { status: 400 })

    const channelList = `- Ben Felix: evidence-based investing, factor investing, portfolio construction, risk management
- Michael Kitces: financial planning, CFP strategies, advisor practice management, retirement income
- Barry Ritholtz / Bloomberg: macroeconomics, market analysis, behavioral finance
- Morningstar: fund analysis, ETF comparisons, retirement research
- YMYW (Your Money, Your Wealth): Roth conversions, Social Security optimization, tax planning
- Root Financial Partners: retirement planning, safe withdrawal rates, sequence-of-returns risk
- Sensible Financial: tax-efficient investing, estate planning
- Kitces Financial Advisor Success Podcast: advisor business growth, client communication
- Rob Berger: index funds, retirement, Roth IRA, 401k
- Khan Academy Finance: foundational financial concepts for client education`

    const msg = await getClient().messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 800,
      messages: [
        {
          role: 'user',
          content: `Help a California-based CFP/RIA financial advisor find YouTube content on: "${safeTopic}"

Suggest 3 videos from these preferred channels (pick the most relevant):
${channelList}

For each suggestion, use this exact format:
CHANNEL: [Channel Name]
Title: [specific likely video title from this channel]
Search: https://www.youtube.com/results?search_query=[encoded+search+terms]
Why: [1 sentence — relevance to the advisor's US clients]

Base video titles on what these channels actually produce. Be specific.
Plain text only — no markdown (no ** or #).`,
        },
      ],
    })

    const text = msg.content[0]?.type === 'text' ? msg.content[0].text : ''
    return NextResponse.json({ recommendations: text })
  } catch {
    return NextResponse.json({ error: 'Failed to get recommendations' }, { status: 500 })
  }
}
