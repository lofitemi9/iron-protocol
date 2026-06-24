import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'
import { buildSnapshot, type SnapshotData, type SnapshotNarrative } from '@/lib/sc/snapshot'

type Params = { params: Promise<{ id: string }> }

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

function locationContext(location: string): string {
  if (location === 'Canada') return 'Use CANADIAN context: RRSP, TFSA, FHSA, CPP, CRA. Never 401(k)/IRA/IRS.'
  if (location === 'UK') return 'Use UK context: workplace pension, ISA, SIPP, HMRC, State Pension. Never 401(k)/IRA/IRS.'
  return 'Use US context: 401(k), Roth/Traditional IRA, IRS, Social Security, California tax where relevant.'
}

/** Deterministic fallback so the deck always renders even if the model misbehaves. */
function fallbackNarrative(d: SnapshotData): SnapshotNarrative {
  const disposableMonthly = Math.max(0, Math.round(d.disposable))
  return {
    headline: `${d.client.name} — ${d.symbol}${Math.round(d.netWorth).toLocaleString('en-US')} net worth, ${d.cashRunwayMonths ?? '—'} months of runway.`,
    spendingNote: d.spending.length ? `Spending runs ${d.symbol}${Math.round(d.monthlyExpenses).toLocaleString('en-US')}/month, led by ${d.spending[0]!.label.toLowerCase()}.` : 'No spending detail captured yet.',
    accountsNote: `${d.symbol}${Math.round(d.liquidCash).toLocaleString('en-US')} sits liquid across ${d.accounts.filter(a => a.kind === 'cash').length} cash account(s).`,
    tension: {
      tag: 'Cash vs debt',
      title: d.topDebtRate ? 'Mind the rate gap' : 'Build the engine',
      body: d.topDebtRate
        ? `Top debt costs about ${d.topDebtRate}%. As income allows, target the highest-rate dollar first.`
        : 'With debt under control, the focus shifts to automating savings and investing the surplus.',
    },
    debtNote: d.debts.length ? `${d.debts.length} balance(s) totalling ${d.symbol}${Math.round(d.totalLiabilities).toLocaleString('en-US')}.` : 'No debt on file — a strong position.',
    priorities: [
      { tag: 'First', title: 'Confirm the numbers', body: 'Verify every balance, rate, and recurring charge so we optimize from facts, not estimates.' },
      { tag: 'Protect', title: 'Guard the runway', body: `Hold the ${d.symbol}${Math.round(d.liquidCash).toLocaleString('en-US')} cushion; it is what buys calm decisions.` },
      { tag: 'Build', title: 'Automate the surplus', body: `Put the ~${d.symbol}${disposableMonthly.toLocaleString('en-US')}/month disposable to work on a schedule.` },
    ],
    sequence: 'Confirm the numbers → Protect the runway → Trim the easy wins → Automate the surplus.',
    guidanceNote: 'Consistent, advised investing compounds into a materially different outcome over decades.',
    recommendedMonthly: disposableMonthly > 0 ? Math.min(disposableMonthly, 1000) : 250,
  }
}

function parseNarrative(text: string): SnapshotNarrative | null {
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const p = JSON.parse(m[0]) as Partial<SnapshotNarrative>
    if (!p.headline || !Array.isArray(p.priorities) || !p.tension) return null
    return {
      headline: String(p.headline).slice(0, 240),
      spendingNote: String(p.spendingNote ?? '').slice(0, 300),
      accountsNote: String(p.accountsNote ?? '').slice(0, 300),
      tension: {
        tag: String(p.tension.tag ?? 'Tension').slice(0, 40),
        title: String(p.tension.title ?? '').slice(0, 80),
        body: String(p.tension.body ?? '').slice(0, 400),
      },
      debtNote: String(p.debtNote ?? '').slice(0, 300),
      priorities: p.priorities.slice(0, 4).map(pr => ({
        tag: String(pr?.tag ?? '').slice(0, 24),
        title: String(pr?.title ?? '').slice(0, 80),
        body: String(pr?.body ?? '').slice(0, 320),
      })),
      sequence: String(p.sequence ?? '').slice(0, 300),
      guidanceNote: String(p.guidanceNote ?? '').slice(0, 320),
      recommendedMonthly: Math.max(0, Math.min(100000, Math.round(Number(p.recommendedMonthly) || 0))),
    }
  } catch {
    return null
  }
}

async function generateNarrative(d: SnapshotData): Promise<SnapshotNarrative> {
  const summary = `Client: ${d.client.name} (${d.client.age || '?'} yrs, ${d.client.lifeStage || 'n/a'}, ${d.client.location})
Monthly income: ${d.symbol}${Math.round(d.monthlyIncome)}; monthly spend: ${d.symbol}${Math.round(d.monthlyExpenses)}; disposable: ${d.symbol}${Math.round(d.disposable)}
Liquid cash: ${d.symbol}${Math.round(d.liquidCash)}; invested: ${d.symbol}${Math.round(d.invested)}; total assets: ${d.symbol}${Math.round(d.totalAssets)}; total debt: ${d.symbol}${Math.round(d.totalLiabilities)}; net worth: ${d.symbol}${Math.round(d.netWorth)}
Cash runway: ${d.cashRunwayMonths ?? '—'} months
Spending: ${d.spending.map(c => `${c.label} ${d.symbol}${Math.round(c.amount)}`).join(', ') || 'n/a'}
Debts: ${d.debts.map(x => `${x.name} ${d.symbol}${Math.round(x.balance)}${x.rate ? ` @${x.rate}%` : ''}`).join(', ') || 'none'}
Goals: ${[d.goals.priorities, d.goals.shortTerm, d.goals.midTerm, d.goals.longTerm].filter(Boolean).join(' | ') || 'n/a'}
Risk tolerance: ${d.risk || 'n/a'}`

  const prompt = `You are the advisor at Shoks Capital, writing the narrative for a client financial snapshot deck.
${locationContext(d.client.location)}

Here is the client's financial picture:
${summary}

Write concise, direct, advisor-grade commentary. No fluff, no hype, no emojis, no markdown. Speak to the client ("you").

Return STRICT JSON only (no code fences), shape:
{
 "headline": "one sentence summarizing where they stand",
 "spendingNote": "one sentence on their spending discipline / pattern",
 "accountsNote": "one sentence on where their money sits and whether it's working",
 "tension": {"tag":"2-4 words","title":"3-5 word punchy title","body":"1-2 sentences on the single biggest tension (e.g. saving rate vs debt rate, idle cash, no income while studying)"},
 "debtNote": "one sentence on the debt picture and what to attack first (omit gracefully if no debt)",
 "priorities": [
   {"tag":"First","title":"3-5 words","body":"1-2 sentences"},
   {"tag":"Protect","title":"3-5 words","body":"1-2 sentences"},
   {"tag":"Trim","title":"3-5 words","body":"1-2 sentences"},
   {"tag":"Build","title":"3-5 words","body":"1-2 sentences"}
 ],
 "sequence": "an arrow-joined one-line plan, e.g. 'Confirm rates -> Protect runway -> Trim X -> Automate investing'",
 "guidanceNote": "one sentence on the value of advised, consistent investing over decades",
 "recommendedMonthly": <integer monthly investment to model for the growth projection, realistic vs their disposable income>
}
Exactly 3-4 priorities. Output ONLY the JSON object.`

  const msg = await getClient().messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 900,
    messages: [{ role: 'user', content: prompt }],
  })
  const text = msg.content[0]?.type === 'text' ? msg.content[0].text : ''
  return parseNarrative(text) ?? fallbackNarrative(d)
}

async function loadIntake(userId: string, contactId: string) {
  return prisma.scIntake.findFirst({
    where: { userId, contactId },
    orderBy: { createdAt: 'desc' },
  })
}

/** GET — snapshot data + narrative (generates + caches if not yet present). */
export async function GET(_req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id: contactId } = await params
    const intake = await loadIntake(userId, contactId)
    if (!intake) return NextResponse.json({ error: 'No intake on file' }, { status: 404 })

    const data = buildSnapshot(intake.sections as Record<string, unknown>)
    let narrative = intake.snapshotNarrative as SnapshotNarrative | null

    if (!narrative) {
      if (!scAiRateLimit(userId)) {
        // Still render the deck with the deterministic fallback rather than failing.
        narrative = fallbackNarrative(data)
      } else {
        narrative = await generateNarrative(data)
        await prisma.scIntake.update({ where: { id: intake.id }, data: { snapshotNarrative: narrative } })
      }
    }

    return NextResponse.json({ data, narrative, clientName: data.client.name })
  } catch (err) {
    console.error('Snapshot GET error:', err)
    return NextResponse.json({ error: 'Failed to build snapshot' }, { status: 500 })
  }
}

/** POST — force-regenerate the narrative. */
export async function POST(_req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { id: contactId } = await params
    if (!scAiRateLimit(userId)) {
      return NextResponse.json({ error: 'Rate limit exceeded — try again in a few minutes' }, { status: 429 })
    }
    const intake = await loadIntake(userId, contactId)
    if (!intake) return NextResponse.json({ error: 'No intake on file' }, { status: 404 })

    const data = buildSnapshot(intake.sections as Record<string, unknown>)
    const narrative = await generateNarrative(data)
    await prisma.scIntake.update({ where: { id: intake.id }, data: { snapshotNarrative: narrative } })
    return NextResponse.json({ data, narrative, clientName: data.client.name })
  } catch (err) {
    console.error('Snapshot POST error:', err)
    return NextResponse.json({ error: 'Failed to regenerate snapshot' }, { status: 500 })
  }
}
