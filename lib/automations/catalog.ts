/**
 * Automation step types and the catalog that drives both the UI picker and
 * server-side validation. The parent UI builds the creation form against these
 * exports; do NOT change the exported interfaces without coordinating.
 */
import { TOOL_MODULE_REQUIREMENTS, filterToolsForUser, ALFRED_TOOLS } from '@/lib/alfred-tools'
import { MODULE_REGISTRY } from '@/lib/user-modules'

// ── Step discriminated union ─────────────────────────────────────────────────

export type AutomationStep =
  | { kind: 'open_website'; site: string }
  | { kind: 'open_page'; path: string }
  | { kind: 'command_mode' }
  | { kind: 'focus_timer'; minutes?: number }
  | { kind: 'ping_phone'; message: string }
  | { kind: 'brief'; topic: string }
  | { kind: 'run_tool'; tool: string; params?: Record<string, unknown> }

// ── Catalog metadata ─────────────────────────────────────────────────────────

export type CatalogParam = {
  key: string
  label: string
  type: 'text' | 'url' | 'page' | 'number' | 'tool'
  required: boolean
  placeholder?: string
}

export type CatalogEntry = {
  kind: AutomationStep['kind']
  label: string
  description: string
  icon: string
  /** 'always' | 'owner' | moduleKey — same semantics as TOOL_MODULE_REQUIREMENTS */
  requirement: 'always' | 'owner' | string
  params: CatalogParam[]
}

export const AUTOMATION_CATALOG: CatalogEntry[] = [
  {
    kind: 'open_website',
    label: 'Open a website',
    description: 'Opens any website in a new browser tab on your screen.',
    icon: 'Globe',
    requirement: 'always',
    params: [
      { key: 'site', label: 'Website', type: 'url', required: true, placeholder: 'e.g. notion.so or "my Notion"' },
    ],
  },
  {
    kind: 'open_page',
    label: 'Open an app page',
    description: 'Navigates to one of your dashboard pages.',
    icon: 'PanelsTopLeft',
    requirement: 'always',
    params: [
      { key: 'path', label: 'Page', type: 'page', required: true, placeholder: '/tasks' },
    ],
  },
  {
    kind: 'command_mode',
    label: 'Command Mode',
    description: 'Opens the fullscreen ambient HUD.',
    icon: 'Sparkles',
    requirement: 'always',
    params: [],
  },
  {
    kind: 'focus_timer',
    label: 'Focus timer',
    description: 'Starts a focus session timer.',
    icon: 'Timer',
    // focus_mode in ui-commands.ts is triggered by FOCUS_RE phrases and is gated
    // via commandAllowed with no explicit module (defaults to true for all users).
    // The closest named module for focused work is 'founder', but since the
    // focus_mode command is allowed for all users in commandAllowed, we use 'always'.
    requirement: 'always',
    params: [
      { key: 'minutes', label: 'Minutes', type: 'number', required: false, placeholder: '25' },
    ],
  },
  {
    kind: 'ping_phone',
    label: 'Ping my phone',
    description: 'Sends a push notification to your linked devices. Your phone must be linked first: open Manifest on the phone and enable notifications (the setup prompt, or Settings).',
    icon: 'Smartphone',
    requirement: 'always',
    params: [
      { key: 'message', label: 'Message', type: 'text', required: true, placeholder: 'e.g. Time to focus!' },
    ],
  },
  {
    kind: 'brief',
    label: 'Deliver a brief',
    description: 'Asks the assistant to brief you on a topic from live context.',
    icon: 'Newspaper',
    requirement: 'always',
    params: [
      { key: 'topic', label: 'Topic', type: 'text', required: true, placeholder: 'calendar and client updates' },
    ],
  },
  {
    kind: 'run_tool',
    label: 'Run a tool',
    description: 'Runs one of your assistant\'s tools directly — pick it from the list.',
    icon: 'Wrench',
    requirement: 'always',
    params: [
      { key: 'tool', label: 'Tool', type: 'tool', required: true },
    ],
  },
]

// ── Tool list for the run_tool picker ────────────────────────────────────────

function prettyToolName(name: string): string {
  return name
    .split('_')
    .map(w => (w === 'sc' ? 'SC' : w === 'crm' ? 'CRM' : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
}

export type ToolParamInfo = { key: string; label: string; required: boolean; type: 'string' | 'number' }

type ToolDefLite = {
  name: string
  description?: string
  input_schema?: { properties?: Record<string, { type?: string; description?: string }>; required?: string[] }
}

// Already first-class automation steps — listing them again as raw tools only confuses
const RUN_TOOL_EXCLUDED = new Set(['open_website', 'send_to_phone'])

function toolParamInfos(def: ToolDefLite): ToolParamInfo[] {
  const props = def.input_schema?.properties ?? {}
  const required = new Set(def.input_schema?.required ?? [])
  return Object.entries(props)
    .filter(([, p]) => p?.type === 'string' || p?.type === 'number')
    .map(([key, p]) => ({
      key,
      // schema descriptions are written for the LLM — first sentence reads fine as a label
      label: (p.description ?? key).split('. ')[0]!.replace(/\.$/, '').slice(0, 90),
      required: required.has(key),
      type: (p.type === 'number' ? 'number' : 'string') as 'string' | 'number',
    }))
    .sort((a, b) => Number(b.required) - Number(a.required))
}

/** A tool is configurable here only if every REQUIRED param is a plain string/number. */
function toolConfigurable(def: ToolDefLite): boolean {
  const props = def.input_schema?.properties ?? {}
  return (def.input_schema?.required ?? []).every(k => {
    const t = props[k]?.type
    return t === 'string' || t === 'number'
  })
}

/** Friendly, per-user list of voice tools the run_tool step may reference. */
export function toolsForUser(
  enabledModuleKeys: string[],
  isOwner: boolean,
): { name: string; label: string; description: string; params: ToolParamInfo[] }[] {
  const defs = ALFRED_TOOLS as unknown as ToolDefLite[]
  return filterToolsForUser(defs, enabledModuleKeys, isOwner)
    .filter(t => !RUN_TOOL_EXCLUDED.has(t.name) && toolConfigurable(t))
    .map(t => ({
      name: t.name,
      label: prettyToolName(t.name),
      // first sentence only — the full descriptions are written for the LLM
      description: (t.description ?? '').split('. ')[0]?.slice(0, 120) ?? '',
      params: toolParamInfos(t),
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

// ── Catalog helpers ──────────────────────────────────────────────────────────

/** Returns the catalog entries this user is allowed to use. */
export function catalogForUser(enabledModuleKeys: string[], isOwner: boolean): CatalogEntry[] {
  const enabled = new Set(enabledModuleKeys)
  return AUTOMATION_CATALOG.filter(entry => {
    const req = entry.requirement
    if (req === 'always') return true
    if (req === 'owner') return isOwner
    return enabled.has(req)
  })
}

/** Returns paths+labels for pages this user can navigate to via open_page. */
export function pagesForUser(enabledModuleKeys: string[]): { label: string; path: string }[] {
  const enabled = new Set(enabledModuleKeys)
  const pages: { label: string; path: string }[] = [
    { label: 'Dashboard', path: '/' },
    { label: 'Settings', path: '/settings' },
  ]
  for (const mod of MODULE_REGISTRY) {
    if (enabled.has(mod.moduleKey)) {
      pages.push({ label: mod.label, path: mod.href })
    }
  }
  return pages
}

/** The set of valid page paths for a user — used in validateSteps. */
function validPagePaths(enabledModuleKeys: string[]): Set<string> {
  return new Set(pagesForUser(enabledModuleKeys).map(p => p.path))
}

// ── Validation ───────────────────────────────────────────────────────────────

const MAX_STRING = 200

function trimStr(v: unknown): string | null {
  if (typeof v !== 'string') return null
  return v.trim()
}

export function validateSteps(
  stepsRaw: unknown,
  enabledModuleKeys: string[],
  isOwner: boolean,
): { ok: true; steps: AutomationStep[] } | { ok: false; error: string } {
  if (!Array.isArray(stepsRaw)) return { ok: false, error: 'steps must be an array' }
  if (stepsRaw.length < 1 || stepsRaw.length > 10) return { ok: false, error: 'steps must have 1 to 10 entries' }

  const allowed = catalogForUser(enabledModuleKeys, isOwner)
  const allowedKinds = new Set(allowed.map(e => e.kind))
  const validPaths = validPagePaths(enabledModuleKeys)

  // For run_tool: build a mock minimal-shape tool list to check access
  const allToolNames = Object.keys(TOOL_MODULE_REQUIREMENTS)
  const mockTools = allToolNames.map(name => ({ name }))
  const allowedToolNames = new Set(
    filterToolsForUser(mockTools, enabledModuleKeys, isOwner).map(t => t.name)
  )

  const validated: AutomationStep[] = []

  for (let i = 0; i < stepsRaw.length; i++) {
    const raw = stepsRaw[i] as Record<string, unknown>
    if (!raw || typeof raw !== 'object') return { ok: false, error: `step ${i + 1}: must be an object` }

    const kind = raw.kind
    if (typeof kind !== 'string') return { ok: false, error: `step ${i + 1}: missing kind` }
    if (!allowedKinds.has(kind as AutomationStep['kind'])) {
      return { ok: false, error: `step ${i + 1}: kind "${kind}" is not available for this account` }
    }

    if (kind === 'open_website') {
      const site = trimStr(raw.site)
      if (!site) return { ok: false, error: `step ${i + 1} (open_website): site is required` }
      if (site.length > MAX_STRING) return { ok: false, error: `step ${i + 1} (open_website): site too long (max ${MAX_STRING} chars)` }
      validated.push({ kind: 'open_website', site })
    } else if (kind === 'open_page') {
      const path = trimStr(raw.path)
      if (!path) return { ok: false, error: `step ${i + 1} (open_page): path is required` }
      if (path.length > MAX_STRING) return { ok: false, error: `step ${i + 1} (open_page): path too long (max ${MAX_STRING} chars)` }
      if (!validPaths.has(path)) {
        return { ok: false, error: `step ${i + 1} (open_page): path "${path}" is not a page available to this account` }
      }
      validated.push({ kind: 'open_page', path })
    } else if (kind === 'command_mode') {
      validated.push({ kind: 'command_mode' })
    } else if (kind === 'focus_timer') {
      const minutes = raw.minutes !== undefined ? Number(raw.minutes) : undefined
      if (minutes !== undefined && (!Number.isFinite(minutes) || minutes <= 0)) {
        return { ok: false, error: `step ${i + 1} (focus_timer): minutes must be a positive number` }
      }
      validated.push({ kind: 'focus_timer', ...(minutes !== undefined ? { minutes } : {}) })
    } else if (kind === 'ping_phone') {
      const message = trimStr(raw.message)
      if (!message) return { ok: false, error: `step ${i + 1} (ping_phone): message is required` }
      if (message.length > MAX_STRING) return { ok: false, error: `step ${i + 1} (ping_phone): message too long (max ${MAX_STRING} chars)` }
      validated.push({ kind: 'ping_phone', message })
    } else if (kind === 'brief') {
      const topic = trimStr(raw.topic)
      if (!topic) return { ok: false, error: `step ${i + 1} (brief): topic is required` }
      if (topic.length > MAX_STRING) return { ok: false, error: `step ${i + 1} (brief): topic too long (max ${MAX_STRING} chars)` }
      validated.push({ kind: 'brief', topic })
    } else if (kind === 'run_tool') {
      const tool = trimStr(raw.tool)
      if (!tool) return { ok: false, error: `step ${i + 1} (run_tool): tool name is required` }
      if (!allowedToolNames.has(tool)) {
        return { ok: false, error: `step ${i + 1} (run_tool): tool "${tool}" is not available for this account` }
      }
      // Validate params against the tool's real input schema — unknown keys dropped,
      // values must be primitives, required string/number params must be present.
      const def = (ALFRED_TOOLS as unknown as ToolDefLite[]).find(t => t.name === tool)
      const props = def?.input_schema?.properties ?? {}
      const requiredKeys = def?.input_schema?.required ?? []
      const params: Record<string, unknown> = {}
      if (raw.params !== undefined) {
        if (typeof raw.params !== 'object' || raw.params === null || Array.isArray(raw.params)) {
          return { ok: false, error: `step ${i + 1} (run_tool): params must be an object` }
        }
        for (const [k, v] of Object.entries(raw.params as Record<string, unknown>)) {
          if (!(k in props)) continue
          if (typeof v === 'string') {
            const s = v.trim()
            if (s.length > 500) return { ok: false, error: `step ${i + 1} (run_tool): "${k}" too long (max 500 chars)` }
            if (s) params[k] = s
          } else if (typeof v === 'number' && Number.isFinite(v)) {
            params[k] = v
          } else if (typeof v === 'boolean') {
            params[k] = v
          } else if (v !== undefined && v !== null && v !== '') {
            return { ok: false, error: `step ${i + 1} (run_tool): param "${k}" must be text or a number` }
          }
        }
      }
      for (const rk of requiredKeys) {
        const t = props[rk]?.type
        if ((t === 'string' || t === 'number') && params[rk] === undefined) {
          return { ok: false, error: `step ${i + 1} (run_tool): "${tool}" needs "${rk}" filled in` }
        }
      }
      validated.push({ kind: 'run_tool', tool, ...(Object.keys(params).length ? { params } : {}) })
    } else {
      return { ok: false, error: `step ${i + 1}: unknown kind "${kind}"` }
    }
  }

  return { ok: true, steps: validated }
}
