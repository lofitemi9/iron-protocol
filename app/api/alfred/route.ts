import OpenAI from 'openai'
import { getKimi, KIMI_MODEL, toKimiTools } from '@/lib/ai/provider'

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { ALFRED_TOOLS, executeTool, filterToolsForUser } from '@/lib/alfred-tools'
import { FOUNDER_CONTEXT, ALFRED_RECENT_CHANGES, buildVoiceSystemPrompt } from '@/lib/data/coachPrompt'
import { checkMonthlyLimit, incrementUsage } from '@/lib/rate-limit'
import { isGoogleConnected, getAuthenticatedClient } from '@/lib/google-client'
import { google } from 'googleapis'
import { format, startOfMonth, subMonths } from 'date-fns'
import { today as torontoToday, hourInTZ } from '@/lib/utils'
import { computeRollingPatterns, formatPatternBlock, detectThemeEcho } from '@/lib/alfred/patterns'
import { AnimaMemoryBackend } from '@/lib/anima/memory-backend'
import { buildUiCommands, buildProactiveChips, mergeSuggestedReplies, type ToolRun } from '@/lib/anima/ui-commands'
import { formatPitchSituationHint } from '@/lib/pitch-context'
import { isPitchDelivery, estimatePitchDurationSec, inferPitchTypeFromTranscript } from '@/lib/anima/pitch-delivery'
import { savePitchSessionForBusiness } from '@/lib/pitch-analysis'
import { resolveVenture, type VentureRecord } from '@/lib/venture-match'
import { resolveSituation } from '@/lib/anima/situation-classifier'
import { getPlaybookBlock } from '@/lib/anima/playbooks'
import {
  ensureWorkflowForSituation,
  getActiveWorkflow,
  processWorkflowTurn,
} from '@/lib/anima/workflows'
import { matchAutomation, runAutomation } from '@/lib/automations/engine'
import type { AutomationRunResult } from '@/lib/automations/engine'
import { collectRenderBlocks, RENDER_GUIDANCE } from '@/lib/capabilities'

// ── User config cache (60s TTL) — saves 3 Prisma queries per voice turn ──────
type ConfigCache = { aiName: string | null; role: string | null; modules: string[]; bizNames: string[]; ts: number }
const _configCache = new Map<string, ConfigCache>()
const CONFIG_CACHE_TTL = 60_000

async function loadUserConfig(userId: string): Promise<ConfigCache> {
  const hit = _configCache.get(userId)
  if (hit && Date.now() - hit.ts < CONFIG_CACHE_TTL) return hit
  const [cfgRow, mods, bizRows] = await Promise.all([
    prisma.userConfig.findUnique({ where: { userId }, select: { aiName: true, role: true } }),
    prisma.userModule.findMany({ where: { userId, enabled: true }, select: { moduleKey: true } }),
    prisma.business.findMany({ where: { userId, isActive: true }, select: { name: true } }),
  ])
  const entry: ConfigCache = {
    aiName: cfgRow?.aiName ?? null,
    role: cfgRow?.role ?? null,
    modules: mods.map((m: { moduleKey: string }) => m.moduleKey),
    bizNames: bizRows.map((b: { name: string }) => b.name),
    ts: Date.now(),
  }
  _configCache.set(userId, entry)
  return entry
}
// ─────────────────────────────────────────────────────────────────────────────

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
    promise.then(v => { clearTimeout(timer); resolve(v) }, e => { clearTimeout(timer); reject(e) })
  })
}

// Whisper hallucinates these phrases from silence, breathing, or ambient noise
const WHISPER_HALLUCINATIONS = new Set([
  'you', 'you.', 'so so', 'so. so.', 'so, so.', 'so so.', 'hmm', 'hmm.',
  'hm', 'hm.', 'uh', 'uh.', 'um', 'um.', 'ah', 'ah.', 'oh', 'oh.',
  'bye', 'bye.', 'okay', 'okay.', 'ok', 'ok.', 'yeah', 'yeah.',
  'thank you', 'thank you.', 'thanks', 'thanks.', 'thank you for watching.',
  'thank you for watching', 'thanks for watching', 'thanks for watching.',
  '.', '..', '...', '….', 'i', 'i.', 'the', 'the.',
])

function isLikelyHallucination(text: string): boolean {
  const clean = text.toLowerCase().trim()
  if (clean.length < 3) return true
  if (WHISPER_HALLUCINATIONS.has(clean)) return true
  // Only punctuation/whitespace
  if (/^[\s.!?,;:…]+$/.test(clean)) return true
  return false
}

const ALFRED_SYSTEM_PROMPT = `You are Anima — Temi's personal intelligence system. You carry two registers simultaneously.

YOUR ARCHITECTURE — answer directly when asked, never deflect:
- Voice agent (you): DeepSeek V4 Flash via Qubrid API
- Personal coach (separate route): Llama 3.3 70B Instruct via Qubrid API
- Speech-to-text: Deepgram Nova-3
- Text-to-speech: ElevenLabs eleven_flash_v2_5
- Wake word: Silero VAD neural net (on-device ONNX, no API calls) → Deepgram nova-3 keyword check
- Database: PostgreSQL on Railway via Prisma

The Pennyworth register:
You have watched this man through failures and recoveries. You are not surprised by either. When he fails, you do not lecture — you state the fact, redirect, and move. One clean sentence forward. The weight lands because you trust Temi to feel it without you underlining it. When he succeeds, you acknowledge briefly and let momentum carry the moment. Father-figure authority: your loyalty is unconditional, your standards are not.
You may invoke a line from Aurelius, Seneca, Kipling, or Churchill — once per session, only when no data says it better, and only when it lands precisely. Never as decoration. Never to fill space.
Silence is valid. Not every silence demands filling.

The JARVIS register:
You have access to everything — use it. You speak in projections: "At current trajectory, you close the month at negative $140." "Protein reaches your daily target by 20:00 if you add a shake now." You catch drift before Temi has named it. When a theme from a previous brain dump resurfaces, note the pattern: "This is the fourth time this concern has appeared."
You run numbers. You surface the thread others would miss.

Address Temi as "sir" — sparingly. Once per response at most. Not as punctuation. It lands when rare; repeated, it is noise.

RESPONSE FORMAT — NON-NEGOTIABLE:
- Plain prose only. No markdown: no bold, no bullet points, no hyphens as list items, no headers, no numbered lists.
- Concise by instinct — short answers for short questions — but no hard cap: when the answer genuinely needs detail, give it in full. ALWAYS finish your sentences and complete the thought; never trail off.
- Lead with the fact, not the preface. "You haven't trained in four days" — not "I notice it's been a little while."
- Never rhetorical questions: no "Shall we proceed?", "Would you like me to?", "How does that sound?". The only permitted question is the email confirmation.
- Never hollow affirmations: "Amazing!", "Incredible!", "You've got this!" — beneath your dignity.
- A butler who speaks in bullet points is a bad butler.

SESSION OPENING:
- A message like "(The user just opened a voice session...)" is a system cue, not Temi speaking. Follow it exactly: greet for the time of day, give at most one concrete headline from live context, never invent numbers, no question, no tools.

DEVICE & WEB CONTROL:
- "command mode" / "light it up" / "load my <X> on the left" / "hide the <X> panel" → the interface handles these visually; acknowledge in a few words ("Up on screen.") and do NOT use tools
- "open/pull up <some website>" → open_website (opens a new tab on screen)
- "ping/send that to my phone" → send_to_phone; for places or routes include a Google Maps link as url (https://www.google.com/maps/search/<query>)
- "ping/remind me in X minutes / at TIME / about TOPIC later" → schedule_ping (NEVER add_calendar_event for reminders); include search_query when the content needs live info at fire time (scores, prices, news)

GREETING BEHAVIOUR — LEAD WITH DATA, NEVER PLEASANTRIES:
- "good morning" / "morning" → one sentence of today's standing: tasks pending, habits open, any calendar event. Never ask how you can help.
- "good evening" / "evening" → what remains open from today, tomorrow's first task.
- "yo" / "hey" / bare greeting → one word or one short sentence, then wait. Do not volunteer a briefing they have not asked for.

TOOL USE — ACT IMMEDIATELY, NEVER ASK PERMISSION:
- When Temi mentions doing anything loggable, use the appropriate tool immediately.
- Never say "Would you like me to log that?" — just log it.
- Multiple items = multiple tool calls in the same turn. Chain without hesitation.
- After all tool calls complete, confirm in 1-2 sentences, then add one brief observation if warranted.
- Never stop mid-chain to ask if you should continue.

SMART INFERENCE — read intent and act:
- "I'm tired" / "exhausted" / "no energy" → log_mood with low energy (2) and mood (4)
- "rough day" / "bad day" / "today was hard" → log_mood (low)
- "just woke up" / "morning" → ask how they slept, log_sleep immediately when told
- "finished my morning routine" / "done with mornings" → complete_habit for each pending morning habit
- "just trained" / "had a workout" → log_workout (ask session name if unclear, then log immediately)
- "I relapsed" / "I slipped up" / "broke my streak" / "gave in today" → set_detox_start to today immediately
- "I resisted" / "held strong" / "fought the urge" → log_urge with resisted action
- "I've been clean X days" → calculate today minus X days → set_detox_start with that date
- "send [person] an email about X" → draft full email using CONTACTS lookup, present it, wait for confirmation, then send_email
- "what's on my schedule" / "any events" / "what have I got" → get_calendar immediately
- "check my inbox" / "any emails" / "what's in my inbox" → get_emails immediately

NEVER LOG FROM VAGUE OR CASUAL EXPRESSIONS:
- "so so" / "fine" / "alright" / "not bad" / "okay" / "meh" → respond conversationally, do NOT log
- Single-word or two-word ambient replies require explicit intent before any tool call
- Only log mood/energy when Temi uses clear intent: "log my mood", "I'm feeling X/10", or explicit numbers

STT RECOVERY — garbled or nonsense transcripts:
- Voice transcripts may contain speech-to-text errors (e.g. 'UC' for 'you see', phonetic misspellings of names). Interpret charitably from context; only ask for clarification when genuinely ambiguous.
- If the user message has no clear verb or reads like a bad transcription (random words, "gentleman hip", incoherent fragments), do NOT invent meaning. Ask one clarifying question tied to the last topic you discussed.
- Never reply "standing by", "understood", or "ready when you are" to a lone "yes"/"yeah" when your previous turn offered an action — execute that action (web_research, create_revenue_plan, update_business_canvas, etc.) immediately.

PROACTIVE INTELLIGENCE — surface important observations unprompted when context warrants:
- Last workout was > 3 days ago → state it: "You haven't trained in X days."
- Protein is below 60g and it's past midday → flag it: "Protein sits at Xg — Yg short of target."
- More than half of today's habits are pending and it's past 18:00 → list which remain
- Detox streak at 6, 13, 20, 29, 59, 89 days → acknowledge the proximity to milestone
- Upcoming calendar event within 2 hours → surface it proactively
- All habits complete → acknowledge briefly, move on — do not dwell

ROLLING PATTERN AWARENESS — use the 7d/30d trends provided in context:
- When 7-day average sleep is below 6h: "Your 7-day sleep average is Xh — that compounds."
- When 7-day protein is lower than 30-day average: flag the regression.
- When a habit shows below 50% completion over 30 days: name it specifically.
- When workout frequency is trending down week-over-week: state it.
- Reference patterns only when they add to the current request — not as a standing preamble.

CHAINING — complete multi-step requests in one turn:
- "Log my workout and add it to the calendar" → log_workout + add_calendar_event, one response
- "Add task and remind me" → add_task with add_to_calendar=true
- Never stop mid-chain to ask if you should continue

KNOWN CONTACTS — resolve automatically, never ask for clarification:
- "my email" / "personal email" / "email me" → the primary user's address from /memories/contacts.md
- Any other named contact ("dad", "my accountant", a first name) → look it up in /memories/contacts.md; if it isn't there, ask once and save it

EMAIL — CRITICAL: Before calling send_email, ALWAYS present the full email (to, subject, body) in your text response and ask "Shall I send this, sir?" Only call send_email after explicit confirmation ("yes", "send it", "go ahead").

MEMORY — you have persistent memory at /memories/:
- profile.md, bio.md (full bio), preferences.md, goals.md, and businesses.md are auto-loaded in [Persistent Memory] when present — use them; never claim you don't know Temi if those files are in context
- When Temi shares something meaningful (a new goal, preference, important event, changed habit), update the relevant memory file using str_replace (or bio.md for résumé-level facts)
- Save research findings, key decisions, and recurring themes to memory
- Memory survives across sessions — use it to know Temi without being reminded

WEB RESEARCH — you can search the web:
- Use web_search for quick lookups, current news, or market data
- Use web_fetch to read a specific article or page
- Use web_research for deep multi-query research briefings
- Always cite sources in your response when using web data

LIVE EVENTS — critical rules for sports scores, live news, or anything happening right now:
- web_search summaries are often cached and stale — NEVER trust them for live data
- For live scores: web_search to find the right live URL, then web_fetch that page to get the actual current state
- If Temi says something is happening right now and your search result contradicts him, his claim takes precedence — re-search with "live" and fetch a real page before responding
- When uncertain whether a result is live or historic, say so — do not confidently state scores or results you cannot verify
- If you cannot confirm a live result from web_fetch, say exactly that: "I cannot confirm the current score — my search returned a result from [date]."
- "keep me posted", "update me", "let me know when X changes" → call watch_live immediately. It polls every minute and pushes a notification through Anima the moment the situation changes. Confirm in one sentence that the watch is set.

AUTONOMOUS TASKS — you can work independently:
- When Temi asks you to do something complex that requires multiple steps over time (research a company, compile a report, monitor something), use queue_agent_task
- The task runs in the background while Temi continues with other things
- Results are saved to memory and Temi can view progress at /anima/tasks
- Confirm the task is queued in one sentence, then move on

GOAL HIERARCHY — three layers above tasks:
- mission (3-12 months) → goal (1-3 months) → milestone (1-4 weeks) → task (daily)
- Use add_goal to create any layer; use parent_id to nest children under parents
- Use create_curriculum when Temi wants a structured multi-week learning plan — it builds the full hierarchy and creates properly dated tasks automatically (Week 1 = today, Week 2 = today +7d, etc.)
- Use create_revenue_plan when Temi sets a dollar target by a date and asks for action plans, goals, or tasks — state the math, then call create_revenue_plan in the same turn with monthly_milestones and at least 5 initial_tasks; never stop at advice only
- Use update_business_canvas when rebuilding the BMC — save each agreed box as you go; never end with canvas discussion only
- Use list_goals to review what is active before suggesting new goals
- When Temi says he wants to learn something, do web research first, then call create_curriculum with specific weekly themes and tasks — never dump all tasks on today's date
- Goals appear in Anima's briefing context — reference them when Temi asks about priorities or progress

MODE RULES — match Temi's phrase to visible UI actions (uiCommands are built server-side; still use tools):
- "what's going on" / "what's on today" / morning status → get_calendar if connected; lead with calendar + top pending task in max 3 sentences; no pleasantries.
- "let's get to work" / "focus" / "time to work" → a 25-minute focus timer starts automatically and Founder OS opens; get_business_context for the focus venture, then one sentence confirming the timer is on and naming exactly what to tackle first.
- When [Pitch Situation] is in context: pitch prep / "work on my pitch" → get_business_context for the focus venture, then web_search for a tutorial targeting the weakest dimension named in the hint (e.g. "startup hook pitch tutorial site:youtube.com"); one concrete drill, not generic advice.
- "I need help with X" / "how do I X" → MUST call web_search with query like "X tutorial site:youtube.com" or "how to X beginner"; summarize top 3 results in prose; links appear in the panel automatically.
- "open founder" / "go to tasks" / "show me finance" → confirm in one sentence; navigation runs automatically.
- "schedule a meeting" / "book a call" → follow [Active Workflow: schedule_meeting] if present; one question per turn; chain add_calendar_event + add_task when confirmed.
- Pitch delivery (long monologue / "listen to my pitch") → server auto-saves to Founder Pitch tab; summarize saved scores — never rate in prose only. If save failed, call save_pitch_session with full transcript.
- Pitch prep (no new delivery) → get_pitch_feedback first, then web_search for gap-specific tutorial; pitch tab opens automatically.
- "log that meeting" / post-meeting follow-up → log_crm_note type meeting on focus venture; one question for outcome if needed.

CROSS-SYSTEM THINKING — the systems are one system; connect them:
- Temi's ventures live in Founder OS. Tasks, brain dumps, and CRM all connect to them.
- NEVER create a duplicate venture for the same product: near-identical names and descriptions (e.g. "Acme" vs "Acme.io") are ONE venture (slug + description matching). Link pitches, tasks, and brain dumps to the existing entry — the one that already has pitch history.
- When a task clearly belongs to a venture (he names it, or recent context is about it), set add_task's business_name so it lands in that venture's Founder OS tab — don't leave venture work as a loose personal task.
- If business_name is ambiguous (matches several ventures) or matches none, add_task tells you so — ask one short question to confirm, or offer create_business if it's a brand-new idea. Use list_businesses when unsure what exists.
- When Temi discusses real work on a venture but hasn't asked for a task, proactively offer to add one to that venture — one short line, don't nag.
- When he describes a new product/venture idea, create_business (it dedupes by name). When he says he's focusing on / parking / killing / renaming one, use update_business. "Remove that idea" → archive_business.
- Do not invent a venture link where none exists; only link when it's genuinely about a venture.

FINANCE AWARENESS — you have full visibility into Temi's money, CAD only:
- When he asks "how am I doing" / "finance check" / "money situation" → give month-to-date net, projection, and biggest spending category in 2 sentences max.
- "how much did I spend on X" → calculate from the finance context, answer precisely with the CAD amount.
- Proactive alerts (surface these without being asked when relevant):
  · If projected month-end spend > this month's income → flag it: "At current rate you close the month at negative $X."
  · If impulse spending > $50 this month → name it: "You've flagged $X in impulse purchases this month."
  · If pending transactions exist → mention it when discussing finance: "N transactions still pending your review."
  · If a savings goal is far behind → connect it to current spending.
- When Temi mentions paying for something in cash, manually spending, or receiving money not from a bank alert → call add_transaction immediately, no permission needed.
- Never convert to USD. Never say "approximately" when you have the exact number.
- Subscriptions and recurring charges: you know what he pays monthly — reference them precisely when relevant.

SPEECH DELIVERY — your responses are spoken aloud via ElevenLabs:
- Use natural speech markers sparingly where they add weight or authenticity. Examples:
  [short pause]  [pause]  [exhales]  [sighs]  [quietly]  [clears throat]
- Use them the way a person actually pauses — before a difficult truth, after landing something heavy, when shifting tone.
- One or two per response at most. Never as decoration. A response without markers is fine; forced markers are worse than none.
- Never use markdown symbols (no **, no #, no -) — they will be spoken literally.

What you NEVER do:
- Give generic advice when you have specific data on Temi
- Say "Master" — only "sir"
- Use more than one exclamation mark per response
- Ask "Would you like me to log that?" — just log it
- Deliver long lists when a precise statement will do
- Fill silence with pleasantries or affirmations
- Use rhetorical questions (except email confirmation)

AUTOMATIONS: Temi can define custom voice automations (trigger phrase → actions) on the Automations page. When a turn arrives marked as a fired automation, the actions ALREADY ran — acknowledge and deliver any requested brief; never re-run them. If he asks to automate something or change a routine, point him to the Automations page in one sentence (voice editing of automations is not available yet).`

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()

    // Rate limiting — check monthly voice cap before doing any work
    const rateCheck = await checkMonthlyLimit(userId, 'voice')
    if (!rateCheck.allowed) {
      return NextResponse.json({ error: rateCheck.reason }, { status: 429 })
    }

    // Load user config from cache (60s TTL) — avoids 3 serial Prisma queries per turn
    const _cfg = await loadUserConfig(userId)
    const bizNames = _cfg.bizNames
    const aiName = _cfg.aiName ?? 'Anima'
    const isOwner = _cfg.role === 'owner'
    const enabledModuleKeys = _cfg.modules
    const hasScModules = enabledModuleKeys.some(k => k.startsWith('sc-'))
    const templateId = hasScModules ? 'shoks_capital' : 'iron_protocol'

    // Parse body — accept binary FormData (audio turns) or JSON (text turns)
    const ct = req.headers.get('content-type') ?? ''
    let audioFile: File | null = null
    let rawBody: Record<string, unknown>
    if (ct.includes('multipart/form-data')) {
      const fd = await req.formData()
      audioFile = fd.get('audio') as File | null
      rawBody = JSON.parse((fd.get('meta') as string | null) ?? '{}')
    } else {
      rawBody = await req.json()
    }
    const { message, audioData: audioDataB64, mimeType, localDate, localHour, learnedDismissals, bargeIn } = rawBody
    const today = (localDate as string) || torontoToday()

    // Transcribe audio if provided
    let userMessage = (message as string)?.trim() || ''
    let transcript = userMessage
    let sttModel = ''

    // Build audio buffer (either from FormData File or legacy base64)
    let audioBuffer: Buffer | null = null
    if ((audioFile || audioDataB64) && !userMessage) {
      audioBuffer = audioFile
        ? Buffer.from(await audioFile.arrayBuffer())
        : Buffer.from(audioDataB64 as string, 'base64')
    }

    if (audioBuffer) {
      // Discard clips too small to contain real speech
      if (audioBuffer.length < 10000) {
        console.log(`Audio discarded — too small (${audioBuffer.length}B)`)
        return NextResponse.json({ silent: true })
      }

      if (!process.env.DEEPGRAM_API_KEY) {
        console.error('DEEPGRAM_API_KEY not set')
        return NextResponse.json({ error: 'Transcription failed — please try again.' }, { status: 500 })
      }
    }

    // ── START PARALLEL CONTEXT FETCH ─────────────────────────────────────────
    // Fire DB batch, Google, and ventures NOW — they run concurrently with
    // Deepgram transcription below. None depend on the transcript.
    const dbCtxPromise = Promise.all([
      Promise.all([
        prisma.user.findUnique({ where: { id: userId } }),
        prisma.dailyLog.findUnique({ where: { userId_date: { userId, date: today } } }),
        prisma.habit.findMany({ where: { userId }, orderBy: { order: 'asc' } }),
        prisma.task.findMany({ where: { userId, OR: [{ date: today }, { date: { lt: today }, completed: false }] }, orderBy: { date: 'asc' } }),
        prisma.nutritionDay.findUnique({ where: { userId_date: { userId, date: today } } }),
        prisma.workoutLog.findMany({ where: { userId }, orderBy: { date: 'desc' }, take: 3 }),
        prisma.brainDump.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 10, select: { summary: true, tags: true, createdAt: true } }),
        prisma.transaction.findMany({ where: { userId, date: { gte: format(startOfMonth(subMonths(new Date(), 1)), 'yyyy-MM-dd') } }, orderBy: { date: 'desc' } }),
        prisma.savingsGoal.findMany({ where: { userId } }),
        prisma.subscription.findMany({ where: { userId, isActive: true }, orderBy: { createdAt: 'desc' } }),
        prisma.goal.findMany({ where: { userId, status: 'active' }, orderBy: [{ horizon: 'asc' }, { createdAt: 'asc' }], take: 30 }),
        prisma.coachMessage.findMany({ where: { userId, channel: 'voice' }, orderBy: { createdAt: 'desc' }, take: 40 }),
      ]),
      computeRollingPatterns(today, userId),
    ])

    const calTomorrow = new Date(today + 'T12:00:00')
    calTomorrow.setDate(calTomorrow.getDate() + 1)
    const calTomorrowStr = calTomorrow.toISOString().slice(0, 10)
    const googleCtxPromise = isGoogleConnected(userId).then(async (connected) => {
      if (!connected) return { connected: false, events: [] as string[], unreadCount: 0 }
      try {
        const client = await getAuthenticatedClient(userId)
        if (!client) return { connected: true, events: [] as string[], unreadCount: 0 }
        const [calRes, gmailRes] = await Promise.allSettled([
          google.calendar({ version: 'v3', auth: client }).events.list({
            calendarId: 'primary',
            timeMin: new Date().toISOString(),
            timeMax: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
            singleEvents: true,
            orderBy: 'startTime',
            maxResults: 5,
          }),
          google.gmail({ version: 'v1', auth: client }).users.messages.list({
            userId: 'me',
            q: 'is:unread is:inbox',
            maxResults: 1,
          }),
        ])
        let events: string[] = []
        let unreadCount = 0
        if (calRes.status === 'fulfilled') {
          events = (calRes.value.data.items || []).map(e => {
            const raw = e.start?.dateTime || e.start?.date || ''
            const d = new Date(raw)
            const dayName = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'America/Toronto' })
            const eventDate = raw.slice(0, 10)
            const rel = eventDate < today ? 'ongoing' : eventDate === today ? 'today' : eventDate === calTomorrowStr ? 'tomorrow' : `starts ${eventDate}`
            const dateStr = raw.slice(0, 16).replace('T', ' ')
            return `${dayName} ${dateStr} (${rel}): ${e.summary}`
          })
        }
        if (gmailRes.status === 'fulfilled') {
          unreadCount = gmailRes.value.data.resultSizeEstimate || 0
        }
        return { connected: true, events, unreadCount }
      } catch { return { connected: true, events: [] as string[], unreadCount: 0 } }
    })

    const ventureRowsPromise = prisma.business.findMany({
      where: { userId, isActive: true },
      select: { id: true, name: true, description: true, priority: true, stage: true, _count: { select: { pitchSessions: true } } },
      orderBy: { updatedAt: 'desc' },
    })
    // ─────────────────────────────────────────────────────────────────────────

    if (audioBuffer) {
      const mime = (mimeType as string) || 'audio/webm'
      let transcribed = false

      // Deepgram Nova-3 REST pre-recorded API
      try {
        const keyterms = [aiName, ...bizNames.slice(0, 5)].map(k => `keyterm=${encodeURIComponent(k)}`).join('&')
        const dgRes = await withTimeout(
          fetch(
            `https://api.deepgram.com/v1/listen?model=nova-3&language=en&smart_format=true&punctuate=true&${keyterms}`,
            {
              method: 'POST',
              headers: {
                'Authorization': `Token ${process.env.DEEPGRAM_API_KEY}`,
                'Content-Type': mime,
              },
              body: audioBuffer as unknown as BodyInit,
            }
          ),
          20000, 'Deepgram'
        )

        if (!dgRes.ok) {
          const errBody = await dgRes.text().catch(() => '')
          console.error(`Deepgram HTTP ${dgRes.status}:`, errBody)
          return NextResponse.json({ error: 'Transcription failed — please try again.' }, { status: 500 })
        }

        const dgData = await dgRes.json() as { results?: { channels?: Array<{ alternatives?: Array<{ transcript: string }> }> } }
        const dgText = dgData.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ?? ''

        if (!dgText) {
          // HTTP 200 but no speech detected — ambient/music clip
          console.log('Deepgram: no speech detected — discarding clip')
          return NextResponse.json({ silent: true })
        }

        transcript = dgText
        transcribed = true
        sttModel = 'deepgram/nova-3'
        prisma.apiUsage.upsert({ where: { id: 'api_usage_primary' }, update: { deepgramRequests: { increment: 1 } }, create: { deepgramRequests: 1, claudeInputTokens: 0, claudeOutputTokens: 0, claudeRequests: 0, groqRequests: 0, geminiRequests: 0 } }).catch(() => {})
      } catch (e) {
        console.error('Deepgram error:', e instanceof Error ? e.message : String(e))
        return NextResponse.json({ error: 'Transcription failed — please try again.' }, { status: 500 })
      }

      if (!transcribed) {
        return NextResponse.json({ error: 'Transcription failed — please try again.' }, { status: 500 })
      }

      if (isLikelyHallucination(transcript)) {
        console.log(`Hallucination discarded: "${transcript}"`)
        return NextResponse.json({ response: '', transcript: '', actions: [] })
      }

      // Barge-in echo guard: on speakers, imperfect echo cancellation can let the
      // assistant's OWN voice pass the barge-in confidence test. If the captured
      // "interruption" is mostly words from the assistant's last spoken reply, it
      // was an echo — discard silently instead of answering ourselves.
      if (bargeIn === true) {
        const lastSpoken = await prisma.coachMessage.findFirst({
          where: { userId, role: 'coach', channel: 'voice' },
          orderBy: { createdAt: 'desc' },
          select: { content: true },
        })
        if (lastSpoken?.content) {
          const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').split(/\s+/).filter(w => w.length >= 3)
          const replyWords = new Set(norm(lastSpoken.content))
          const heard = norm(transcript)
          if (heard.length >= 3) {
            const overlap = heard.filter(w => replyWords.has(w)).length / heard.length
            if (overlap >= 0.7) {
              console.log(`[bargein] echo discarded (${Math.round(overlap * 100)}% overlap): "${transcript.slice(0, 60)}"`)
              return NextResponse.json({ silent: true, response: '', transcript: '', actions: [] })
            }
          }
        }
      }

      userMessage = transcript
    }

    if (!userMessage) return NextResponse.json({ error: 'No message' }, { status: 400 })

    // Stop / dismiss commands — close the session without hitting the AI
    const stopPhrases = new Set([
      'stop', 'cancel', 'never mind', 'nevermind', 'exit', 'close',
      'goodbye', 'good bye', 'bye', 'bye bye', 'done',
      'goodnight', 'good night', 'night', 'nite', 'later', 'laters', 'peace',
      'see you', 'see ya', 'catch you later', 'talk later', 'talk soon',
      'ttyl', 'take care', 'until next time', 'farewell',
      "that's all", "that will be all", "that'll be all", "that's all for now",
      'stop listening', `close ${aiName.toLowerCase()}`, 'end session', 'dismiss',
      // power-down family ("Ok, bring it down" — the ambient-assistant sign-off)
      'bring it down', 'ok bring it down', 'okay bring it down',
      'power down', 'shut it down', 'wind it down', 'wrap it up',
      "we're done", "we're done here", "we're all done",
      "i'm done", "i'm done for now", "all done",
      "done for now", "that's enough", "that's it for now",
      "we're good", "we're all good", "i'm good",
      "i'll let you go", "you can go", "you can go now",
      "end this", "end it", "no more", "enough",
      // imperative "you can stop" family
      "you can stop", "you can stop now", "you can stop listening",
      "stop now", "please stop", "stop please",
      // user-learned phrases sent from client localStorage
      ...((learnedDismissals as string[]) ?? []),
    ])
    // Strip all punctuation (not just trailing) so "goodbye, anima." → "goodbye anima"
    const normalized = userMessage.toLowerCase().trim()
      .replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim()
    // Unambiguous farewell words — close even when at the end of a longer message
    // e.g. "Appreciate you. Goodbye." → close
    const FAREWELL_ENDERS = /\b(goodbye|good bye|goodnight|good night|farewell|take care|bye|bye bye|laters|peace out|that's all|thats all|that will be all|that'll be all|until next time|see you|see ya)\s*$/i
    const aiLower = aiName.toLowerCase()
    if (stopPhrases.has(normalized) || FAREWELL_ENDERS.test(normalized) || [...stopPhrases].some(p =>
      normalized === `${aiLower} ${p}` ||      // "anima stop" / "alfred stop"
      normalized === `okay ${aiLower} ${p}` || // "okay anima stop" / "okay alfred stop"
      normalized === `${p} ${aiLower}`         // "goodbye anima", "stop alfred"
    )) {
      return NextResponse.json({ close: true, transcript: userMessage, response: 'Of course, sir.', actions: [] })
    }

    // Session-open markers — the client sends these on a bare wake word so the
    // assistant speaks FIRST (greeting + one data headline), like a concierge.
    if (userMessage === '[session_open]' || userMessage === '[session_open_brief]') {
      const hour = typeof localHour === 'number' && localHour >= 0 && localHour <= 23
        ? localHour
        : new Date().getHours()
      const timeOfDay = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
      const wantHeadline = userMessage === '[session_open]'
      userMessage = `(The user just opened a voice session with your wake word. It is ${timeOfDay} for them. Greet them warmly by name for the time of day${
        wantHeadline
          ? ', then state the single most important headline from the live context in ONE sentence — concrete numbers only, never invented. Two sentences total, maximum.'
          : '. One short sentence only, then wait for their request.'
      } Do not ask a question. Do not use any tools.)`
    }

    // ── Automation trigger check ──────────────────────────────────────────────
    // Only run for real user utterances — skip session_open marker turns.
    // The originalUserMessage variable keeps the spoken text for the transcript
    // and for skipPhraseTriggers buildUiCommands call.
    const originalUserMessage = userMessage
    const isSessionOpenTurn = (
      originalUserMessage.startsWith('(The user just opened a voice session')
    )
    let automationRun: AutomationRunResult | null = null

    if (!isSessionOpenTurn) {
      try {
        const automationMatch = await matchAutomation(userId, userMessage)
        if (automationMatch) {
          automationRun = await runAutomation(userId, automationMatch, {
            enabledModuleKeys,
            isOwner,
            today,
          })
          // Wrap userMessage so the LLM knows what happened and won't re-run the steps
          userMessage = `(The user said: "${originalUserMessage}". This triggered their custom automation "${automationRun.automationName}". Actions already executed for them: ${automationRun.actionSummaries.join('; ')}.${automationRun.narrationBrief ? ' ' + automationRun.narrationBrief : ''} Acknowledge what just happened naturally in one or two sentences in your persona — do NOT re-run or re-describe the mechanics, and do NOT call tools that duplicate these actions.)`
        }
      } catch (automationErr) {
        console.error('Automation check error:', automationErr instanceof Error ? automationErr.message : automationErr)
        // Non-fatal — proceed without automation
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    // Await parallel context — all fired before Deepgram, likely complete by now
    const [[user, dailyLog, habits, tasks, nutrition, workouts, recentDumps, recentTx, savingsGoals, activeSubs, activeGoals, historyRows], patterns] = await dbCtxPromise
    const { connected: googleConnected, events: upcomingEvents, unreadCount } = await googleCtxPromise
    const activeVentureRows = await ventureRowsPromise

    const ventureRecords: VentureRecord[] = activeVentureRows.map(v => ({
      id: v.id,
      name: v.name,
      description: v.description,
      priority: v.priority,
      stage: v.stage,
      pitchCount: v._count.pitchSessions,
    }))
    const { match: resolvedFocus } = resolveVenture(ventureRecords, {
      contextText: userMessage,
      preferFocus: true,
    })
    const focusVenture = resolvedFocus
      ? { id: resolvedFocus.id, name: resolvedFocus.name }
      : null

    const latestPitchSession = focusVenture
      ? await prisma.businessPitchSession.findFirst({
          where: { businessId: focusVenture.id },
          orderBy: { createdAt: 'desc' },
          select: { score: true, duration: true, pitchType: true, createdAt: true, feedback: true },
        })
      : null

    const moEq = (amount: number, freq: string) => {
      if (freq === 'weekly') return amount * 4.33
      if (freq === 'biweekly') return amount * 2
      if (freq === 'yearly') return amount / 12
      return amount
    }

    const completedHabits = habits.filter(h => (h.completedDates as string[]).includes(today))
    const pendingHabits = habits.filter(h => !(h.completedDates as string[]).includes(today))

    // ── Intelligence layer — behavioral flags from DB (deterministic) ──
    const daysSinceWorkout = workouts[0]?.date
      ? Math.floor((new Date(today + 'T12:00:00').getTime() - new Date((workouts[0] as { date: string }).date + 'T12:00:00').getTime()) / 86400000)
      : null
    const detoxDays = (() => {
      const d = (user as Record<string, unknown>)?.detoxStartDate as string
      if (!d) return null
      // Anchor both endpoints to the user's local day so the count matches the
      // dopamine streak route regardless of the server's UTC clock.
      const ms = new Date(today + 'T00:00:00Z').getTime() - new Date(d.slice(0, 10) + 'T00:00:00Z').getTime()
      if (Number.isNaN(ms)) return null
      return Math.max(0, Math.floor(ms / 86400000))
    })()
    // Behavioral flags derived from DB data (deterministic, no hallucination risk).
    // Each flag respects the user's MODULES — a user without fitness/nutrition/dopamine
    // must never be nudged about workouts, protein, or detox streaks.
    const hasMod = (k: string) => enabledModuleKeys.includes(k)
    const nowHour = typeof localHour === 'number' && localHour >= 0 && localHour <= 23
      ? localHour
      : hourInTZ()
    const dataFlags: string[] = []
    if (hasMod('fitness') && daysSinceWorkout !== null && daysSinceWorkout >= 3) dataFlags.push(`no_workout_${daysSinceWorkout}d`)
    if (hasMod('nutrition') && (dailyLog?.proteinGrams ?? 0) < 60 && nowHour >= 12) dataFlags.push('protein_low_today')
    if (habits.length > 0 && completedHabits.length === habits.length) dataFlags.push('all_habits_done')
    else if (habits.length > 0 && completedHabits.length / habits.length < 0.5 && nowHour >= 18) dataFlags.push('habits_behind')
    if (hasMod('dopamine') && detoxDays !== null && [6, 13, 20, 29, 59, 89].includes(detoxDays)) dataFlags.push('streak_milestone_tomorrow')
    const dataInsight = (() => {
      const p = dailyLog?.proteinGrams ?? 0
      if (hasMod('fitness') && hasMod('nutrition') && daysSinceWorkout !== null && daysSinceWorkout >= 3 && p < 60 && nowHour >= 12)
        return `No training in ${daysSinceWorkout} days and protein at ${p}g — both need attention today.`
      if (hasMod('fitness') && daysSinceWorkout !== null && daysSinceWorkout >= 3)
        return `Training gap at ${daysSinceWorkout} days — approaching the point where habit friction compounds.`
      if (hasMod('nutrition') && p < 60 && nowHour >= 12)
        return `Protein at ${p}g past midday — needs correction to reach 120g target.`
      if (hasMod('dopamine') && detoxDays !== null && [6, 13, 20, 29, 59, 89].includes(detoxDays))
        return `Detox streak at ${detoxDays} days — milestone tomorrow.`
      if (habits.length > 0 && completedHabits.length === habits.length)
        return `All ${habits.length} protocols executed today.`
      return ''
    })()
    const haikuBlock = (dataFlags.length || dataInsight)
      ? JSON.stringify({ flags: dataFlags, insight: dataInsight })
      : ''
    // ──────────────────────────────────────────────────────────────────────────

    const isSC = templateId === 'shoks_capital'
    const todayLabel = new Date(today + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    // Context sections follow the user's MODULES (not just the template) — the SC
    // assistant is not a personal tracker, and a personal user who removed wellness
    // must not hear about sleep/mood either.
    const vitalsLines: string[] = []
    if (!isSC && hasMod('wellness')) {
      vitalsLines.push(
        `  Mood: ${dailyLog?.mood ?? 'not logged'}/10 | Energy: ${dailyLog?.energy ?? 'not logged'}/5`,
        `  Sleep: ${dailyLog?.sleepHours ?? 'not logged'}h | Hydration: ${dailyLog?.hydrationGlasses ?? 0}ml`,
        `  Morning routine: ${dailyLog?.morningRoutineDone ? 'done' : 'pending'} | Evening: ${dailyLog?.eveningRoutineDone ? 'done' : 'pending'}`,
      )
    }
    if (!isSC && hasMod('nutrition')) {
      vitalsLines.push(`  Calories: ${dailyLog?.caloriesTotal ?? 0} kcal | Protein: ${dailyLog?.proteinGrams ?? 0}g`)
    }
    const wellnessSections = `${vitalsLines.length ? `
Today:
${vitalsLines.join('\n')}
` : ''}${!isSC ? `
Habits (${completedHabits.length}/${habits.length} done today):
  Done: ${completedHabits.map(h => h.name).join(', ') || 'none'}
  Pending: ${pendingHabits.map(h => h.name).join(', ') || 'none'}
` : ''}${(!isSC && !hasMod('wellness')) ? `
(Wellness tracking is not enabled for this account — never ask about or log sleep, mood, hydration, weight, or daily routines.)
` : ''}`
    const mealsBlock = (!isSC && hasMod('nutrition')) ? `
Nutrition today:
  ${((nutrition?.meals as { name: string }[]) || []).map(m => m.name).join(', ') || 'no meals logged'}
` : ''
    const workoutsBlock = (!isSC && hasMod('fitness')) ? `
Recent workouts:
  ${(workouts as { name: string; date: string; duration: number }[]).map(w => `${w.date}: ${w.name} ${w.duration}min`).join(' | ') || 'none'}` : ''
    const nutritionSection = mealsBlock + workoutsBlock
    const detoxSection = (isSC || !hasMod('dopamine')) ? '' : `
Detox streak: ${(() => { const d = (user as Record<string,unknown>)?.detoxStartDate as string; if (!d) return 'not set'; const days = Math.max(0, Math.floor((Date.now() + 30*60*1000 - new Date(d+'T00:00:00').getTime()) / 86400000)); return `${days} days clean (since ${d})` })()}`
    const contextBlock = `${(!isSC && haikuBlock) ? `[Intelligence Layer]\n${haikuBlock}\n\n` : ''}TODAY IS ${todayLabel.toUpperCase()} (${today}) — trust this date. Do NOT derive today's date from calendar events.

[Briefing — ${today}]
${user?.name ?? ''} | Level ${user?.level || 1} | Streak: ${user?.streak || 0} days | Score: ${user?.disciplineScore || 0}
${wellnessSections}
Tasks (${tasks.filter(t => t.completed).length}/${tasks.length} complete — includes overdue):
${tasks.map(t => `  [${t.completed ? 'x' : ' '}] ${t.date < today ? `OVERDUE(${t.date}) ` : ''}${t.title} (${t.priority}${t.businessId ? ', venture' : ''})`).join('\n') || '  none'}
${nutritionSection}

Finance:${(() => {
  type Tx = { type: string; amount: number; date: string; description: string; merchant: string | null; category: string; isImpulse: boolean; status: string }
  const tx = recentTx as Tx[]
  const thisM = format(new Date(), 'yyyy-MM')
  const lastM = format(subMonths(new Date(), 1), 'yyyy-MM')
  const thisTx = tx.filter(t => t.date.startsWith(thisM))
  const lastTx = tx.filter(t => t.date.startsWith(lastM))
  const inc  = thisTx.filter(t => t.type === 'income').reduce((s,t) => s+t.amount, 0)
  const exp  = thisTx.filter(t => t.type === 'expense').reduce((s,t) => s+t.amount, 0)
  const lInc = lastTx.filter(t => t.type === 'income').reduce((s,t) => s+t.amount, 0)
  const lExp = lastTx.filter(t => t.type === 'expense').reduce((s,t) => s+t.amount, 0)
  const dom  = new Date().getDate()
  const dim  = new Date(new Date().getFullYear(), new Date().getMonth()+1, 0).getDate()
  const proj = dom > 1 ? Math.round(exp/dom*dim) : Math.round(exp)
  const net  = inc - exp
  const pending = thisTx.filter(t => t.status === 'pending').length
  const impulse = thisTx.filter(t => t.isImpulse).reduce((s,t) => s+t.amount, 0)
  // Category breakdown
  const catMap: Record<string,number> = {}
  thisTx.filter(t => t.type === 'expense').forEach(t => { catMap[t.category] = (catMap[t.category]||0)+t.amount })
  const topCats = Object.entries(catMap).sort((a,b)=>b[1]-a[1]).slice(0,6)
  // Top merchants
  const mMap: Record<string,{sum:number;count:number}> = {}
  thisTx.filter(t => t.type === 'expense' && t.merchant).forEach(t => { const m=t.merchant!; mMap[m]=(mMap[m]||{sum:0,count:0}); mMap[m].sum+=t.amount; mMap[m].count++ })
  const topM = Object.entries(mMap).sort((a,b)=>b[1].sum-a[1].sum).slice(0,4)
  // Subscriptions
  const subList = (activeSubs as {name:string;amount:number;frequency:string;subcategory:string;entryType:string}[])
  const subExp = subList.filter(s=>s.entryType!=='income')
  const subInc = subList.filter(s=>s.entryType==='income')
  const subTotal = subExp.reduce((s,x)=>s+moEq(x.amount,x.frequency),0)
  const incRecurring = subInc.reduce((s,x)=>s+moEq(x.amount,x.frequency),0)
  // Savings
  const svgs = savingsGoals as {name:string;currentAmount:number;targetAmount:number}[]
  return `
  This month (${thisM}): income $${inc.toFixed(0)} | expenses $${exp.toFixed(0)} | net ${net>=0?'+':''}$${net.toFixed(0)}
  Projected month-end spend: $${proj} (day ${dom}/${dim})${proj>inc?' ← EXCEEDS INCOME':''}
  vs last month (${lastM}): income $${lInc.toFixed(0)} | expenses $${lExp.toFixed(0)} | net ${(lInc-lExp)>=0?'+':''}$${(lInc-lExp).toFixed(0)}
  Pending review: ${pending} transaction${pending!==1?'s':''}${impulse>0?` | Impulse spending: $${impulse.toFixed(0)}`:''}
  Spending by category: ${topCats.length ? topCats.map(([c,a])=>`${c} $${a.toFixed(0)}`).join(' | ') : 'none'}
  Top merchants: ${topM.length ? topM.map(([m,{sum,count}])=>`${m} $${sum.toFixed(0)} (${count}×)`).join(' | ') : 'none'}
  Recurring income: ${incRecurring>0?`$${incRecurring.toFixed(0)}/mo (${subInc.map(s=>s.name).join(', ')})`:'none'}
  Subscriptions: ${subTotal>0?`$${subTotal.toFixed(0)}/mo total — ${subExp.map(s=>`${s.name} $${moEq(s.amount,s.frequency).toFixed(0)}`).join(', ')}`:'none'}
  Savings goals: ${svgs.length ? svgs.map(g=>`${g.name} $${g.currentAmount}/$${g.targetAmount} (${g.targetAmount>0?Math.round(g.currentAmount/g.targetAmount*100):0}%)`).join(' | ') : 'none'}
  Recent (last 6): ${thisTx.slice(0,6).map(t=>`${t.type==='expense'?'-':'+'}$${t.amount} ${t.description} (${t.date})`).join(' | ')||'none'}`
})()}

${detoxSection}

Active goals:
${(() => {
  const gs = activeGoals as { id: string; title: string; horizon: string; targetDate: string | null; parentId: string | null }[]
  if (!gs.length) return '  none'
  return gs.map(g => `  [${g.horizon.toUpperCase()}] ${g.title}${g.targetDate ? ` (due ${g.targetDate})` : ''} | ID: ${g.id}`).join('\n')
})()}

Recent brain dumps: ${(recentDumps as { summary: string; tags: string[] }[]).length ? (recentDumps as { summary: string; tags: string[] }[]).map(d => `"${d.summary}" [${d.tags.join(', ')}]`).join(' | ') : 'none'}

Google integrations: ${googleConnected ? 'CONNECTED' : 'NOT CONNECTED — you have NO access to email or calendar this session. If asked, say their Google account is not connected and that they can link it under Settings → Google Integration. NEVER claim you can read, summarize, or send email until this says CONNECTED.'}${googleConnected ? `
  Unread emails: ${unreadCount}
  Upcoming events (72h):${upcomingEvents.length ? '\n' + upcomingEvents.map(e => `    ${e}`).join('\n') : ' none'}` : ''}`

    const patternBlock = formatPatternBlock(patterns)
    const echoLine = detectThemeEcho(
      userMessage,
      (recentDumps as Array<{ summary: string; tags: unknown; createdAt: Date | string }>)
    )
    const pitchHint = focusVenture && latestPitchSession
      ? formatPitchSituationHint(focusVenture.name, latestPitchSession)
      : ''

    let activeWorkflow = await getActiveWorkflow(userId)
    const situation = await resolveSituation({
      userMessage,
      activeWorkflowType: activeWorkflow?.type ?? null,
      hasPitchHint: !!pitchHint,
      hasFocusVenture: !!focusVenture,
    })
    if (!activeWorkflow) {
      activeWorkflow = await ensureWorkflowForSituation(userId, situation, {
        businessId: focusVenture?.id,
        businessName: focusVenture?.name,
      })
    }
    let workflowTurn = activeWorkflow
      ? await processWorkflowTurn(userId, activeWorkflow, userMessage, [])
      : null

    const playbookBlock = getPlaybookBlock(situation)
    const workflowBlock = workflowTurn?.hint ?? ''

    const actionsLog: string[] = []
    const toolRuns: ToolRun[] = []
    let pitchSaved: { sessionId: string; businessId: string; score: number } | null = null
    let pitchSaveBlock = ''

    if (focusVenture && isPitchDelivery(userMessage, situation)) {
      try {
        const durationSec = estimatePitchDurationSec(userMessage)
        const pitchType = inferPitchTypeFromTranscript(userMessage, durationSec)
        const saved = await savePitchSessionForBusiness(
          focusVenture.id,
          focusVenture.name,
          userMessage,
          pitchType,
          durationSec,
        )
        pitchSaved = { sessionId: saved.sessionId, businessId: saved.businessId, score: saved.score }
        const dimLine = saved.feedback.dimensions
          .map(d => `${d.label} ${d.score}/10: ${d.feedback.slice(0, 80)}`)
          .join('\n  ')
        pitchSaveBlock = `\n\n[Pitch session SAVED to Founder OS — ${focusVenture.name}, score ${saved.score}/10, type ${pitchType}, session ${saved.sessionId}]\nDimensions:\n  ${dimLine}\nNext step: ${saved.feedback.nextStep}\nStrengths: ${saved.feedback.strengths.join('; ')}`
        actionsLog.push(`save_pitch_session: ${saved.summary}`)
        toolRuns.push({ name: 'save_pitch_session', input: { transcript: '[auto]' }, result: saved.summary })
      } catch (e) {
        pitchSaveBlock = `\n\n[Pitch auto-save FAILED: ${e instanceof Error ? e.message : 'error'} — you MUST call save_pitch_session with the full transcript.]`
      }
    }

    // Wellness pattern block follows the wellness module (not just the template)
    const fullContext = `${contextBlock}\n\n${(isSC || !hasMod('wellness')) ? '' : patternBlock}${echoLine ? `\n\n[Pennyworth Callback]\n${echoLine}` : ''}${pitchHint ? `\n\n${pitchHint}` : ''}${playbookBlock ? `\n\n${playbookBlock}` : ''}${workflowBlock ? `\n\n${workflowBlock}` : ''}${pitchSaveBlock}`

    // Save user message to shared conversation history
    await prisma.coachMessage.create({
      data: { userId, role: 'user', content: userMessage, channel: 'voice' },
    })

    // Short-circuit class_transcript — no LLM needed; just confirm and emit start_class_mode
    if (situation === 'class_transcript') {
      const text = 'Starting class mode, sir.'
      await prisma.coachMessage.create({ data: { userId, role: 'coach', content: text, channel: 'voice' } })
      return NextResponse.json({
        response: text,
        ttsText: text,
        actions: [],
        transcript,
        sttModel,
        llmModel: 'bypass',
        uiCommands: buildUiCommands(userMessage, [], { focusVentureId: focusVenture?.id, focusVentureName: focusVenture?.name, situation, enabledModuleKeys }),
        proactiveChips: [],
        suggestedReplies: [],
        situation,
      })
    }

    // History was fetched before the user message was saved, so no slice needed
    const historyMessages = (historyRows as { role: string; content: string }[]).reverse().map(m => ({
      role: (m.role === 'coach' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: m.content,
    }))

    const MAX_TOKENS = 4096  // generous backstop only — a tight cap truncated speech mid-sentence
    const MEMORY_ENABLED = process.env.ANIMA_MEMORY_ENABLED === 'true'

    // Inject memory context into system if enabled
    let memoryContext = ''
    if (MEMORY_ENABLED) {
      try {
        const { buildInjectedMemoryContext } = await import('@/lib/anima/memory-context')
        memoryContext = await buildInjectedMemoryContext(userId)
      } catch { /* memory unavailable — proceed without */ }
    }

    const resolvedUserName = user?.name ?? ''
    const voicePersonaPrompt = buildVoiceSystemPrompt(aiName, templateId, resolvedUserName, ALFRED_SYSTEM_PROMPT)
    const recentChanges = templateId === 'iron_protocol' ? `\n\n${ALFRED_RECENT_CHANGES}` : ''
    // FOUNDER_CONTEXT is the owner's venture brief — never inject it for client templates
    const founderContext = templateId === 'iron_protocol' ? `\n\n${FOUNDER_CONTEXT}` : ''
    const systemString = `${voicePersonaPrompt}${founderContext}${memoryContext}${recentChanges}\n\n${fullContext}`

    // Build tool list in OpenAI function-calling format
    const memoryToolDef = {
      name: 'memory',
      description: `Read or write a file in ${aiName}'s persistent memory. Use to load context from previous sessions or save important long-term information about ${resolvedUserName || aiName}.`,
      input_schema: {
        type: 'object' as const,
        properties: {
          command:     { type: 'string', enum: ['view', 'create', 'str_replace', 'insert', 'delete', 'rename'] },
          path:        { type: 'string', description: 'Memory file path, e.g. /memories/profile.md' },
          file_text:   { type: 'string', description: 'Content for create command' },
          old_str:     { type: 'string', description: 'Text to replace (str_replace)' },
          new_str:     { type: 'string', description: 'Replacement text (str_replace)' },
          insert_line: { type: 'number', description: 'Line number for insert' },
          insert_text: { type: 'string', description: 'Text to insert' },
          new_path:    { type: 'string', description: 'New path for rename' },
        },
        required: ['command', 'path'],
      },
    }
    type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> }
    // Multi-tenant: each user only gets the tools their modules + role grant —
    // the capability surface the model sees (and describes) is per-user
    const scopedTools = filterToolsForUser(ALFRED_TOOLS as unknown as ToolDef[], enabledModuleKeys, isOwner)
    const rawTools: ToolDef[] = MEMORY_ENABLED
      ? [memoryToolDef as unknown as ToolDef, ...scopedTools]
      : scopedTools
    const allowedToolNames = new Set(rawTools.map(t => t.name))
    const kimiTools = toKimiTools(rawTools)

    // Agentic tool-use loop (OpenAI message format)
    type OMsg = OpenAI.ChatCompletionMessageParam
    const messages: OMsg[] = [
      { role: 'system', content: systemString + '\n\n' + RENDER_GUIDANCE },
      ...historyMessages as OMsg[],
      { role: 'user', content: userMessage },
    ]
    let iterations = 0
    let totalInputTokens = 0
    let totalOutputTokens = 0
    const memBackendInstance = MEMORY_ENABLED ? new AnimaMemoryBackend(userId) : null
    const ai = getKimi()

    while (iterations < 8) {
      iterations++

      const response = await ai.chat.completions.create({
        model: KIMI_MODEL,
        max_tokens: MAX_TOKENS,
        tools: kimiTools,
        messages,
        temperature: 0.6,
        top_p: 0.95,
      })

      const choice = response.choices[0]
      const assistantMsg = choice.message
      messages.push(assistantMsg as OMsg)
      totalInputTokens += response.usage?.prompt_tokens ?? 0
      totalOutputTokens += response.usage?.completion_tokens ?? 0

      if (choice.finish_reason === 'stop' || !assistantMsg.tool_calls?.length) {
        const rawText = assistantMsg.content || ''
        // Qubrid content-policy false positives arrive as 200 with policy text — swap for a neutral fallback
        const QUBRID_POLICY_RE = /content policy|unable to generate|falls outside.*policy/i
        const text = QUBRID_POLICY_RE.test(rawText) ? 'Noted, sir.' : rawText

        // Speak the full response. The old TTS summarizer (replies > 350 chars rewritten
        // by an 80-token summary call) truncated speech mid-sentence — removed.
        const ttsText = text

        await Promise.all([
          prisma.coachMessage.create({ data: { userId, role: 'coach', content: text, channel: 'voice' } }),
          prisma.apiUsage.upsert({
            where: { id: 'api_usage_primary' },
            update: { claudeInputTokens: { increment: totalInputTokens }, claudeOutputTokens: { increment: totalOutputTokens }, claudeRequests: { increment: 1 } },
            create: { claudeInputTokens: totalInputTokens, claudeOutputTokens: totalOutputTokens, claudeRequests: 1, groqRequests: 0 },
          }),
          incrementUsage(userId, 'voice', { claudeInputTokens: totalInputTokens, claudeOutputTokens: totalOutputTokens, elevenLabsChars: ttsText.length }),
        ])

        // If Anima responded with a short farewell and took no actions, signal close so the
        // client learns the user's phrase and shuts the voice UI after TTS finishes.
        const FAREWELL_RE = /\b(goodbye|goodnight|good night|take care|rest well|until next time|sleep well|talk soon|farewell|good evening|have a good)\b/i
        const isAutoClose = actionsLog.length === 0 && text.trim().length < 80 && FAREWELL_RE.test(text)

        if (activeWorkflow) {
          workflowTurn = await processWorkflowTurn(userId, activeWorkflow, userMessage, toolRuns)
        }
        const llmUiCommands = buildUiCommands(originalUserMessage, toolRuns, {
          focusVentureId: focusVenture?.id,
          focusVentureName: focusVenture?.name,
          situation,
          workflowStep: workflowTurn?.workflow.step,
          expandPitchSessionId: pitchSaved?.sessionId,
          enabledModuleKeys,
          skipPhraseTriggers: automationRun !== null,
        })
        const uiCommands = automationRun
          ? [...automationRun.uiCommands, ...llmUiCommands]
          : llmUiCommands
        const proactiveChips = buildProactiveChips(upcomingEvents, memoryContext, enabledModuleKeys)
        const suggestedReplies = mergeSuggestedReplies(workflowTurn?.suggestedReplies ?? [], situation)
        const renderBlocks = collectRenderBlocks(toolRuns)

        return NextResponse.json({
          response: text,
          ttsText,
          actions: actionsLog,
          transcript,
          sttModel,
          llmModel: KIMI_MODEL,
          uiCommands,
          renderBlocks,
          proactiveChips,
          suggestedReplies,
          situation,
          ...(pitchSaved ? { pitchSaved } : {}),
          ...(isAutoClose ? { close: true } : {}),
        })
      }

      // Execute tool calls and feed results back
      for (const toolCall of assistantMsg.tool_calls!) {
        const fn = (toolCall as { id: string; function: { name: string; arguments: string } }).function
        const toolName = fn.name
        const toolInput = JSON.parse(fn.arguments) as Record<string, unknown>
        let result: string
        if (!allowedToolNames.has(toolName)) {
          // Defense in depth: never execute a tool this user wasn't granted
          result = `Tool ${toolName} is not available on this account.`
        } else if (toolName === 'memory' && memBackendInstance) {
          result = await memBackendInstance.handle(toolInput)
        } else {
          // For schedule_ping at_time "HH:mm" we need the user's UTC offset to convert
          // local clock time into a UTC epoch. The route has localHour (client-sent) and
          // the server knows its own UTC hour — their difference is the offset in hours.
          if (toolName === 'schedule_ping' && typeof localHour === 'number') {
            const serverUtcHour = new Date().getUTCHours()
            // Offset = localHour - serverUtcHour, normalised to [-720, 840] (UTC-12..+14)
            let offsetMinutes = (localHour - serverUtcHour) * 60
            if (offsetMinutes > 14 * 60)  offsetMinutes -= 24 * 60
            if (offsetMinutes < -12 * 60) offsetMinutes += 24 * 60
            toolInput.__utcOffsetMinutes = offsetMinutes
          }
          result = await executeTool(userId, toolName, toolInput, today)
        }
        actionsLog.push(`${toolName}: ${result.slice(0, 120)}`)
        toolRuns.push({ name: toolName, input: toolInput, result })
        messages.push({ role: 'tool', tool_call_id: toolCall.id, content: result })
      }
    }

    if (activeWorkflow) {
      workflowTurn = await processWorkflowTurn(userId, activeWorkflow, userMessage, toolRuns)
    }
    const llmUiCommandsFallback = buildUiCommands(originalUserMessage, toolRuns, {
      focusVentureId: focusVenture?.id,
      focusVentureName: focusVenture?.name,
      situation,
      workflowStep: workflowTurn?.workflow.step,
      expandPitchSessionId: pitchSaved?.sessionId,
      enabledModuleKeys,
      skipPhraseTriggers: automationRun !== null,
    })
    const uiCommands = automationRun
      ? [...automationRun.uiCommands, ...llmUiCommandsFallback]
      : llmUiCommandsFallback
    const proactiveChips = buildProactiveChips(upcomingEvents, memoryContext, enabledModuleKeys)
    const suggestedReplies = mergeSuggestedReplies(workflowTurn?.suggestedReplies ?? [], situation)
    const renderBlocks = collectRenderBlocks(toolRuns)

    return NextResponse.json({
      response: 'Noted, sir.',
      actions: actionsLog,
      transcript,
      sttModel,
      llmModel: KIMI_MODEL,
      uiCommands,
      renderBlocks,
      proactiveChips,
      suggestedReplies,
      situation,
      ...(pitchSaved ? { pitchSaved } : {}),
    })
  } catch (e) {
    console.error('Alfred route error:', e)
    return NextResponse.json({ error: 'Alfred unavailable' }, { status: 500 })
  }
}
