/**
 * Automation match + execution engine.
 * Runs server-side when the alfred route detects a trigger phrase in the
 * user's transcript, before the LLM call is made.
 */
import { prisma } from '@/lib/prisma'
import { executeTool } from '@/lib/alfred-tools'
import type { UiCommand } from '@/lib/anima/ui-commands'
import { filterToolsForUser, TOOL_MODULE_REQUIREMENTS } from '@/lib/alfred-tools'
import type { AutomationStep } from './catalog'

// ── Public types ─────────────────────────────────────────────────────────────

export type AutomationRunResult = {
  automationName: string
  uiCommands: UiCommand[]
  actionSummaries: string[]
  /** Appended to the LLM system instruction — delivers briefs the model must narrate. */
  narrationBrief: string
}

type MatchedAutomation = {
  id: string
  name: string
  triggers: string[]
  steps: AutomationStep[]
}

// ── Normalization helper ─────────────────────────────────────────────────────

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/'/g, '')           // strip apostrophes
    .replace(/[^a-z0-9\s]/g, ' ') // strip other punctuation
    .replace(/\s+/g, ' ')
    .trim()
}

// ── Match ────────────────────────────────────────────────────────────────────

export async function matchAutomation(
  userId: string,
  userMessage: string,
): Promise<MatchedAutomation | null> {
  const automations = await prisma.automation.findMany({
    where: { userId, enabled: true },
  })
  if (!automations.length) return null

  const normMsg = normalize(userMessage)

  for (const automation of automations) {
    const triggers = automation.triggers as string[]
    for (const trigger of triggers) {
      const normTrigger = normalize(trigger)
      // Minimum length 4 to avoid single-word accidents
      if (normTrigger.length >= 4 && normMsg.includes(normTrigger)) {
        return {
          id: automation.id,
          name: automation.name,
          triggers,
          steps: automation.steps as AutomationStep[],
        }
      }
    }
  }
  return null
}

// ── URL parser (mirrors buildUiCommands open_website parsing) ────────────────

const URL_FROM_RESULT_RE = /URL:\s*(https?:\/\/\S+)/

// ── Step label for error messages ────────────────────────────────────────────

function stepLabel(step: AutomationStep): string {
  switch (step.kind) {
    case 'open_website': return `open ${step.site}`
    case 'open_page':    return `open page ${step.path}`
    case 'command_mode': return 'open command mode'
    case 'focus_timer':  return `start focus timer`
    case 'ping_phone':   return `ping phone`
    case 'brief':        return `deliver brief on ${step.topic}`
    case 'run_tool':     return `run tool ${step.tool}`
  }
}

// ── Run ──────────────────────────────────────────────────────────────────────

export async function runAutomation(
  userId: string,
  matched: MatchedAutomation,
  ctx: {
    enabledModuleKeys: string[]
    isOwner: boolean
    today: string
  },
): Promise<AutomationRunResult> {
  const uiCommands: UiCommand[] = []
  const actionSummaries: string[] = []
  let narrationBrief = ''

  // Build the set of tools this user may run (for run_tool validation)
  const allToolNames = Object.keys(TOOL_MODULE_REQUIREMENTS)
  const mockTools = allToolNames.map(name => ({ name }))
  const allowedToolNames = new Set(
    filterToolsForUser(mockTools, ctx.enabledModuleKeys, ctx.isOwner).map(t => t.name)
  )

  for (const step of matched.steps) {
    try {
      if (step.kind === 'open_website') {
        const result = await executeTool(userId, 'open_website', { site: step.site }, ctx.today)
        const urlMatch = result.match(URL_FROM_RESULT_RE)
        if (urlMatch) {
          uiCommands.push({ type: 'open_url', url: urlMatch[1] })
        }
        // Extract domain for the summary
        let domain = step.site
        try {
          const urlStr = step.site.startsWith('http') ? step.site : `https://${step.site}`
          domain = new URL(urlStr).hostname.replace(/^www\./, '')
        } catch { /* keep site as-is */ }
        actionSummaries.push(`opened ${domain}`)
      } else if (step.kind === 'open_page') {
        // Gate by module (mirrors commandAllowed navigate logic — nav is always allowed
        // for paths the user has modules for; pagesForUser already enforced this at
        // create-time, so we trust the stored path and just push)
        uiCommands.push({ type: 'navigate', path: step.path })
        actionSummaries.push(`opened ${step.path}`)
      } else if (step.kind === 'command_mode') {
        uiCommands.push({ type: 'show_ambient' })
        actionSummaries.push('brought up command mode')
      } else if (step.kind === 'focus_timer') {
        const durationMin = step.minutes ?? 25
        uiCommands.push({ type: 'focus_mode', durationMin })
        actionSummaries.push(`started a ${durationMin}-minute focus timer`)
      } else if (step.kind === 'ping_phone') {
        const result = await executeTool(userId, 'send_to_phone', { message: step.message }, ctx.today)
        actionSummaries.push(result.slice(0, 120))
      } else if (step.kind === 'brief') {
        // No execution — the model delivers this in its response
        narrationBrief += narrationBrief ? ' ' : ''
        narrationBrief += `Brief the user on: ${step.topic}. Use ONLY concrete facts and numbers from the live context (calendar, tasks, follow-ups, client pipeline, markets, finance — whatever the context contains relevant to the topic). If the context lacks data for part of it, say so plainly.`
        actionSummaries.push(`queued brief on "${step.topic}"`)
      } else if (step.kind === 'run_tool') {
        if (!allowedToolNames.has(step.tool)) {
          actionSummaries.push(`couldn't run ${step.tool} (not available)`)
          continue
        }
        const result = await executeTool(userId, step.tool, step.params ?? {}, ctx.today)
        actionSummaries.push(`ran ${step.tool}: ${result.slice(0, 100)}`)
      }
    } catch (err) {
      const label = stepLabel(step)
      console.error(`Automation step error (${label}):`, err instanceof Error ? err.message : err)
      actionSummaries.push(`couldn't ${label}`)
    }
  }

  // Update runCount and lastRunAt — fire-and-forget (don't block the response)
  prisma.automation.update({
    where: { id: matched.id },
    data: { runCount: { increment: 1 }, lastRunAt: new Date() },
  }).catch(err => {
    console.error('Automation update error:', err instanceof Error ? err.message : err)
  })

  // Log proactive event (fire-and-forget)
  prisma.proactiveEvent.create({
    data: {
      userId,
      type: 'automation_run',
      text: `Automation "${matched.name}" ran`,
      payload: { automationId: matched.id, summaries: actionSummaries },
    },
  }).catch(err => {
    console.error('ProactiveEvent create error:', err instanceof Error ? err.message : err)
  })

  return {
    automationName: matched.name,
    uiCommands,
    actionSummaries,
    narrationBrief,
  }
}
