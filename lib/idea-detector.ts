import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'
import { findExistingVenture, type VentureRecord } from '@/lib/venture-match'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export type BrainDumpExtraction = {
  summary: string
  tags: string[]
  tasks: string[]
  businessIdea: { name: string; emoji: string; description: string; note: string } | null
}

export type CreatedBusiness = { id: string; name: string; emoji: string; description: string; deduped: boolean }

const SYSTEM_PROMPT = `You extract structure from the primary user's personal brain dumps. They are an entrepreneur who tracks fitness, habits, and one or more ventures in this app.

Return ONLY valid JSON with exactly these keys:

"summary": One sentence capturing the core theme. Be specific — use the actual subject matter, not generic language like "the user is thinking about various topics".

"tags": 1-4 tags from this list only: goals, finance, health, work, relationships, ideas, stress, entrepreneurship, class. Pick based on the dominant theme. If multiple themes, pick the most prominent 2.

"tasks": Extract only concrete, actionable next steps with clear intent. Rules:
  • Exploratory/hedged language (maybe, perhaps, could, considering, what if, I wonder, I've been thinking) → empty array.
  • Business idea content → empty array (handled separately).
  • Only create tasks when there is unmistakable, immediate intent: "I need to", "I should", "remind me to", "I have to", "I'm going to".
  • Maximum 3 tasks. Each task title should be a clear action, not a vague summary.
  • When in doubt, return [].

"businessIdea": Only populate if the dump describes a concrete NEW product, app, service, or venture idea — not just vague entrepreneurship thoughts. If the dump is a pitch, feedback session, or restatement of an existing venture the user is already building, return null (do not create a duplicate venture). If yes:
  • "name": Short punchy working title (2-4 words max)
  • "emoji": Single emoji that fits the concept
  • "description": 2-3 specific sentences describing what this idea is, what problem it solves, and the core approach. Use the actual details from the dump — do not genericise.
  • "note": One sentence capturing the raw idea as expressed
  If the dump does NOT contain a specific business/product idea, return null.

Return ONLY the JSON object. No explanation, no markdown fences.`

function safeParseJSON(raw: string): Partial<BrainDumpExtraction> | null {
  try {
    const stripped = raw.replace(/^```json?\n?/m, '').replace(/\n?```$/m, '').trim()
    const match = stripped.match(/\{[\s\S]*\}/)
    if (!match) return null
    return JSON.parse(match[0]) as Partial<BrainDumpExtraction>
  } catch {
    return null
  }
}

export async function extractBrainDumpStructure(content: string): Promise<BrainDumpExtraction> {
  const empty: BrainDumpExtraction = { summary: '', tags: [], tasks: [], businessIdea: null }

  try {
    const res = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 600,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: content.slice(0, 4000) }],
    })

    const raw = res.content.find(b => b.type === 'text')?.text?.trim() || ''
    const parsed = safeParseJSON(raw)
    if (!parsed) return empty

    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary.slice(0, 300) : '',
      tags: Array.isArray(parsed.tags) ? parsed.tags.filter(t => typeof t === 'string').slice(0, 4) : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks.filter(t => typeof t === 'string').slice(0, 3) : [],
      businessIdea: parsed.businessIdea ?? null,
    }
  } catch {
    return empty
  }
}

export async function createBusinessIdeaFromDump(
  userId: string,
  idea: { name: string; emoji: string; description: string; note: string },
  dumpId?: string,
): Promise<CreatedBusiness> {
  const allActive = await prisma.business.findMany({
    where: { userId, isActive: true },
    select: {
      id: true,
      name: true,
      description: true,
      emoji: true,
      priority: true,
      stage: true,
      _count: { select: { pitchSessions: true } },
    },
  })
  const ventures: VentureRecord[] = allActive.map(b => ({
    id: b.id,
    name: b.name,
    description: b.description,
    priority: b.priority,
    stage: b.stage,
    pitchCount: b._count.pitchSessions,
  }))

  const matched = findExistingVenture(ventures, idea.name, idea.description)
  const existing = matched
    ? allActive.find(b => b.id === matched.id)
    : allActive.find(b => b.name.toLowerCase() === idea.name.toLowerCase())

  if (existing) {
    if (dumpId) {
      await prisma.brainDump.update({ where: { id: dumpId }, data: { businessId: existing.id } }).catch(() => {})
    }
    return { id: existing.id, name: existing.name, emoji: existing.emoji, description: existing.description, deduped: true }
  }

  const biz = await prisma.business.create({
    data: {
      userId,
      name: idea.name,
      description: idea.description,
      stage: 'idea',
      emoji: idea.emoji,
    },
  })
  await Promise.all([
    prisma.stickyNote.create({
      data: {
        userId,
        content: `💡 ${idea.name}: ${idea.note}`,
        color: 'gold',
        isPinned: false,
        tags: ['ideas', 'entrepreneurship'],
      },
    }),
    dumpId
      ? prisma.brainDump.update({ where: { id: dumpId }, data: { businessId: biz.id } }).catch(() => undefined)
      : Promise.resolve(undefined),
  ])
  return { id: biz.id, name: biz.name, emoji: biz.emoji, description: biz.description, deduped: false }
}
