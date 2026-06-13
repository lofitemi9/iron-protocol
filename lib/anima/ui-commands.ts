import type { AnimaSituation } from './situation-engine'
import { parseWeakestDimensionFromPitchTool, resourcesForDimension } from './pitch-resources'
import type { SuggestedReply } from './workflows'

export type UiNavigateCommand = { type: 'navigate'; path: string }
export type UiOpenUrlCommand = { type: 'open_url'; url: string }
export type UiShowAmbientCommand = { type: 'show_ambient' }
export type UiHideAmbientCommand = { type: 'hide_ambient' }
export type UiShowTileCommand = { type: 'show_tile'; tile: AmbientTileId; slot?: 'left' | 'right' }
export type UiHideTileCommand = { type: 'hide_tile'; tile: AmbientTileId }

/** Live tiles available in Command Mode (the fullscreen ambient HUD). */
export type AmbientTileId =
  | 'markets' | 'practice' | 'followups' | 'tasks'
  | 'vitals' | 'habits' | 'finance'
export type UiFocusModeCommand = { type: 'focus_mode'; ventureId?: string; ventureName?: string; durationMin?: number }
export type UiOpenLinksCommand = { type: 'open_links'; links: { title: string; url: string }[] }
export type UiOpenPitchRecorderCommand = { type: 'open_pitch_recorder'; ventureId?: string }
export type UiOpenFounderTabCommand = {
  type: 'open_founder_tab'
  tab: 'overview' | 'canvas' | 'plan' | 'pitch' | 'files' | 'metrics' | 'crm' | 'tasks' | 'notepad'
  ventureId?: string
  expandPitchSessionId?: string
}
export type UiStartClassCommand = { type: 'start_class_mode' }
export type UiProactiveChip = { label: string; path: string }

export type UiCommand =
  | UiNavigateCommand
  | UiOpenUrlCommand
  | UiShowAmbientCommand
  | UiHideAmbientCommand
  | UiShowTileCommand
  | UiHideTileCommand
  | UiFocusModeCommand
  | UiOpenLinksCommand
  | UiOpenPitchRecorderCommand
  | UiOpenFounderTabCommand
  | UiStartClassCommand

export type ToolRun = { name: string; input: Record<string, unknown>; result: string }

const FOCUS_RE = /\b(let'?s get to work|time to work|get to work|focus mode|start working|deep work)\b/i

// ── Command Mode (ambient fullscreen HUD) ────────────────────────────────────
const AMBIENT_SHOW_RE = /\b(command (mode|center|centre)|ambient mode|light (it|things) up|bring (up|on) the (dashboard|hud)|full ?screen mode)\b/i
const AMBIENT_HIDE_RE = /\b((exit|close|hide|leave|drop)( the)? (command (mode|center|centre)|ambient mode|dashboard|hud)|back to normal)\b/i

// Spoken words → tile ids, with the module each tile needs
const TILE_WORDS: Array<{ re: RegExp; tile: AmbientTileId }> = [
  { re: /\b(portfolio|stocks?|markets?|indices)\b/i, tile: 'markets' },
  { re: /\b(business|practice|revenue|mrr|clients? (numbers|stats)|pipeline)\b/i, tile: 'practice' },
  { re: /\bfollow.?ups?\b/i, tile: 'followups' },
  { re: /\btasks?\b/i, tile: 'tasks' },
  { re: /\b(vitals?|health|wellness)\b/i, tile: 'vitals' },
  { re: /\bhabits?\b/i, tile: 'habits' },
  { re: /\b(finance|money|spending|budget)\b/i, tile: 'finance' },
]
export const TILE_MODULE: Record<AmbientTileId, string> = {
  markets: 'sc-market', practice: 'sc-today', followups: 'sc-followups',
  tasks: 'tasks', vitals: 'wellness', habits: 'tasks', finance: 'finance',
}
const TILE_SHOW_VERB_RE = /\b(load|show|put|bring up|pull up|add|throw up|display)\b/i
const TILE_HIDE_VERB_RE = /\b(hide|remove|take (off|down|away)|clear|drop)\b/i
// Tile commands need HUD context (a slot or panel word) so plain "show me my
// tasks" still navigates instead of spawning a tile
const TILE_CONTEXT_RE = /\b(tile|panel|screen|dashboard|hud|left|right)\b/i
const PITCH_RE = /\b(pitch practice|my pitch|pitch feedback|prepare (for )?pitch|work on (my )?pitch|open pitch|pitch recorder)\b/i
// Navigation targets derived from the module registry so every user can open
// any page they own by its label ("open clients", "open follow-ups"), plus
// long-standing aliases. Module gating happens in commandAllowed().
import { MODULE_REGISTRY } from '@/lib/user-modules'

const OPEN_PATHS: Record<string, string> = {
  dashboard: '/', home: '/', settings: '/settings',
  'founder os': '/founder', 'brain dump': '/braindump', gym: '/fitness',
  ...Object.fromEntries(
    MODULE_REGISTRY.flatMap(m => {
      const aliases = new Set<string>([m.label.toLowerCase()])
      // "sc-followups" → also answer to "followups"/"follow ups"
      aliases.add(m.moduleKey.replace(/^sc-/, '').replace(/-/g, ' ').toLowerCase())
      return [...aliases].map(a => [a, m.href])
    })
  ),
}
const OPEN_RE = new RegExp(
  `\\b(open|go to|take me to|show me|pull up)\\s+(the\\s+|my\\s+)?(${
    Object.keys(OPEN_PATHS)
      .sort((a, b) => b.length - a.length)
      .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|')
  })\\b`,
  'i'
)

/** Parse [title](url) links from Tavily/web_search tool output. */
export function parseLinksFromToolResult(result: string): { title: string; url: string }[] {
  const links: { title: string; url: string }[] = []
  const re = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(result)) !== null) {
    links.push({ title: m[1].trim(), url: m[2].trim() })
  }
  return links.slice(0, 4)
}

// Which module a navigation target belongs to — commands pointing into modules
// the user doesn't have are dropped (e.g. no "Open Founder OS" on SC accounts).
// Derived from the registry so every module page (incl. sc-*) is gated.
const NAV_MODULE: Record<string, string> = Object.fromEntries(
  MODULE_REGISTRY.map(m => [m.href, m.moduleKey])
)

function commandAllowed(cmd: UiCommand, mods: Set<string>): boolean {
  switch (cmd.type) {
    case 'navigate': {
      const m = NAV_MODULE[cmd.path]
      return !m || mods.has(m)
    }
    case 'open_founder_tab':
    case 'open_pitch_recorder':
      return mods.has('founder')
    case 'start_class_mode':
      return mods.has('class-notes')
    case 'show_tile':
    case 'hide_tile':
      return mods.has(TILE_MODULE[cmd.tile])
    default:
      return true
  }
}

export function buildUiCommands(
  userMessage: string,
  toolRuns: ToolRun[],
  ctx?: {
    focusVentureId?: string
    focusVentureName?: string
    situation?: AnimaSituation
    workflowStep?: string
    expandPitchSessionId?: string
    /** Enabled moduleKeys for the acting user — commands are filtered to these. */
    enabledModuleKeys?: string[]
    /**
     * When true, suppress message-regex-driven commands (FOCUS_RE focus_mode,
     * ambient show/hide regexes, OPEN_RE navigation, tile regexes, pitch regexes)
     * so that user automations take precedence over built-in phrase handling.
     * Tool-run-derived commands (open_links from web_search, open_url from
     * open_website calls the LLM made) are still emitted.
     */
    skipPhraseTriggers?: boolean
  },
): UiCommand[] {
  const cmds: UiCommand[] = []
  const msg = userMessage.toLowerCase()
  const skipPhrase = ctx?.skipPhraseTriggers === true

  if (!skipPhrase && FOCUS_RE.test(msg)) {
    cmds.push({
      type: 'focus_mode',
      ventureId: ctx?.focusVentureId,
      ventureName: ctx?.focusVentureName,
      durationMin: 25,
    })
  }

  if (!skipPhrase) {
    const pitchIntent =
      PITCH_RE.test(msg) ||
      ctx?.situation === 'pitch_prep' ||
      (ctx?.workflowStep === 'practice' && /\b(open|record|practice)\b/i.test(msg))

    if (pitchIntent && !cmds.some(c => c.type === 'open_pitch_recorder')) {
      cmds.push({ type: 'navigate', path: '/founder' })
      cmds.push({ type: 'open_pitch_recorder', ventureId: ctx?.focusVentureId })
    } else if (PITCH_RE.test(msg) && !cmds.some(c => c.type === 'navigate')) {
      cmds.push({ type: 'navigate', path: '/founder' })
    }
  }

  // ── Command Mode (ambient HUD) ──────────────────────────────────────────
  if (!skipPhrase) {
    if (AMBIENT_SHOW_RE.test(msg)) {
      cmds.push({ type: 'show_ambient' })
    } else if (AMBIENT_HIDE_RE.test(msg)) {
      cmds.push({ type: 'hide_ambient' })
    }
    const tileWord = TILE_WORDS.find(t => t.re.test(msg))
    if (tileWord) {
      const slot = /\b(on|to) the left\b/i.test(msg) ? ('left' as const)
        : /\b(on|to) the right\b/i.test(msg) ? ('right' as const)
        : undefined
      if (TILE_HIDE_VERB_RE.test(msg) && TILE_CONTEXT_RE.test(msg)) {
        cmds.push({ type: 'hide_tile', tile: tileWord.tile })
      } else if (TILE_SHOW_VERB_RE.test(msg) && (slot || TILE_CONTEXT_RE.test(msg))) {
        cmds.push({ type: 'show_tile', tile: tileWord.tile, slot })
      }
    }
  }

  if (!skipPhrase) {
    const openMatch = msg.match(OPEN_RE)
    if (openMatch) {
      const target = openMatch[3]?.replace(/\s+/g, ' ') ?? ''
      const path = OPEN_PATHS[target]
      if (path) cmds.push({ type: 'navigate', path })
    }
  }

  for (const run of toolRuns) {
    if (run.name === 'get_business_context' || run.name === 'get_pitch_feedback' || run.name === 'save_pitch_session') {
      if (!cmds.some(c => c.type === 'navigate' || c.type === 'open_founder_tab' || c.type === 'open_pitch_recorder')) {
        const sessionId = run.name === 'save_pitch_session'
          ? run.result.match(/ID:\s*([a-z0-9]+)/i)?.[1]
          : undefined
        cmds.push({
          type: 'open_founder_tab',
          tab: 'pitch',
          ventureId: ctx?.focusVentureId,
          expandPitchSessionId: sessionId,
        })
      }
    }
    if (run.name === 'get_pitch_feedback') {
      const dim = parseWeakestDimensionFromPitchTool(run.result)
      const curated = dim ? resourcesForDimension(dim) : []
      if (curated.length && !cmds.some(c => c.type === 'open_links')) {
        cmds.push({ type: 'open_links', links: curated })
      }
    }
    if (run.name === 'open_website') {
      const url = run.result.match(/URL:\s*(https?:\/\/\S+)/)?.[1]
      if (url && !cmds.some(c => c.type === 'open_url')) {
        cmds.push({ type: 'open_url', url })
      }
    }
    if (run.name === 'web_search' || run.name === 'web_research' || run.name === 'web_fetch') {
      const links = parseLinksFromToolResult(run.result)
      if (links.length) {
        const existing = cmds.find(c => c.type === 'open_links') as UiOpenLinksCommand | undefined
        if (existing) {
          const seen = new Set(existing.links.map(l => l.url))
          for (const l of links) {
            if (!seen.has(l.url) && existing.links.length < 4) {
              existing.links.push(l)
              seen.add(l.url)
            }
          }
        } else {
          cmds.push({ type: 'open_links', links })
        }
      }
    }
  }

  if (ctx?.situation === 'schedule_meeting' && toolRuns.some(r => r.name === 'add_calendar_event')) {
    if (!cmds.some(c => c.type === 'navigate')) {
      cmds.push({ type: 'navigate', path: '/tasks' })
    }
  }

  if (ctx?.situation === 'class_transcript') {
    cmds.push({ type: 'start_class_mode' })
  }

  if (toolRuns.some(r => r.name === 'save_venture_note')) {
    cmds.push({ type: 'open_founder_tab', tab: 'notepad', ventureId: ctx?.focusVentureId })
  }

  if (ctx?.situation === 'bmc_workshop' || toolRuns.some(r => r.name === 'update_business_canvas')) {
    if (!cmds.some(c => c.type === 'open_founder_tab' || c.type === 'open_pitch_recorder')) {
      cmds.push({
        type: 'open_founder_tab',
        tab: 'canvas',
        ventureId: ctx?.focusVentureId,
      })
    }
  }

  if (ctx?.situation === 'revenue_plan' || toolRuns.some(r => r.name === 'create_revenue_plan')) {
    if (!cmds.some(c => c.type === 'navigate')) {
      cmds.push({ type: 'navigate', path: '/tasks' })
    }
  }

  if (ctx?.expandPitchSessionId && !cmds.some(c => c.type === 'open_founder_tab')) {
    cmds.push({
      type: 'open_founder_tab',
      tab: 'pitch',
      ventureId: ctx.focusVentureId,
      expandPitchSessionId: ctx.expandPitchSessionId,
    })
  }

  // Per-user module filter — when no module list is supplied, allow everything
  // (legacy callers); when supplied, never surface commands into modules the
  // user doesn't own.
  if (ctx?.enabledModuleKeys) {
    const mods = new Set(ctx.enabledModuleKeys)
    return cmds.filter(c => commandAllowed(c, mods))
  }
  return cmds
}

/** Chips shown when calendar + memory suggest a concrete next step. */
export function buildProactiveChips(
  upcomingEvents: string[],
  memorySnippet: string,
  enabledModuleKeys?: string[],
): UiProactiveChip[] {
  // Every chip below points into Founder OS — never show them to users
  // without the founder module (e.g. Shoks Capital accounts).
  if (enabledModuleKeys && !enabledModuleKeys.includes('founder')) return []
  const chips: UiProactiveChip[] = []
  const mem = memorySnippet.toLowerCase()
  const todayEvents = upcomingEvents.filter(e => /\btoday\b/i.test(e) || /\(\s*today\s*\)/i.test(e))
  const soon = todayEvents[0] ?? upcomingEvents[0]
  if (!soon) return chips

  const accel = /accelerator|hbec|ecoop|mentor|pitch|demo day/i.test(soon)
  if (accel) {
    if (/problem statement|problem-statement/.test(mem)) {
      chips.push({ label: 'Open problem statement', path: '/founder' })
    } else if (/bmc|business model canvas|canvas/.test(mem)) {
      chips.push({ label: 'Open canvases', path: '/founder' })
    } else {
      chips.push({ label: 'Open Founder OS', path: '/founder' })
    }
  } else if (/founderresearch|founder research/.test(mem)) {
    chips.push({ label: 'Open Founder OS', path: '/founder' })
  }
  return chips.slice(0, 2)
}

/** Merge workflow quick-reply chips with situation defaults (workflow wins). */
export function mergeSuggestedReplies(
  workflowReplies: SuggestedReply[],
  situation: AnimaSituation,
): SuggestedReply[] {
  if (workflowReplies.length) return workflowReplies.slice(0, 3)
  if (situation === 'schedule_meeting') {
    return [{ label: 'Schedule a meeting', message: 'Schedule a meeting for me' }]
  }
  return []
}
