import Anthropic from '@anthropic-ai/sdk'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { AnimaMemoryBackend } from './memory-backend'
import { format, subDays } from 'date-fns'
import { todayInTZ } from '@/lib/utils'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function runDreamCycle(): Promise<{ filesUpdated: number; inputTokens: number; outputTokens: number; summary: string }> {
  const memory = new AnimaMemoryBackend(ANIMA_USER_ID)
  const today  = todayInTZ()
  const since  = format(subDays(new Date(), 7), 'yyyy-MM-dd')

  // Gather recent conversation data
  const [recentMessages, recentDumps, user, habits] = await Promise.all([
    prisma.coachMessage.findMany({
      where: { userId: ANIMA_USER_ID, createdAt: { gte: new Date(since) } },
      orderBy: { createdAt: 'asc' },
      take: 200,
    }),
    prisma.brainDump.findMany({
      where: { userId: ANIMA_USER_ID, createdAt: { gte: new Date(since) } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { content: true, summary: true, tags: true, createdAt: true },
    }),
    prisma.user.findUnique({ where: { id: ANIMA_USER_ID } }),
    prisma.habit.findMany({ where: { userId: ANIMA_USER_ID }, orderBy: { order: 'asc' } }),
  ])

  // Read current memory files
  const allFiles = await memory.listAll()
  const memoryContext = allFiles
    .map(f => `--- ${f.path} (v${f.version}) ---\n${f.content}`)
    .join('\n\n')

  const conversationDigest = recentMessages
    .slice(-100)
    .map(m => `[${m.role}] ${m.content.slice(0, 200)}`)
    .join('\n')

  const brainDumpDigest = recentDumps
    .map(d => `${(d.createdAt as Date).toISOString().slice(0, 10)}: ${d.summary || d.content.slice(0, 200)} [${(d.tags as string[]).join(', ')}]`)
    .join('\n')

  const systemPrompt = `You are Anima's memory consolidation agent running the nightly "dreaming" cycle.

Your job is to analyze recent conversations, brain dumps, and events, then update persistent memory files to reflect what you've learned.

Current memory files:
${memoryContext}

Recent conversations (last 7 days, last 100 messages):
${conversationDigest}

Recent brain dumps:
${brainDumpDigest}

Current date: ${today}
User stats: Level ${user?.level ?? 1}, Streak ${user?.streak ?? 0} days, Score ${user?.disciplineScore ?? 0}
Active habits: ${habits.map(h => h.name).join(', ') || 'none'}

Tasks:
1. Update /memories/profile.md with any new information about Temi (level, streak, goals, etc.)
2. Update /memories/preferences.md if communication patterns or preferences emerged
3. Update /memories/businesses.md if any business updates were mentioned
4. Update /memories/goals.md if goals changed or new ones were mentioned
5. Note any recurring themes (3+ appearances) and patterns
6. Keep files concise — remove stale information, add new

Return a JSON object with:
{
  "updates": [
    { "path": "/memories/...", "command": "str_replace", "old_str": "...", "new_str": "..." }
  ],
  "summary": "One sentence describing what you learned and updated"
}

Only include updates that reflect real changes. If nothing meaningful changed, return empty updates array.`

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 2000,
    messages: [{ role: 'user', content: 'Run the memory consolidation cycle.' }],
    system: systemPrompt,
  })

  const inputTokens  = response.usage?.input_tokens  ?? 0
  const outputTokens = response.usage?.output_tokens ?? 0

  const text = response.content
    .filter(b => b.type === 'text')
    .map(b => (b as Anthropic.TextBlock).text)
    .join('')

  let filesUpdated = 0
  let summary = 'Dream cycle completed.'

  try {
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        updates: Array<{ path: string; command: string; old_str?: string; new_str?: string; file_text?: string }>
        summary: string
      }
      summary = parsed.summary || summary

      for (const update of (parsed.updates || [])) {
        try {
          await memory.handle(update as Record<string, unknown>)
          filesUpdated++
        } catch (e) {
          console.error('[dream] Failed to apply memory update:', e)
        }
      }
    }
  } catch (e) {
    console.error('[dream] Failed to parse dream output:', e)
    summary = 'Dream cycle ran but could not parse updates.'
  }

  await prisma.dreamRun.create({
    data: { userId: ANIMA_USER_ID, status: 'done', inputTokens, outputTokens, filesUpdated, summary },
  })

  return { filesUpdated, inputTokens, outputTokens, summary }
}
