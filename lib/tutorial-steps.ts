import { MODULE_REGISTRY } from '@/lib/user-modules'

/**
 * Dashboard Tutorial steps — built per user from their enabled modules so every
 * client tours exactly THEIR app. Targets are data-tour attributes; steps whose
 * target isn't on screen (e.g. desktop nav on mobile) are skipped gracefully.
 */
export type TourStep = {
  id: string
  title: string
  body: string
  /** data-tour attribute value to spotlight. Omit = centered card on dim backdrop. */
  target?: string
  /** Navigate here before showing the step. */
  route?: string
  /** Example voice phrases rendered as quoted chips under the body. */
  examples?: string[]
}

const SPOTLIGHT_MODULES: Record<string, string> = {
  // moduleKey → one-line pitch used when spotlighting its nav item
  'sc-today':    'Your daily command center — tasks, habits, and your assistant\'s morning brief.',
  'sc-clients':  'Your client book — profiles, meetings, notes, and intake details in one place.',
  'sc-market':   'Live markets — indices, your watchlist, and plain-English summaries.',
  'sc-tools':    'Professional calculators — retirement, tax, and capital gains in US, UK, and Canada editions.',
  tasks:         'Your tasks — daily items roll forward until they\'re done.',
  founder:       'Founder OS — ventures, pitches, canvas, and CRM.',
  finance:       'Your money — transactions, projections, and savings goals.',
  automations:   'Your custom voice routines live here — more on this in a moment.',
}

export function buildTourSteps(
  enabledModuleKeys: string[],
  aiName: string,
  businessName: string,
): TourStep[] {
  const enabled = new Set(enabledModuleKeys)
  const isSC = enabled.has('sc-today')
  const home = isSC ? '/sc/today' : '/'
  const steps: TourStep[] = []

  steps.push({
    id: 'welcome',
    title: `Welcome to Manifest`,
    body: `This is ${businessName ? `the ${businessName}` : 'your personal'} operating system — and this two-minute tour shows you around. Use Next and Back, or press Esc anytime to leave.`,
    route: home,
  })

  steps.push({
    id: 'nav',
    title: 'Your pages',
    body: 'Everything lives in this menu. You only see the features built for you — as new ones are added to your account, they appear here.',
    target: 'side-nav',
    route: home,
  })

  // Spotlight up to four of the user's own modules
  let shown = 0
  for (const mod of MODULE_REGISTRY) {
    if (shown >= 4) break
    const pitch = SPOTLIGHT_MODULES[mod.moduleKey]
    if (!pitch || !enabled.has(mod.moduleKey)) continue
    steps.push({
      id: `nav-${mod.moduleKey}`,
      title: mod.label,
      body: pitch,
      target: `nav-${mod.moduleKey}`,
    })
    shown++
  }

  steps.push({
    id: 'voice',
    title: `Meet ${aiName}`,
    body: `Tap this mic — or just say "Hey ${aiName}" out loud — and talk naturally. ${aiName} can log things, answer from your live data, open pages and websites, search the web, and ping your phone. If you talk over it mid-sentence, it stops and answers you; coughs and background noise won't interrupt it. Try things like:`,
    target: 'voice-fab',
    examples: isSC
      ? [`What's on the news?`, 'Log this meeting — [read or paste a recap]', `What's on my calendar?`, 'Open cnbc.com', 'Ping that to my phone']
      : [`What's on my calendar?`, 'Add a task: call the bank tomorrow', 'How am I doing financially?', 'Open the WWE website', 'Ping that to my phone'],
  })

  steps.push({
    id: 'google-connect',
    title: 'Connect Google — unlock more',
    body: `This is where ${aiName} gets real power: connect your Google account and it can read your calendar, summarize your inbox, add events, and draft emails for you — all by voice. One click, and you can disconnect anytime.`,
    target: 'google-connect',
    route: '/settings',
    examples: [`Hey ${aiName}, what's on my calendar today?`, 'Any new emails from [a client]?'],
  })

  if (enabled.has('sc-meetings')) {
    steps.push({
      id: 'nav-sc-meetings',
      title: 'Meetings',
      body: 'Your schedule in one place: upcoming calendar meetings, plus the history of every logged meeting linked to its client. Paste a recap or say "log this meeting".',
      target: 'nav-sc-meetings',
    })
  }

  if (enabled.has('sc-news')) {
    steps.push({
      id: 'nav-sc-news',
      title: 'News',
      body: 'Market headlines with a short take on why each one matters to your practice — refreshed on demand.',
      target: 'nav-sc-news',
      examples: [`Hey ${aiName}, what's on the news?`],
    })
  }

  steps.push({
    id: 'command-mode',
    title: 'Command Mode',
    body: `Say "command mode" or "light it up" during a voice session for the cinematic fullscreen view — live tiles around the orb, arranged by voice: "load my ${isSC ? 'markets' : 'tasks'} on the left". Say "bring it down" or press Esc to close it. It only ever opens when you ask.`,
    target: 'voice-fab',
  })

  if (enabled.has('automations')) {
    steps.push({
      id: 'automations',
      title: 'Automations',
      body: `Teach ${aiName} your routines: pick a phrase like "let's get to work", choose the steps — open a website, check your day, ping your phone — and saying the phrase runs the whole sequence. There's a one-tap example to start from.`,
      target: 'nav-automations',
    })
  }

  steps.push({
    id: 'your-data',
    title: 'Your data is yours',
    body: 'Everything you see is stored in a private database keyed to your account — notes, clients, tasks, settings. No other user can ever see it, the AI only reads your own data when answering you, and nothing is used to train models. Voice audio is transcribed to text and discarded.',
  })

  steps.push({
    id: 'help',
    title: 'Help, anytime',
    body: 'Settings → Help explains every feature in plain language — and you can replay this tour from the button beside your name whenever you like.',
    target: 'tour-button',
  })

  steps.push({
    id: 'done',
    title: 'You\'re set',
    body: `That's the essentials. Say "Hey ${aiName}" and ask for something — the fastest way to learn it is to use it.`,
  })

  return steps
}
