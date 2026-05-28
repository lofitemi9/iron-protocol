/** @-references in venture notepad — link notes to pitch, tasks, tabs, etc. */

export type VentureRefTarget =
  | { kind: 'pitch'; sessionId: string; label: string }
  | { kind: 'task'; taskId: string; label: string }
  | { kind: 'tab'; tab: string; label: string }
  | { kind: 'file'; fileId: string; label: string }
  | { kind: 'braindump'; dumpId: string; label: string }

export type VentureRefContext = {
  businessId: string
  pitches: Array<{ id: string; score: number; createdAt: string; pitchType?: string }>
  tasks: Array<{ id: string; title: string }>
  files: Array<{ id: string; name: string }>
  braindumps: Array<{ id: string; summary: string }>
}

const TAB_ALIASES: Record<string, string> = {
  pitch: 'pitch',
  pitches: 'pitch',
  canvas: 'canvas',
  canvases: 'canvas',
  bmc: 'canvas',
  plan: 'plan',
  files: 'files',
  file: 'files',
  metrics: 'metrics',
  crm: 'crm',
  tasks: 'tasks',
  task: 'tasks',
  overview: 'overview',
  notepad: 'notepad',
}

function taskSlug(title: string): string {
  return title.slice(0, 24).replace(/\s+/g, '-').toLowerCase()
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Parse /founder?venture=&tab=&pitch= deep links. */
export function parseVentureHref(href: string): { businessId: string; tab: string; pitchId?: string } | null {
  try {
    const url = new URL(href, typeof window !== 'undefined' ? window.location.origin : 'http://localhost')
    const businessId = url.searchParams.get('venture')
    const tab = url.searchParams.get('tab')
    const pitchRaw = url.searchParams.get('pitch')
    const pitchId = pitchRaw?.trim() ? pitchRaw.trim() : undefined
    if (!businessId || !tab) return null
    return { businessId, tab, pitchId }
  } catch {
    return null
  }
}

/** In-app tab switch without relying on URL alone (Founder page listens). */
export function dispatchVentureNavigate(href: string): void {
  const parsed = parseVentureHref(href)
  if (parsed) {
    window.dispatchEvent(new CustomEvent('anima:founder-navigate', { detail: parsed }))
  }
}

/** Parse @pitch:latest @task:abc @canvas — returns path + label for UI. */
export function resolveVentureRef(
  raw: string,
  ctx: VentureRefContext,
): { href: string; label: string } | null {
  const token = raw.replace(/^@/, '').trim()
  if (!token) return null

  const [type, ...rest] = token.split(/[:.]/).filter(Boolean)
  const key = type?.toLowerCase()
  const arg = rest.join(':') || ''

  if (key === 'pitch' || key === 'pitches') {
    let session: VentureRefContext['pitches'][number] | undefined = ctx.pitches[0]
    if (arg === 'latest' || arg === '' || arg === 'history') {
      session = ctx.pitches[0]
    } else if (/^\d+$/.test(arg)) {
      const idx = parseInt(arg, 10) - 1
      session = ctx.pitches[idx] ?? undefined
    } else {
      session = ctx.pitches.find(p => p.id.startsWith(arg) || p.id === arg)
    }
    if (!session) return null
    const label = `Pitch ${session.score}/10 · ${new Date(session.createdAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}`
    return {
      href: `/founder?venture=${ctx.businessId}&tab=pitch&pitch=${encodeURIComponent(session.id)}`,
      label,
    }
  }

  if (key === 'task' || key === 'tasks') {
    if (!arg) return { href: `/founder?venture=${ctx.businessId}&tab=tasks`, label: 'Tasks' }
    const argLower = arg.toLowerCase()
    const task = ctx.tasks.find(
      t =>
        t.id.startsWith(arg) ||
        t.title.toLowerCase().includes(argLower) ||
        taskSlug(t.title) === argLower,
    )
    if (!task) return { href: `/founder?venture=${ctx.businessId}&tab=tasks`, label: 'Tasks' }
    return { href: `/founder?venture=${ctx.businessId}&tab=tasks`, label: task.title }
  }

  const tab = TAB_ALIASES[key]
  if (tab) {
    const label =
      tab === 'canvas' ? 'Canvas (BMC)' :
      tab === 'crm' ? 'CRM' :
      tab.charAt(0).toUpperCase() + tab.slice(1)
    return { href: `/founder?venture=${ctx.businessId}&tab=${tab}`, label }
  }

  if (key === 'file' && arg) {
    const file = ctx.files.find(f => f.id.startsWith(arg) || f.name.toLowerCase().includes(arg.toLowerCase()))
    if (file) return { href: `/founder?venture=${ctx.businessId}&tab=files`, label: file.name }
  }

  if ((key === 'braindump' || key === 'dump') && arg) {
    const d = ctx.braindumps.find(b => b.id.startsWith(arg))
    if (d) return { href: `/braindump`, label: d.summary || 'Brain dump' }
  }

  return null
}

export type MentionOption = { insert: string; label: string; hint?: string }

/** Options for @ autocomplete menu. */
export function buildMentionOptions(ctx: VentureRefContext): MentionOption[] {
  const opts: MentionOption[] = [
    { insert: '@canvas', label: 'Business Model Canvas', hint: 'tab' },
    { insert: '@plan', label: 'Business plan', hint: 'tab' },
    { insert: '@pitch:latest', label: 'Latest pitch session', hint: 'pitch' },
    { insert: '@tasks', label: 'Venture tasks', hint: 'tab' },
    { insert: '@crm', label: 'CRM', hint: 'tab' },
    { insert: '@files', label: 'Files', hint: 'tab' },
    { insert: '@metrics', label: 'Metrics', hint: 'tab' },
    { insert: '@notepad', label: 'Notepad', hint: 'tab' },
  ]
  ctx.pitches.slice(0, 8).forEach((p, i) => {
    const d = new Date(p.createdAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })
    opts.push({
      insert: `@pitch:${p.id.slice(0, 8)}`,
      label: `Pitch ${i + 1} — ${p.score}/10 (${d})`,
      hint: 'session',
    })
  })
  ctx.tasks.slice(0, 12).forEach(t => {
    opts.push({ insert: `@task:${taskSlug(t.title)}`, label: t.title, hint: 'task' })
  })
  return opts
}

const REF_TOKEN_RE = /@([a-z][a-z0-9]*(?::[a-zA-Z0-9._-]+)?)/gi

function refChipHtml(match: string, ctx: VentureRefContext): string {
  const resolved = resolveVentureRef(match, ctx)
  if (!resolved) return match
  return `<button type="button" class="venture-ref" data-href="${escapeAttr(resolved.href)}" data-ref="${escapeAttr(match.slice(1))}">${escapeHtml(resolved.label)}</button>`
}

/** Turn @tokens in HTML into clickable chips (saved content + template). */
export function linkifyNoteHtml(html: string, ctx: VentureRefContext): string {
  let out = html.replace(/<code>(@[^<]+)<\/code>/gi, (_, inner: string) => refChipHtml(inner.trim(), ctx))
  out = out.replace(REF_TOKEN_RE, (match) => {
    if (match.includes('data-href')) return match
    return refChipHtml(match, ctx)
  })
  return out
}

export function stripUnsafeHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/on\w+="[^"]*"/gi, '')
    .replace(/on\w+='[^']*'/gi, '')
}

/** Navigate from a chip click — custom event + router fallback. */
export function followVentureRef(
  href: string,
  router: { push: (path: string) => void },
): void {
  dispatchVentureNavigate(href)
  // Already on Founder — in-app event handles tab switch without remounting or clearing data
  if (typeof window !== 'undefined' && window.location.pathname === '/founder') return
  try {
    const url = new URL(href, window.location.origin)
    router.push(url.pathname + url.search)
  } catch {
    router.push(href)
  }
}
