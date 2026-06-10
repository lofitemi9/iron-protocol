import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { scAiRateLimit } from '@/lib/rate-limit'
import { buildScAdvisorPrompt } from '@/lib/data/coachPrompt'
import { format, addDays, startOfWeek, endOfWeek } from 'date-fns'
import {
  createScFollowUp,
  createScTask,
  logScClientNote,
  resolveScContact,
} from '@/lib/sc/actions'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const SC_TOOLS: Anthropic.Tool[] = [
  {
    name: 'create_followup',
    description:
      'Schedule a CRM follow-up reminder for a client. Identify the client by contact_id (preferred — use the id from the CRM contacts list) or contact_name. A companion task is added to the Today board. remind_on is required (yyyy-MM-dd). Use category "post_pitch" only when the follow-up is after a pitch; otherwise "normal".',
    input_schema: {
      type: 'object',
      properties: {
        contact_id: { type: 'string', description: 'CRM contact id (preferred).' },
        contact_name: { type: 'string', description: 'Client name, only if you do not have the id.' },
        remind_on: { type: 'string', description: 'Date for the follow-up, yyyy-MM-dd.' },
        title: { type: 'string', description: 'Optional reminder title; a sensible default is used if omitted.' },
        category: { type: 'string', enum: ['normal', 'post_pitch'], description: "Defaults to 'normal'." },
      },
      required: ['remind_on'],
    },
  },
  {
    name: 'create_task',
    description:
      'Add a dated task to the Today board. title and date (yyyy-MM-dd) are required. Use this for general to-dos that are not tied to following up with a specific client.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Task title.' },
        date: { type: 'string', description: 'Due date, yyyy-MM-dd.' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'], description: "Defaults to 'medium'." },
      },
      required: ['title', 'date'],
    },
  },
  {
    name: 'log_client_note',
    description:
      'Record a note interaction against a client. Identify the client by contact_id (preferred) or contact_name. note is required.',
    input_schema: {
      type: 'object',
      properties: {
        contact_id: { type: 'string', description: 'CRM contact id (preferred).' },
        contact_name: { type: 'string', description: 'Client name, only if you do not have the id.' },
        note: { type: 'string', description: 'The note content to log.' },
      },
      required: ['note'],
    },
  },
]

let _client: Anthropic | null = null
function getClient() {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
  return _client
}

/** POST /api/sc/advisor — streaming AI business advisor (session-based, no DB) */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    if (!scAiRateLimit(userId)) {
      return new Response('Rate limit exceeded — try again in a few minutes', { status: 429 })
    }

    const today = format(new Date(), 'yyyy-MM-dd')
    const monday = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')
    const sunday = format(endOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')
    const mondayISO = monday

    // Fetch user config, live context data in parallel
    const [
      userConfigRow,
      userRow,
      pendingTasks,
      crmContacts,
      upcomingReminders,
      weekContent,
      weekBroadcasts,
      activeGoals,
    ] = await Promise.all([
      prisma.userConfig.findUnique({ where: { userId }, select: { aiName: true } }),
      prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
      prisma.task.findMany({
        where: { userId, completed: false, date: { lte: today } },
        orderBy: { date: 'asc' },
        take: 20,
      }),
      prisma.crmContact.findMany({
        where: { userId },
        select: { id: true, name: true, status: true, updatedAt: true },
        take: 50,
      }),
      prisma.crmReminder.findMany({
        where: {
          userId,
          fired: false,
          remindAt: { gte: new Date(), lte: addDays(new Date(), 7) },
        },
        include: { contact: { select: { name: true } } },
        take: 10,
        orderBy: { remindAt: 'asc' },
      }),
      prisma.scContent.findMany({
        where: { userId, date: { gte: monday, lte: sunday } },
        orderBy: { date: 'asc' },
      }),
      prisma.scBroadcast.findMany({
        where: { userId, weekOf: mondayISO },
        orderBy: { day: 'asc' },
      }),
      prisma.goal.findMany({
        where: { userId, status: 'active' },
        take: 10,
        orderBy: { createdAt: 'asc' },
      }),
    ])

    const aiName = userConfigRow?.aiName ?? 'Alfred'
    const userName = userRow?.name ?? ''

    // Build stale-contact list: contacts whose most recent CrmInteraction.date is 3+ days ago (or never)
    const staleContactIds = crmContacts.map((c: { id: string }) => c.id)
    const recentInteractions = staleContactIds.length > 0
      ? await prisma.crmInteraction.findMany({
          where: { userId, contactId: { in: staleContactIds } },
          orderBy: { date: 'desc' },
          select: { contactId: true, date: true },
        })
      : []

    // Build map: contactId → most recent interaction date string
    const latestInteraction: Record<string, string> = {}
    for (const row of recentInteractions) {
      if (row.contactId && !latestInteraction[row.contactId]) {
        latestInteraction[row.contactId] = row.date
      }
    }

    const threeDaysAgo = new Date(Date.now() - 3 * 86_400_000)
    type ContactRow = { id: string; name: string; status: string; updatedAt: Date }
    const staleContacts = (crmContacts as ContactRow[])
      .filter(c => {
        const lastDate = latestInteraction[c.id]
        if (!lastDate) return true // never contacted
        return new Date(lastDate) < threeDaysAgo
      })
      .map(c => {
        const lastDate = latestInteraction[c.id]
        const daysSince = lastDate
          ? Math.floor((Date.now() - new Date(lastDate).getTime()) / 86_400_000)
          : null
        return { name: c.name, daysSince }
      })
      .sort((a, b) => (b.daysSince ?? 9999) - (a.daysSince ?? 9999))
      .slice(0, 10)

    // Pipeline counts by status
    type ContactWithStatus = { status: string }
    const statusCounts: Record<string, number> = {}
    for (const c of crmContacts as ContactWithStatus[]) {
      statusCounts[c.status] = (statusCounts[c.status] ?? 0) + 1
    }
    const pipelineStr = Object.entries(statusCounts).map(([s, n]) => `${s}: ${n}`).join(', ')

    // Contact roster with ids — the model uses these ids when calling tools
    const contactRoster = (crmContacts as ContactRow[])
      .map(c => `  ${c.id} — ${c.name} (${c.status})`)
      .join('\n')

    // Build live context block (compact, ~1200 token target)
    const liveContext = `[Live business context — ${today}]
Use this live context to answer questions about tasks, follow-ups, clients, and schedule concretely — name names and dates. Never claim you lack visibility into the dashboard.

Pending tasks (${pendingTasks.length}):
${pendingTasks.length
  ? pendingTasks.map((t: { title: string; date: string; priority: string }) =>
      `  [${t.date < today ? `OVERDUE ${t.date}` : t.date}] ${t.title.slice(0, 80)} (${t.priority})`
    ).join('\n')
  : '  none'}

CRM pipeline (${(crmContacts as ContactWithStatus[]).length} contacts): ${pipelineStr || 'no contacts'}

CRM contacts (use the id when calling tools):
${contactRoster || '  none'}

Needs follow-up (3+ days since last contact):
${staleContacts.length
  ? staleContacts.map(c => `  ${c.name} — ${c.daysSince !== null ? `${c.daysSince} days since contact` : 'never contacted'}`).join('\n')
  : '  none'}

Upcoming reminders (next 7 days):
${upcomingReminders.length
  ? upcomingReminders.map((r: { title: string; remindAt: Date; contact: { name: string } | null }) =>
      `  ${format(r.remindAt, 'yyyy-MM-dd HH:mm')}: ${r.title.slice(0, 60)}${r.contact ? ` (${r.contact.name})` : ''}`
    ).join('\n')
  : '  none'}

This week's content (${monday} – ${sunday}):
${weekContent.length
  ? weekContent.map((c: { date: string; type: string; status: string; topic: string | null }) =>
      `  ${c.date} [${c.type}] ${c.status}${c.topic ? ` — ${c.topic.slice(0, 60)}` : ''}`
    ).join('\n')
  : '  none planned'}

This week's broadcasts:
${weekBroadcasts.length
  ? weekBroadcasts.map((b: { day: string; sentAt: Date | null }) =>
      `  ${b.day}: ${b.sentAt ? `sent ${format(b.sentAt, 'yyyy-MM-dd HH:mm')}` : 'not yet sent'}`
    ).join('\n')
  : '  none'}

Active goals (${activeGoals.length}):
${activeGoals.length
  ? activeGoals.map((g: { title: string; horizon: string; targetDate: string | null }) =>
      `  [${g.horizon}] ${g.title.slice(0, 70)}${g.targetDate ? ` (due ${g.targetDate})` : ''}`
    ).join('\n')
  : '  none'}`

    const systemPrompt = `${buildScAdvisorPrompt(aiName, userName)}\n\n${liveContext}`

    const raw = (await req.json().catch(() => ({}))) as { messages?: Array<{ role: string; content: string }> }
    if (!Array.isArray(raw.messages) || raw.messages.length === 0) {
      return NextResponse.json({ error: 'messages required' }, { status: 400 })
    }
    // Cap conversation size to bound cost and prompt-injection surface.
    const MAX_MESSAGES = 40
    const MAX_CONTENT = 4000
    const messages = raw.messages.slice(-MAX_MESSAGES).map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content ?? '').slice(0, MAX_CONTENT),
    }))

    const client = getClient()
    const encoder = new TextEncoder()

    const readable = new ReadableStream({
      async start(controller) {
        const emit = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'))

        try {
          const apiMessages: Anthropic.MessageParam[] = [
            ...(messages as Anthropic.MessageParam[]),
          ]

          for (let round = 0; round < 4; round++) {
            const stream = client.messages.stream({
              model: 'claude-sonnet-4-6',
              max_tokens: 1024,
              system: systemPrompt,
              tools: SC_TOOLS,
              ...(round === 3 ? { tool_choice: { type: 'none' as const } } : {}),
              messages: apiMessages,
            })

            for await (const chunk of stream) {
              if (
                chunk.type === 'content_block_delta' &&
                chunk.delta.type === 'text_delta'
              ) {
                emit({ t: 'text', v: chunk.delta.text })
              }
            }

            const final = await stream.finalMessage()
            if (final.stop_reason !== 'tool_use') break

            apiMessages.push({ role: 'assistant', content: final.content })

            const results: Anthropic.ToolResultBlockParam[] = []
            for (const block of final.content) {
              if (block.type !== 'tool_use') continue
              const input = (block.input ?? {}) as Record<string, unknown>

              try {
                if (block.name === 'create_followup') {
                  const remindOn = String(input.remind_on ?? '')
                  if (!DATE_RE.test(remindOn)) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: 'remind_on must be yyyy-MM-dd' }),
                    })
                    continue
                  }
                  const resolved = await resolveScContact(userId, {
                    contactId: input.contact_id ? String(input.contact_id) : undefined,
                    contactName: input.contact_name ? String(input.contact_name) : undefined,
                  })
                  if ('error' in resolved) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: resolved.error, candidates: resolved.candidates }),
                    })
                    continue
                  }
                  const remindAt = new Date(remindOn + 'T09:00:00')
                  const category = input.category === 'post_pitch' ? 'post_pitch' : 'normal'
                  const created = await createScFollowUp(userId, {
                    contactId: resolved.contact.id,
                    remindAt,
                    title: input.title ? String(input.title) : undefined,
                    category,
                  })
                  if ('error' in created) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: created.error }),
                    })
                    continue
                  }
                  const label = `Follow-up scheduled for ${resolved.contact.name} on ${format(remindAt, 'EEE, MMM d')}`
                  emit({ t: 'action', v: { label, kind: 'create_followup' } })
                  results.push({
                    type: 'tool_result', tool_use_id: block.id,
                    content: JSON.stringify({ ok: true, contact: resolved.contact.name, remind_on: remindOn }),
                  })
                } else if (block.name === 'create_task') {
                  const title = String(input.title ?? '').trim()
                  const date = String(input.date ?? '')
                  if (!title) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: 'title is required' }),
                    })
                    continue
                  }
                  if (!DATE_RE.test(date)) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: 'date must be yyyy-MM-dd' }),
                    })
                    continue
                  }
                  const priority = ['low', 'medium', 'high'].includes(String(input.priority))
                    ? String(input.priority)
                    : undefined
                  const created = await createScTask(userId, { title, date, priority })
                  if ('error' in created) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: created.error }),
                    })
                    continue
                  }
                  emit({ t: 'action', v: { label: `Task added for ${date}`, kind: 'create_task' } })
                  results.push({
                    type: 'tool_result', tool_use_id: block.id,
                    content: JSON.stringify({ ok: true, title, date }),
                  })
                } else if (block.name === 'log_client_note') {
                  const note = String(input.note ?? '').trim()
                  if (!note) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: 'note is required' }),
                    })
                    continue
                  }
                  const resolved = await resolveScContact(userId, {
                    contactId: input.contact_id ? String(input.contact_id) : undefined,
                    contactName: input.contact_name ? String(input.contact_name) : undefined,
                  })
                  if ('error' in resolved) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: resolved.error, candidates: resolved.candidates }),
                    })
                    continue
                  }
                  const logged = await logScClientNote(userId, { contactId: resolved.contact.id, note })
                  if ('error' in logged) {
                    results.push({
                      type: 'tool_result', tool_use_id: block.id, is_error: true,
                      content: JSON.stringify({ ok: false, error: logged.error }),
                    })
                    continue
                  }
                  emit({ t: 'action', v: { label: `Note logged for ${resolved.contact.name}`, kind: 'log_client_note' } })
                  results.push({
                    type: 'tool_result', tool_use_id: block.id,
                    content: JSON.stringify({ ok: true, contact: resolved.contact.name }),
                  })
                } else {
                  results.push({
                    type: 'tool_result', tool_use_id: block.id, is_error: true,
                    content: JSON.stringify({ ok: false, error: `Unknown tool ${block.name}` }),
                  })
                }
              } catch (err) {
                results.push({
                  type: 'tool_result', tool_use_id: block.id, is_error: true,
                  content: JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Tool execution failed' }),
                })
              }
            }

            apiMessages.push({ role: 'user', content: results })
          }
        } catch {
          // swallow — stream already started, cannot change status code now
        } finally {
          controller.close()
        }
      },
    })

    return new Response(readable, {
      headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
    })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
