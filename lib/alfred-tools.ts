/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
import { prisma } from '@/lib/prisma'
import { extractBrainDumpStructure, createBusinessIdeaFromDump } from '@/lib/idea-detector'
import { resolveVenture, findExistingVenture, type VentureRecord } from '@/lib/venture-match'
import { validateRenderBlock } from '@/lib/capabilities/render-blocks'

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
// Internal server-to-server fetches must carry the auth cookie so the middleware passes them through
/**
 * Headers for server-to-server calls into our own API. Signs a real JWT for
 * the acting user so the middleware authenticates the request AS that user —
 * the previous `iron_auth=${SITE_PASSWORD}` legacy cookie failed JWT
 * verification, so internal fetches were redirected to /login and tools got
 * HTML instead of JSON ("Unexpected token '<'").
 */
async function internalHeaders(userId: string, extra?: Record<string, string>): Promise<Record<string, string>> {
  const { signAuthToken } = await import('@/lib/auth')
  const token = await signAuthToken(userId)
  return { Cookie: `iron_auth=${token}`, ...extra }
}

const DAILY_DEFAULTS = {
  mood: 5, energy: 3, sleepHours: 0, sleepQuality: 3,
  hydrationGlasses: 0, proteinGrams: 0, caloriesTotal: 0,
  focusMinutes: 0, morningRoutineDone: false, eveningRoutineDone: false, dayRating: 5,
}

const mkLog = (userId: string, date: string, overrides: Record<string, unknown> = {}) => ({
  userId, date, ...DAILY_DEFAULTS, ...overrides,
})

type BizLite = { id: string; name: string; description?: string | null; priority?: string; stage?: string; pitchCount?: number }

async function loadVentureLite(userId: string): Promise<VentureRecord[]> {
  const rows = await prisma.business.findMany({
    where: { userId, isActive: true },
    select: {
      id: true,
      name: true,
      description: true,
      priority: true,
      stage: true,
      _count: { select: { pitchSessions: true } },
    },
  })
  return rows.map(b => ({
    id: b.id,
    name: b.name,
    description: b.description,
    priority: b.priority,
    stage: b.stage,
    pitchCount: b._count.pitchSessions,
  }))
}

function fuzzyBusiness(businesses: BizLite[], query: string, contextText?: string): { match: BizLite | null; candidates: BizLite[] } {
  const ventures: VentureRecord[] = businesses.map(b => ({
    id: b.id,
    name: b.name,
    description: b.description,
    priority: b.priority,
    stage: b.stage,
    pitchCount: b.pitchCount,
  }))
  const { match, candidates } = resolveVenture(ventures, { query, contextText })
  const toLite = (v: VentureRecord): BizLite => ({ id: v.id, name: v.name, description: v.description, priority: v.priority, stage: v.stage, pitchCount: v.pitchCount })
  return { match: match ? toLite(match) : null, candidates: candidates.map(toLite) }
}

export const ALFRED_TOOLS = [
  {
    name: 'render',
    description: 'Display a structured visual result to the user IN ADDITION to your written reply. Call when the answer is clearer shown than told: a list/table of items, a few key numbers, or a draft message for approval. Prefer this over a long text list. Does not save anything.',
    input_schema: {
      type: 'object' as const,
      properties: {
        type:    { type: 'string', enum: ['table', 'stat_cards', 'draft'], description: 'Which block to show.' },
        title:   { type: 'string', description: 'Optional heading.' },
        columns: { type: 'array', items: { type: 'string' }, description: 'table only: column headers.' },
        rows:    { type: 'array', items: { type: 'array' }, description: 'table only: each row is an array of string/number cells matching columns.' },
        cards:   { type: 'array', items: { type: 'object' }, description: 'stat_cards only: array of { label, value, delta? }.' },
        body:    { type: 'string', description: 'draft only: the drafted message text.' },
      },
      required: ['type'],
    },
  },
  {
    name: 'complete_habit',
    description: 'Mark a habit as completed for today. Use when Temi mentions doing something matching a habit — "made my bed", "worked out", "meditated", "did my morning routine", "went for a walk", "took cold shower".',
    input_schema: {
      type: 'object' as const,
      properties: { habit_name: { type: 'string', description: 'Name or partial name of the habit' } },
      required: ['habit_name'],
    },
  },
  {
    name: 'add_task',
    description: 'Add a new task. If Temi mentions a deadline, date, or time, set add_to_calendar=true to sync it to Google Calendar.',
    input_schema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string' },
        priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
        category: { type: 'string', enum: ['fitness', 'finance', 'mental', 'discipline', 'learning', 'social', 'career', 'health', 'entrepreneurship'] },
        type: { type: 'string', enum: ['daily', 'weekly', 'monthly', 'mission'], description: 'Task cadence. Default: daily.' },
        add_to_calendar: { type: 'boolean', description: 'If true, creates a Google Calendar event (only if Google is connected).' },
        calendar_date: { type: 'string', description: 'YYYY-MM-DD — required if add_to_calendar is true.' },
        calendar_start_time: { type: 'string', description: 'HH:MM — leave empty for all-day event.' },
        calendar_end_time: { type: 'string', description: 'HH:MM — end time for the calendar event.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Topic tags. Standard: goals, finance, health, work, ideas, stress, personal, entrepreneurship. Business name slugs are also valid (auto-added when business_name is set).' },
        business_name: { type: 'string', description: 'If this task clearly belongs to one of Temi\'s ventures (e.g. "for the mobile app", "add to the launch backlog"), set the venture name here to link the task to it. Omit for general/personal tasks. When linked, the task appears in that venture\'s Founder OS tab.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'add_transaction',
    description: 'Log a cash or manual transaction — spending or income not captured by Gmail sync. Use immediately when Temi mentions paying for something, buying something, or receiving money.',
    input_schema: {
      type: 'object' as const,
      properties: {
        description: { type: 'string', description: 'What was bought or the income source (e.g. "coffee", "freelance payment")' },
        amount:      { type: 'number', description: 'Amount in CAD (positive number, no $ sign)' },
        type:        { type: 'string', enum: ['expense', 'income'], description: 'Default: expense' },
        category:    { type: 'string', description: 'E.g. food_delivery, transport, entertainment, fitness, clothing, miscellaneous, other_income. Infer from context.' },
        date:        { type: 'string', description: 'YYYY-MM-DD. Default: today.' },
        is_impulse:  { type: 'boolean', description: 'True if unplanned / impulse buy. Default false.' },
        merchant:    { type: 'string', description: 'Merchant or payee name if known.' },
      },
      required: ['description', 'amount'],
    },
  },
  {
    name: 'complete_task',
    description: "Mark an existing incomplete task as done. Match by partial title.",
    input_schema: {
      type: 'object' as const,
      properties: { task_title: { type: 'string', description: 'Title or partial title' } },
      required: ['task_title'],
    },
  },
  {
    name: 'edit_task',
    description: 'Edit an existing task — change title, priority, category, date, type, description, tags, or business link. Find by partial title. Use for rescheduling, reprioritising, re-linking to a business, or any field update.',
    input_schema: {
      type: 'object' as const,
      properties: {
        task_title:   { type: 'string', description: 'Partial title to find the task (fuzzy match against all incomplete tasks)' },
        task_id:      { type: 'string', description: 'Exact task id — use if known instead of task_title' },
        new_title:    { type: 'string', description: 'New title (omit to keep current)' },
        description:  { type: 'string', description: 'Updated notes/description' },
        priority:     { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
        category:     { type: 'string', enum: ['fitness', 'finance', 'mental', 'discipline', 'learning', 'social', 'career', 'health', 'entrepreneurship'] },
        date:         { type: 'string', description: 'YYYY-MM-DD — reschedule to this date' },
        type:         { type: 'string', enum: ['daily', 'weekly', 'monthly', 'mission'] },
        completed:    { type: 'boolean' },
        business_name: { type: 'string', description: 'Link/relink to this venture. Pass empty string "" to unlink.' },
        tags:         { type: 'array', items: { type: 'string' }, description: 'Replace tags array entirely. Business slug is auto-added when business_name is set.' },
      },
    },
  },
  {
    name: 'log_sleep',
    description: 'Log sleep hours and quality for today.',
    input_schema: {
      type: 'object' as const,
      properties: {
        hours: { type: 'number' },
        quality: { type: 'number', description: '1-5 scale. Default 3.' },
      },
      required: ['hours'],
    },
  },
  {
    name: 'log_meal',
    description: 'Log a meal. Estimate macros from nutritional knowledge if not stated.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' },
        meal_type: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
        calories: { type: 'number' },
        protein: { type: 'number', description: 'Grams' },
        carbs: { type: 'number', description: 'Grams' },
        fat: { type: 'number', description: 'Grams' },
      },
      required: ['name', 'calories', 'protein', 'carbs', 'fat'],
    },
  },
  {
    name: 'log_workout',
    description: 'Log a workout session.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'e.g. "Chest Day", "5K Run", "Upper Body"' },
        duration: { type: 'number', description: 'Minutes' },
        notes: { type: 'string' },
      },
      required: ['name', 'duration'],
    },
  },
  {
    name: 'log_mood',
    description: 'Log mood and/or energy level.',
    input_schema: {
      type: 'object' as const,
      properties: {
        mood: { type: 'number', description: '1-10 scale' },
        energy: { type: 'number', description: '1-5 scale' },
      },
    },
  },
  {
    name: 'log_weight',
    description: 'Log body weight in kg.',
    input_schema: {
      type: 'object' as const,
      properties: { weight_kg: { type: 'number' } },
      required: ['weight_kg'],
    },
  },
  {
    name: 'log_water',
    description: 'Log hydration intake. A glass = 250ml, a bottle = 500ml, a litre = 1000ml.',
    input_schema: {
      type: 'object' as const,
      properties: { ml: { type: 'number' } },
      required: ['ml'],
    },
  },
  {
    name: 'log_finance',
    description: 'Log a financial transaction.',
    input_schema: {
      type: 'object' as const,
      properties: {
        amount: { type: 'number' },
        description: { type: 'string' },
        type: { type: 'string', enum: ['income', 'expense'] },
        category: { type: 'string', enum: ['food', 'entertainment', 'transport', 'health', 'subscriptions', 'other'] },
        is_impulse: { type: 'boolean', description: 'True for unplanned purchases' },
        date: { type: 'string', description: 'YYYY-MM-DD. Defaults to today. Use this for historical entries or subscription billing dates.' },
      },
      required: ['amount', 'description', 'type', 'category'],
    },
  },
  {
    name: 'log_urge',
    description: 'Log a dopamine urge or craving. Default action is "resisted" — only use "relapsed" if Temi explicitly says he gave in.',
    input_schema: {
      type: 'object' as const,
      properties: {
        trigger: { type: 'string' },
        intensity: { type: 'number', description: '1-10 scale' },
        action: { type: 'string', enum: ['resisted', 'delayed', 'relapsed'], description: 'What Temi did. Default: resisted. Only use relapsed if he explicitly says he gave in.' },
      },
      required: ['trigger', 'intensity'],
    },
  },
  {
    name: 'update_daily_log',
    description: 'Correct or update a field in today\'s daily log. Use when Temi says "actually I slept 8 hours not 7", "correct my calories to 1800", "update my protein to 150g", etc.',
    input_schema: {
      type: 'object' as const,
      properties: {
        field: {
          type: 'string',
          enum: ['sleep_hours', 'sleep_quality', 'mood', 'energy', 'hydration_ml', 'protein_grams', 'calories'],
          description: 'Which field to update',
        },
        value: { type: 'number', description: 'The corrected value' },
      },
      required: ['field', 'value'],
    },
  },
  {
    name: 'delete_meal',
    description: 'Remove a meal entry from today\'s nutrition log. Use when Temi says "remove the [meal]" or "delete that [meal] entry".',
    input_schema: {
      type: 'object' as const,
      properties: {
        meal_name: { type: 'string', description: 'Name or partial name of the meal to delete' },
      },
      required: ['meal_name'],
    },
  },
  {
    name: 'get_calendar',
    description: 'Retrieve upcoming Google Calendar events. Use when Temi asks what\'s on his calendar, upcoming schedule, or events this week.',
    input_schema: {
      type: 'object' as const,
      properties: {
        days: { type: 'number', description: 'How many days ahead to look. Default 7.' },
      },
    },
  },
  {
    name: 'add_calendar_event',
    description: 'Add an event to Google Calendar. Use when Temi says "add to my calendar", "schedule", or "put X on my calendar". Always confirm the date and time before adding.',
    input_schema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string' },
        date: { type: 'string', description: 'YYYY-MM-DD format' },
        start_time: { type: 'string', description: 'HH:MM in 24h format. Omit for all-day events.' },
        end_time: { type: 'string', description: 'HH:MM in 24h format. Omit for all-day events.' },
        description: { type: 'string' },
        all_day: { type: 'boolean' },
      },
      required: ['title', 'date'],
    },
  },
  {
    name: 'get_emails',
    description: 'Read recent emails from the Gmail inbox. Use to check, summarize, or find emails. When the user names a PERSON ("email from Tommy"), pass from_name — it fuzzy-matches sender names (nicknames, partial names, STT misspellings) and widens the window automatically; if nothing matches, the result lists recent senders so you can ask the user which one they meant. Use query only for exact Gmail operators.',
    input_schema: {
      type: 'object' as const,
      properties: {
        hours: { type: 'number', description: 'How many hours back to look. Default 24 (or 14 days when from_name is set).' },
        limit: { type: 'number', description: 'Max emails to return. Default 10.' },
        query: { type: 'string', description: 'Exact Gmail search filter, e.g. "from:boss@work.com" or "subject:meeting". Prefer from_name for people.' },
        from_name: { type: 'string', description: 'Sender name as the user said it — fuzzy-matched against actual sender names.' },
      },
    },
  },
  {
    name: 'send_email',
    description: 'Send an email via Gmail. CRITICAL: Before calling this tool, you MUST first present the full email (to, subject, body) in your text response and ask for confirmation. Only call send_email after the user explicitly confirms.',
    input_schema: {
      type: 'object' as const,
      properties: {
        to: { type: 'string', description: 'Recipient email address' },
        subject: { type: 'string' },
        body: { type: 'string', description: 'Plain text email body' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'delete_transaction',
    description: 'Delete a financial transaction by description match. Use when Temi says "remove that charge", "delete the X entry", "that transaction was wrong".',
    input_schema: {
      type: 'object' as const,
      properties: {
        description: { type: 'string', description: 'Transaction description or partial match' },
        amount: { type: 'number', description: 'Optional — helps disambiguate if multiple entries share the same name' },
      },
      required: ['description'],
    },
  },
  {
    name: 'add_savings_goal',
    description: 'Create a new savings goal.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' },
        target_amount: { type: 'number' },
        current_amount: { type: 'number', description: 'How much is saved so far. Default 0.' },
        deadline: { type: 'string', description: 'YYYY-MM-DD target date' },
        icon: { type: 'string', description: 'Single emoji. Default 🎯' },
      },
      required: ['name', 'target_amount', 'deadline'],
    },
  },
  {
    name: 'update_savings_goal',
    description: 'Add money to a savings goal or update its current amount.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Partial name match of the goal' },
        current_amount: { type: 'number', description: 'New total saved amount' },
        add_amount: { type: 'number', description: 'Amount to ADD to current (use this OR current_amount, not both)' },
      },
      required: ['name'],
    },
  },
  {
    name: 'add_habit',
    description: 'Create a new daily habit for Temi to track.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' },
        icon: { type: 'string', description: 'Single emoji representing the habit' },
        category: { type: 'string', enum: ['fitness', 'health', 'mental', 'finance', 'learning', 'discipline', 'social', 'entrepreneurship'] },
        target_days_per_week: { type: 'number', description: '1-7. Default 7.' },
      },
      required: ['name', 'icon', 'category'],
    },
  },
  {
    name: 'edit_habit',
    description: 'Edit an existing habit — rename it, change its icon, category, or target days. Use when Temi says "rename", "change", "update", or "fix" a habit.',
    input_schema: {
      type: 'object' as const,
      properties: {
        habit_name: { type: 'string', description: 'Current name or partial name to find the habit' },
        new_name: { type: 'string', description: 'New name (optional)' },
        new_icon: { type: 'string', description: 'New emoji icon (optional)' },
        new_category: { type: 'string', enum: ['fitness', 'health', 'mental', 'finance', 'learning', 'discipline', 'social', 'entrepreneurship'], description: 'New category (optional)' },
        new_target_days: { type: 'number', description: 'New target days per week 1-7 (optional)' },
      },
      required: ['habit_name'],
    },
  },
  {
    name: 'delete_habit',
    description: 'Delete a habit permanently. Use when Temi says "remove", "delete", or "get rid of" a habit.',
    input_schema: {
      type: 'object' as const,
      properties: {
        habit_name: { type: 'string', description: 'Name or partial name of the habit to delete' },
      },
      required: ['habit_name'],
    },
  },
  {
    name: 'create_miro_card',
    description: 'Create a card or sticky note on the connected Miro board. Use this based on intent and context — when Temi wants to visualise something, map out a plan spatially, or when an idea, goal, or strategy has structure that belongs in a visual workspace rather than a linear list. Judge by whether the content benefits from being seen as a node, card, or tile rather than a line of text.',
    input_schema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string', description: 'Card title — concise and clear' },
        description: { type: 'string', description: 'Card body — supporting context, sub-points, or detail' },
        type: { type: 'string', enum: ['card', 'sticky_note'], description: 'card for structured content with title + body, sticky_note for short standalone ideas. Default: card.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'save_note',
    description: 'Create a sticky note visible across all pages of the app. Use this based on intent and context — not keywords. Save a note when Temi wants to capture something worth holding onto: a decision just reached, an idea worth revisiting, a personal reminder, an insight from the conversation, or anything he is clearly trying to crystallise for later. Judge by what he is trying to do, not the words he uses to do it. If Temi is pinning something down mentally, pin it literally.',
    input_schema: {
      type: 'object' as const,
      properties: {
        content: { type: 'string', description: 'The note content' },
        color: { type: 'string', enum: ['gold', 'rose', 'steel', 'fog'], description: 'Accent color. Default: gold.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Topic tags. Standard: goals, finance, health, work, ideas, stress, personal, entrepreneurship. Business name slugs are also valid (auto-added when business_name is set).' },
      },
      required: ['content'],
    },
  },
  {
    name: 'save_brain_dump',
    description: 'Store a brain dump — unstructured, exploratory thought. Use this based on intent, not trigger words. Call it when Temi is offloading mental weight, thinking through something messy, processing a situation, or expressing a stream of connected concerns or ideas without a clear single action. The signal is volume and emotional texture, not vocabulary. Extract any embedded tasks and tag the theme automatically.',
    input_schema: {
      type: 'object' as const,
      properties: {
        content: { type: 'string', description: 'The full raw brain dump, verbatim as spoken' },
        summary: { type: 'string', description: 'One-line summary of the core theme' },
        tasks_to_create: { type: 'array', items: { type: 'string' }, description: 'Clear action items from the dump that should become tasks' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Topic tags e.g. ["goals", "finance", "health", "work"]' },
      },
      required: ['content', 'summary'],
    },
  },
  {
    name: 'set_detox_start',
    description: 'Set or update the detox clean streak start date. Use when Temi says how many days clean he is ("I\'ve been clean X days", "reset my streak", "I relapsed today", "I\'ve been clean since [date]").',
    input_schema: {
      type: 'object' as const,
      properties: {
        clean_since_date: { type: 'string', description: 'YYYY-MM-DD — the date the current clean streak began. If Temi says "X days clean", calculate: today minus X days.' },
      },
      required: ['clean_since_date'],
    },
  },
  {
    name: 'add_subscription',
    description: 'Add a recurring expense (subscription). Use whenever Temi mentions a service he pays for regularly — "I pay $X per week/month for Y". Always prefer this over log_finance for recurring charges.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Service name, e.g. "Netflix", "Chatter", "iCloud"' },
        amount: { type: 'number', description: 'Charge amount in CAD' },
        frequency: { type: 'string', enum: ['weekly', 'biweekly', 'monthly', 'yearly'], description: 'How often it bills' },
        subcategory: { type: 'string', enum: ['streaming', 'software', 'food', 'utilities', 'health', 'fitness', 'gaming', 'other'], description: 'Type of subscription' },
        start_date: { type: 'string', description: 'YYYY-MM-DD when billing started. Defaults to today.' },
        notes: { type: 'string', description: 'Optional — e.g. "family plan"' },
      },
      required: ['name', 'amount', 'frequency', 'subcategory'],
    },
  },
  {
    name: 'add_recurring_income',
    description: 'Log a recurring income source — salary, freelance retainer, bi-weekly pay, etc. Use when Temi mentions regular income. "I get paid $X every two weeks" → add_recurring_income.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Source name, e.g. "Salary", "Freelance", "Side hustle"' },
        amount: { type: 'number', description: 'Amount per payment in CAD' },
        frequency: { type: 'string', enum: ['weekly', 'biweekly', 'monthly', 'yearly'], description: 'How often it pays' },
        subcategory: { type: 'string', enum: ['streaming', 'software', 'food', 'utilities', 'health', 'fitness', 'gaming', 'other'], description: 'Use "other" if unsure' },
        start_date: { type: 'string', description: 'YYYY-MM-DD. Defaults to today.' },
        notes: { type: 'string', description: 'Optional notes' },
      },
      required: ['name', 'amount', 'frequency'],
    },
  },
  {
    name: 'delete_subscription',
    description: 'Remove a subscription when Temi cancels a service.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Service name or partial match' },
      },
      required: ['name'],
    },
  },
  {
    name: 'delete_savings_goal',
    description: 'Delete a savings goal permanently. Use when Temi says "remove", "delete", or "cancel" a savings goal.',
    input_schema: {
      type: 'object' as const,
      properties: { name: { type: 'string', description: 'Name or partial name of the goal to delete' } },
      required: ['name'],
    },
  },
  {
    name: 'add_journal_entry',
    description: 'Write to today\'s journal. Use when Temi wants to reflect, set a daily focus, record wins or challenges, or capture an intention for tomorrow. Call immediately — do not ask what to write.',
    input_schema: {
      type: 'object' as const,
      properties: {
        focus: { type: 'string', description: 'Today\'s main focus or priority' },
        reflection: { type: 'string', description: 'End-of-day reflection or thoughts' },
        wins: { type: 'array', items: { type: 'string' }, description: 'Things that went well today' },
        challenges: { type: 'string', description: 'Difficulties or obstacles faced' },
        tomorrow_intention: { type: 'string', description: 'Intention or plan for tomorrow' },
        mood: { type: 'number', description: '1-10 mood rating for the journal entry' },
        gratitude: { type: 'array', items: { type: 'string' }, description: 'Things to be grateful for' },
      },
    },
  },
  {
    name: 'complete_routine',
    description: 'Mark morning or evening routine as done for today. Use when Temi says "done with my morning routine", "finished my evening routine", "completed my routine", or any phrasing indicating a routine was finished.',
    input_schema: {
      type: 'object' as const,
      properties: {
        type: { type: 'string', enum: ['morning', 'evening'], description: 'Which routine was completed' },
      },
      required: ['type'],
    },
  },
  {
    name: 'edit_transaction',
    description: 'Edit an existing transaction. Use when Temi says "fix that transaction", "change the category of [X]", "tag [X] as Y", "that should be [category]", or any correction to a previously logged transaction.',
    input_schema: {
      type: 'object' as const,
      properties: {
        description_match: { type: 'string', description: 'Part of the transaction description to find — fuzzy match' },
        new_description: { type: 'string', description: 'New description if changing it' },
        new_category: { type: 'string', description: 'New category', enum: ['food_groceries','food_delivery','transport','entertainment','fitness','clothing','subscriptions','health','savings','rent','utilities','education','miscellaneous'] },
        new_tags: { type: 'array', items: { type: 'string' }, description: 'Replace tags with this list' },
        add_tags: { type: 'array', items: { type: 'string' }, description: 'Add these tags to existing tags' },
        is_impulse: { type: 'boolean', description: 'Set impulse flag' },
      },
      required: ['description_match'],
    },
  },
  {
    name: 'get_business_context',
    description: 'Retrieve uploaded files, business plan, canvas summary, and recent pitch feedback for a specific business. Use when Temi asks about a specific business by name, says "for my [business]", asks about pitch scores, or wants venture context.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Name or partial name of the business' },
      },
      required: ['business_name'],
    },
  },
  {
    name: 'get_pitch_feedback',
    description: 'READ saved pitch sessions from Founder OS (last 3) — scores, dimensions, next steps. Does NOT analyze or save a new pitch. After Temi delivers a pitch, use save_pitch_session instead (or rely on server auto-save).',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Venture name — omit to use focus venture' },
      },
    },
  },
  {
    name: 'save_pitch_session',
    description: 'Analyze Temi\'s pitch transcript with Haiku and SAVE to Founder OS Pitch tab (BusinessPitchSession). REQUIRED whenever Temi delivers a pitch monologue — pass the full STT transcript, not a summary. Server may auto-save on long pitches; call this if auto-save did not run or transcript is in a prior turn.',
    input_schema: {
      type: 'object' as const,
      properties: {
        transcript: { type: 'string', description: 'Full pitch words as spoken (from STT)' },
        business_name: { type: 'string', description: 'Venture name — omit for focus venture' },
        pitch_type: { type: 'string', enum: ['thirty_second', 'elevator', 'long'], description: 'Pitch format. Default inferred from length.' },
        duration_seconds: { type: 'number', description: 'Spoken duration in seconds (estimate from word count if unknown)' },
      },
      required: ['transcript'],
    },
  },
  {
    name: 'list_businesses',
    description: 'List Temi\'s ventures/business ideas in Founder OS with their stage, priority and conviction. Use when Temi asks "what am I working on", "list my ideas/ventures/businesses", or before linking a task/contact to confirm which ventures exist.',
    input_schema: {
      type: 'object' as const,
      properties: {
        include_archived: { type: 'boolean', description: 'Include archived ventures too. Default false.' },
      },
    },
  },
  {
    name: 'create_business',
    description: 'Create a new venture / business idea in Founder OS. Use when Temi says "I have a new business idea", "start a new venture", "add an idea called X", or clearly describes a brand-new business concept. Do NOT use for existing ventures — check list_businesses first if unsure.',
    input_schema: {
      type: 'object' as const,
      properties: {
        name: { type: 'string', description: 'Venture / idea name' },
        description: { type: 'string', description: 'One-line description of the idea (optional)' },
        stage: { type: 'string', enum: ['idea', 'validation', 'mvp', 'growth', 'scaling'], description: 'Lifecycle stage. Default: idea.' },
        emoji: { type: 'string', description: 'A single emoji to represent the venture (optional).' },
        priority: { type: 'string', enum: ['focus', 'active', 'parked', 'killed'], description: 'How much attention it gets. Default: active.' },
      },
      required: ['name'],
    },
  },
  {
    name: 'update_business',
    description: 'Update an existing venture\'s metadata — rename, change stage, edit description/emoji, set priority (focus/active/parked/killed) or conviction (0-10). Use when Temi says a venture moved to a new stage, he\'s focusing on / parking / killing an idea, or wants to rename it.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Name or partial name of the venture to update' },
        new_name: { type: 'string', description: 'New name (optional)' },
        description: { type: 'string', description: 'New description (optional)' },
        stage: { type: 'string', enum: ['idea', 'validation', 'mvp', 'growth', 'scaling'], description: 'New stage (optional)' },
        emoji: { type: 'string', description: 'New emoji (optional)' },
        priority: { type: 'string', enum: ['focus', 'active', 'parked', 'killed'], description: 'New priority (optional)' },
        conviction: { type: 'number', description: 'Conviction score 0-10 (optional)' },
      },
      required: ['business_name'],
    },
  },
  {
    name: 'archive_business',
    description: 'Archive (soft-remove) a venture so it leaves the active hub but its data is kept. Use when Temi says "remove that idea", "archive X", "I\'m done with X", or "shelve X". Permanent deletion is intentionally NOT available by voice — only from the Founder OS UI.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Name or partial name of the venture to archive' },
      },
      required: ['business_name'],
    },
  },
  {
    name: 'add_crm_contact',
    description: 'Add a new contact to a business CRM. Use when Temi mentions a person in the context of a business — an investor he met, a potential customer, a partner, etc.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Name or partial name of the business' },
        name: { type: 'string', description: 'Contact full name' },
        email: { type: 'string', description: 'Email address (optional)' },
        phone: { type: 'string', description: 'Phone number (optional)' },
        company: { type: 'string', description: 'Company or organisation (optional)' },
        role: { type: 'string', enum: ['lead', 'investor', 'customer', 'partner', 'advisor', 'other'], description: 'Contact type. Default: lead.' },
        notes: { type: 'string', description: 'Any initial notes about this person' },
      },
      required: ['business_name', 'name'],
    },
  },
  {
    name: 'log_crm_note',
    description: 'Log an interaction or note on a CRM contact. Use when Temi mentions a meeting, call, email, or any touchpoint with someone in a business context.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Name or partial name of the business' },
        contact_name: { type: 'string', description: 'Name or partial name of the contact' },
        type: { type: 'string', enum: ['note', 'call', 'meeting', 'email_sent', 'email_received'], description: 'Interaction type. Default: note.' },
        content: { type: 'string', description: 'What happened / what was discussed / what was agreed' },
        subject: { type: 'string', description: 'Brief subject or title (optional)' },
        key_points: { type: 'array', items: { type: 'string' }, description: 'Key extracted points — commitments, decisions, next steps. Max 4.' },
        sentiment: { type: 'string', enum: ['positive', 'neutral', 'negative'], description: 'Overall tone of the interaction' },
      },
      required: ['business_name', 'contact_name', 'content'],
    },
  },
  {
    name: 'get_crm_contacts',
    description: 'List contacts in a business CRM. Use when Temi asks about who he knows for a business, who to follow up with, or who is in his pipeline.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Name or partial name of the business' },
        role: { type: 'string', enum: ['lead', 'investor', 'customer', 'partner', 'advisor', 'other'], description: 'Filter by role (optional)' },
      },
      required: ['business_name'],
    },
  },
  {
    name: 'add_crm_deal',
    description: 'Add a deal or opportunity to a business CRM pipeline. Use when Temi mentions a potential sale, investment round, or partnership negotiation.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Name or partial name of the business' },
        title: { type: 'string', description: 'Deal title, e.g. "Seed Round — Sarah Chen" or "Enterprise Contract — Acme Corp"' },
        contact_name: { type: 'string', description: 'Contact name to link this deal to (optional, partial match)' },
        value: { type: 'number', description: 'Deal value in CAD (optional)' },
        stage: { type: 'string', enum: ['prospect', 'contacted', 'interested', 'negotiating', 'closed_won', 'closed_lost'], description: 'Pipeline stage. Default: prospect.' },
        notes: { type: 'string', description: 'Any notes about this deal' },
      },
      required: ['business_name', 'title'],
    },
  },
  {
    name: 'update_crm_deal',
    description: 'Update the stage or details of an existing deal. Use when Temi says a deal moved forward, an investor said yes, a lead went cold, etc.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Name or partial name of the business' },
        deal_title: { type: 'string', description: 'Title or partial title of the deal' },
        stage: { type: 'string', enum: ['prospect', 'contacted', 'interested', 'negotiating', 'closed_won', 'closed_lost'], description: 'New stage' },
        notes: { type: 'string', description: 'Updated notes (optional)' },
        value: { type: 'number', description: 'Updated deal value (optional)' },
      },
      required: ['business_name', 'deal_title'],
    },
  },
  {
    name: 'sync_gmail',
    description: 'Inform Temi how to import bank transactions. Use when Temi says "sync my bank", "import my transactions", "import my statement", or "pull in my spending".',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'get_shopping_list',
    description: 'Read the current weekly shopping list.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'check_item',
    description: 'Mark a shopping list item as checked/bought.',
    input_schema: {
      type: 'object' as const,
      properties: {
        item_name: { type: 'string', description: 'Name or partial name of the item' },
      },
      required: ['item_name'],
    },
  },

  // ── Phase 7.3 — Web Research ──────────────────────────────────────────────
  {
    name: 'web_search',
    description: 'Search the web for current information. Use when Temi asks about news, market trends, competitor research, pricing, or any topic requiring current information.',
    input_schema: {
      type: 'object' as const,
      properties: {
        query:        { type: 'string', description: 'Search query' },
        search_depth: { type: 'string', enum: ['basic', 'advanced'], description: 'advanced for deep research. Default: basic' },
        max_results:  { type: 'number', description: 'Number of results (1-10). Default 5.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'web_fetch',
    description: 'Fetch and read a specific webpage URL. Use to read articles, documentation, or specific pages.',
    input_schema: {
      type: 'object' as const,
      properties: {
        url:     { type: 'string', description: 'Full URL to fetch' },
        extract: { type: 'string', description: 'What to look for on the page (optional)' },
      },
      required: ['url'],
    },
  },
  {
    name: 'web_research',
    description: 'Run a multi-query deep research session on a topic. Runs up to 4 searches and compiles a structured briefing. Use for comprehensive research on a company, market, or concept.',
    input_schema: {
      type: 'object' as const,
      properties: {
        topic:   { type: 'string', description: 'Main research topic' },
        queries: { type: 'array', items: { type: 'string' }, description: 'Up to 4 specific sub-queries (optional — Anima will derive them from the topic if not provided)' },
      },
      required: ['topic'],
    },
  },

  // ── Phase 7.6 — Autonomous Task Queue ────────────────────────────────────
  {
    name: 'queue_agent_task',
    description: 'Queue a long-running autonomous research or action task. Use when Temi asks Anima to do something complex that will take multiple steps and web searches — e.g. "research this competitor", "compile a report on X", "monitor and keep notes on Y". Anima will run this independently in the background.',
    input_schema: {
      type: 'object' as const,
      properties: {
        title:       { type: 'string', description: 'Short task title (shown in task list)' },
        description: { type: 'string', description: 'Detailed instructions for the autonomous agent. Be specific about what to research, what format to save notes in, and what deliverable is expected.' },
      },
      required: ['title', 'description'],
    },
  },
  // ── Goal Hierarchy ────────────────────────────────────────────────────────
  {
    name: 'add_goal',
    description: 'Create a mission, goal, or milestone in the goal hierarchy. Missions are long-term visions (3-12 months). Goals are medium-term targets (1-3 months) that sit under a mission. Milestones are short-term checkpoints (1-4 weeks) that sit under a goal. Tasks (daily work) link to milestones.',
    input_schema: {
      type: 'object' as const,
      properties: {
        title:       { type: 'string', description: 'Clear, outcome-oriented title' },
        horizon:     { type: 'string', enum: ['mission', 'goal', 'milestone'], description: 'The layer in the hierarchy' },
        description: { type: 'string', description: 'Optional detail — why this matters, success criteria' },
        target_date: { type: 'string', description: 'Target completion date yyyy-MM-dd' },
        parent_id:   { type: 'string', description: 'ID of the parent goal or mission this belongs to' },
        business_id: { type: 'string', description: 'Venture ID if this goal is venture-specific' },
        tags:        { type: 'array', items: { type: 'string' }, description: 'Category tags, e.g. ["learning", "health"]' },
      },
      required: ['title', 'horizon'],
    },
  },
  {
    name: 'list_goals',
    description: 'List goals at a given horizon level, optionally filtered by status. Use to orient yourself before adding tasks or checking progress.',
    input_schema: {
      type: 'object' as const,
      properties: {
        horizon: { type: 'string', enum: ['mission', 'goal', 'milestone', 'all'], description: 'Which layer to show. Default: all active.' },
        status:  { type: 'string', enum: ['active', 'paused', 'done', 'all'], description: 'Filter by status. Default: active.' },
      },
      required: [],
    },
  },
  {
    name: 'complete_goal',
    description: 'Mark a goal, milestone, or mission as done.',
    input_schema: {
      type: 'object' as const,
      properties: {
        title: { type: 'string', description: 'Title or partial title of the goal to complete' },
      },
      required: ['title'],
    },
  },
  {
    name: 'create_curriculum',
    description: 'Build a complete structured learning curriculum from scratch. Creates a goal hierarchy (mission → goal → weekly milestones) and properly dated tasks (Week 1 starts today, Week 2 = +7d, etc.). Use when Temi wants to learn something new with a multi-week plan.',
    input_schema: {
      type: 'object' as const,
      properties: {
        topic:          { type: 'string', description: 'What Temi wants to learn, e.g. "DJing" or "video editing for YouTube"' },
        weeks:          { type: 'number', description: 'Number of weeks. Default 4.' },
        weekly_themes:  { type: 'array', items: { type: 'string' }, description: 'Theme for each week, e.g. ["Gear & basics", "Beatmatching", "EQ & mixing", "Demo mix"]. Must match weeks count.' },
        weekly_tasks:   { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: 'Array of task title arrays, one sub-array per week. E.g. [["Task A week 1", "Task B week 1"], ["Task A week 2"]]' },
        category:       { type: 'string', description: 'Task category, e.g. "learning". Default: "learning".' },
        business_id:    { type: 'string', description: 'Link to a venture if this is venture-specific.' },
      },
      required: ['topic', 'weekly_themes', 'weekly_tasks'],
    },
  },
  {
    name: 'create_revenue_plan',
    description: 'Persist a revenue target as mission → monthly milestones → dated tasks. Use when Temi asks to make $X by a date with action plans, goals, and tasks — call in the same turn after stating the daily/weekly math.',
    input_schema: {
      type: 'object' as const,
      properties: {
        target_amount: { type: 'number', description: 'Total revenue target in CAD, e.g. 100000' },
        target_date: { type: 'string', description: 'Deadline yyyy-MM-dd, e.g. 2026-12-31' },
        business_name: { type: 'string', description: 'Venture to link goals/tasks to (optional)' },
        monthly_milestones: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'e.g. "June 2026 — $14k consulting revenue"' },
              target_amount: { type: 'number', description: 'CAD target for that month' },
              due_date: { type: 'string', description: 'yyyy-MM-dd, last day of month' },
            },
            required: ['title', 'target_amount', 'due_date'],
          },
          description: 'One milestone per remaining month until target_date',
        },
        initial_tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              date: { type: 'string', description: 'yyyy-MM-dd, spread across next 7 days' },
              priority: { type: 'string', enum: ['low', 'medium', 'high'] },
            },
            required: ['title'],
          },
          description: 'At least 5 concrete tasks for the next week',
        },
      },
      required: ['target_amount', 'target_date', 'monthly_milestones', 'initial_tasks'],
    },
  },
  {
    name: 'update_business_canvas',
    description: 'Save Business Model Canvas and/or Value Proposition Canvas fields for a venture. Merges with existing canvas. Use during BMC workshops — call as soon as a box is agreed, not at the end of the conversation.',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Venture name — omit to use focus venture' },
        bmc: {
          type: 'object',
          description: 'Partial BMC fields: keyPartners, keyActivities, keyResources, valuePropositions, customerRelationships, channels, customerSegments, costStructure, revenueStreams',
        },
        vpc: {
          type: 'object',
          description: 'Partial VPC fields: productsServices, painRelievers, gainCreators, customerJobs, pains, gains',
        },
      },
    },
  },
  {
    name: 'save_venture_note',
    description: 'Save a rich-text note in the venture Notepad tab (Founder OS). Use for interview question templates, research write-ups, or long notes with @pitch:@task links. NOT the same as save_note (dashboard sticky notes).',
    input_schema: {
      type: 'object' as const,
      properties: {
        business_name: { type: 'string', description: 'Venture name — omit for focus venture' },
        title: { type: 'string', description: 'Note title, e.g. "Questions"' },
        content: { type: 'string', description: 'HTML content (use <h2>, <ol><li>, <p>, and @pitch:latest tokens)' },
        note_id: { type: 'string', description: 'Existing note ID to update (optional)' },
      },
      required: ['title', 'content'],
    },
  },
  // ── Live Watch ────────────────────────────────────────────────────────────
  {
    name: 'watch_live',
    description: 'Set a live watch on an ongoing event. Anima will search for updates every minute and push a notification whenever the state changes (new score, goal, half-time, final whistle, breaking news). Use this when Temi says "keep me posted", "let me know when X changes", or "update me on the score".',
    input_schema: {
      type: 'object' as const,
      properties: {
        topic:            { type: 'string', description: 'Human-readable label, e.g. "PSG vs Arsenal Champions League Final 2026-05-30"' },
        search_query:     { type: 'string', description: 'Search query to run each minute, e.g. "PSG Arsenal Champions League Final live score right now"' },
        duration_minutes: { type: 'number', description: 'How many minutes to keep watching. Default 120. Max 480.' },
      },
      required: ['topic', 'search_query'],
    },
  },
  // ── Shoks Capital practice tools (sc-clients module) ──────────────────────
  {
    name: 'sc_log_meeting',
    description: 'Log a client meeting into the practice CRM from a recap — a Zoom AI summary, forwarded recap email, or dictated notes. Parses the text, matches the client, saves the meeting to their record, creates the action items, and schedules any suggested follow-up. Use whenever the user says things like "add this to my meetings", "log that meeting", "save this recap", or asks to capture a meeting summary from an email.',
    input_schema: {
      type: 'object' as const,
      properties: {
        meeting_text: { type: 'string', description: 'The full recap text — paste the email body or transcript summary verbatim.' },
        client_name:  { type: 'string', description: 'Client name if the user said it; otherwise the parser detects it from the text.' },
      },
      required: ['meeting_text'],
    },
  },
  {
    name: 'sc_schedule_followup',
    description: 'Schedule a client follow-up reminder in the practice CRM (also adds a dated task). Use when the user says "follow up with X on Friday", "remind me to check in with X", "set a follow-up after the pitch", etc.',
    input_schema: {
      type: 'object' as const,
      properties: {
        client_name: { type: 'string', description: 'The client to follow up with.' },
        remind_on:   { type: 'string', description: 'Follow-up date, yyyy-MM-dd.' },
        category:    { type: 'string', enum: ['normal', 'post_pitch'], description: "Use 'post_pitch' only for follow-ups after a pitch. Defaults to 'normal'." },
      },
      required: ['client_name', 'remind_on'],
    },
  },
  {
    name: 'open_website',
    description: 'Open a website in a new browser tab on the user\'s screen. Use whenever the user says "open/pull up/go to <some website>" (e.g. "open the WWE website", "pull up wwe.com"). Pass the site name or URL as the user said it — names are resolved to the official site automatically. For pages INSIDE this app, do not use this tool; the app handles its own navigation.',
    input_schema: {
      type: 'object' as const,
      properties: {
        site: { type: 'string', description: 'Website name or URL, e.g. "wwe.com", "the WWE website", "Fox News".' },
      },
      required: ['site'],
    },
  },
  {
    name: 'send_to_phone',
    description: 'Send a notification to the user\'s phone (and other linked devices). Use when they say "ping/send/shoot that to my phone". Include a short message; pass url when there is a relevant link (directions, a website, an app page) so tapping the notification opens it.',
    input_schema: {
      type: 'object' as const,
      properties: {
        message: { type: 'string', description: 'Short notification text (under ~150 chars).' },
        url:     { type: 'string', description: 'Optional link to open when tapped — e.g. a Google Maps directions URL or website.' },
      },
      required: ['message'],
    },
  },
  {
    name: 'sc_log_client_note',
    description: "Record a note on a client's CRM record. Use for client-specific information — preferences, life events, conversation details — instead of a generic sticky note.",
    input_schema: {
      type: 'object' as const,
      properties: {
        client_name: { type: 'string', description: 'The client the note is about.' },
        note:        { type: 'string', description: 'The note content.' },
      },
      required: ['client_name', 'note'],
    },
  },
  // ── Scheduled Pings ───────────────────────────────────────────────────────
  {
    name: 'schedule_ping',
    description: 'Schedule a one-time reminder ping. Use when the user says "ping/remind me in X minutes", "ping me at TIME", or "ping me about TOPIC at TIME". The ping is spoken if the app is open and sent as a notification to all their devices. Pass search_query when the content needs FRESH info at fire time (match scores, prices) — the latest headline is fetched then. NEVER use the calendar for reminders.',
    input_schema: {
      type: 'object' as const,
      properties: {
        message:          { type: 'string',  description: 'What to say when the ping fires, e.g. "Check the World Cup score" or "Time to take your meds".' },
        minutes_from_now: { type: 'number',  description: 'Fire after this many minutes. Use for relative timing: "in 10 minutes", "in an hour". Clamp 1–10080 (7 days).' },
        at_time:          { type: 'string',  description: 'Fire at this local time. Accepts "HH:mm" (24-hour, e.g. "15:00") or a full ISO-8601 datetime. If already past today, fires tomorrow. Use for absolute timing: "at 3pm", "at 15:00".' },
        search_query:     { type: 'string',  description: 'Optional Tavily search query to run at fire time. The first result headline is appended to the message. Use when the content needs live data (scores, prices, news).' },
        url:              { type: 'string',  description: 'Optional URL to open when the notification is tapped.' },
      },
      required: ['message'],
    },
  },
]

export async function executeTool(userId: string, name: string, input: Record<string, unknown>, today: string): Promise<string> {
  try {
    if (name === 'render') {
      const block = validateRenderBlock(input)
      return block ? `Displayed a ${block.type} to the user.` : 'Could not display: the render block was malformed.'
    }
    if (name === 'complete_habit') {
      const habits = await prisma.habit.findMany({ where: { userId } })
      const query = (input.habit_name as string).toLowerCase()
      const match = habits.find(h =>
        h.name.toLowerCase().includes(query) || query.includes(h.name.toLowerCase())
      )
      if (!match) return `No habit found matching "${input.habit_name}". Available: ${habits.map(h => h.name).join(', ')}`
      if ((match.completedDates as string[]).includes(today)) return `"${match.name}" already marked complete today`
      await prisma.habit.update({
        where: { id: match.id },
        data: { completedDates: [...(match.completedDates as string[]), today] },
      })
      return `Marked "${match.name}" complete`
    }

    if (name === 'add_task') {
      // Cross-system: resolve an optional venture link
      let businessId: string | null = null
      let matchedBiz: BizLite | null = null
      let linkNote = ''
      if (input.business_name) {
        const bizs = await loadVentureLite(userId)
        const { match, candidates } = fuzzyBusiness(bizs, input.business_name as string)
        if (match) {
          businessId = match.id
          matchedBiz = match
          linkNote = ` → linked to ${match.name}`
        } else if (candidates.length > 1) {
          linkNote = ` (NOTE: "${input.business_name}" matched several businesses — ${candidates.map(c => c.name).join(', ')}. Ask Temi which one, then call update_business or re-add linked.)`
        } else {
          linkNote = ` (NOTE: no business matched "${input.business_name}" — left unlinked. Offer to create it with create_business if it's a new idea.)`
        }
      }
      let calendarEventId: string | null = null
      if (input.add_to_calendar && input.calendar_date) {
        try {
          const { isGoogleConnected: igc, getAuthenticatedClient: gac } = await import('@/lib/google-client')
          const { google: goog } = await import('googleapis')
          const connected = await igc(userId)
          if (connected) {
            const client = await gac(userId)
            if (client) {
              const cal = goog.calendar({ version: 'v3', auth: client })
              const allDay = !input.calendar_start_time
              const eventBody = allDay
                ? { summary: input.title as string, start: { date: input.calendar_date as string }, end: { date: input.calendar_date as string } }
                : {
                    summary: input.title as string,
                    start: { dateTime: `${input.calendar_date}T${input.calendar_start_time}:00`, timeZone: 'America/Toronto' },
                    end: { dateTime: `${input.calendar_date}T${input.calendar_end_time || input.calendar_start_time}:00`, timeZone: 'America/Toronto' },
                  }
              const res = await cal.events.insert({ calendarId: 'primary', requestBody: eventBody })
              calendarEventId = res.data.id ?? null
            }
          }
        } catch { /* Google unavailable */ }
      }
      const taskTags = (input.tags as string[] | undefined) || []
      // Auto-add business slug tag when task is linked to a business
      const allTags = [...taskTags]
      if (matchedBiz) {
        const slug = matchedBiz.name.toLowerCase().replace(/\s+/g, '-').slice(0, 20)
        if (!allTags.includes(slug)) allTags.push(slug)
        if (!allTags.includes('entrepreneurship')) allTags.push('entrepreneurship')
      }
      await prisma.task.create({
        data: {
          userId,
          title: input.title as string,
          category: (input.category as string) || (businessId ? 'entrepreneurship' : 'discipline'),
          priority: (input.priority as string) || 'medium',
          completed: false,
          date: today,
          type: (input.type as string) || 'daily',
          recurring: false,
          calendarEventId,
          businessId,
          tags: allTags.slice(0, 5),
        },
      })
      const calNote = calendarEventId ? ' + added to Google Calendar' : ''
      return `Added task: "${input.title}"${calNote}${linkNote}`
    }

    if (name === 'add_transaction') {
      const { autoTag, suggestCategory } = await import('@/lib/utils/autoTag')
      const desc = (input.description as string).trim()
      const txType = (input.type as string) || 'expense'
      const amount = Number(input.amount)
      const date = (input.date as string) || today
      const tags = autoTag(desc, txType)
      const cat = (input.category as string) || suggestCategory(desc, txType) || (txType === 'income' ? 'other_income' : 'miscellaneous')
      await prisma.transaction.create({
        data: {
          userId,
          description: desc,
          merchant: (input.merchant as string) || null,
          amount,
          type: txType,
          category: cat,
          date,
          isImpulse: (input.is_impulse as boolean) || false,
          tags,
          status: 'confirmed',
        },
      })
      return `Logged ${txType}: $${amount.toFixed(2)} — ${desc} (${cat})${input.is_impulse ? ' [impulse]' : ''}`
    }

    if (name === 'complete_task') {
      const tasks = await prisma.task.findMany({ where: { userId, date: today, completed: false } })
      const query = (input.task_title as string).toLowerCase()
      const match = tasks.find(t => t.title.toLowerCase().includes(query) || query.includes(t.title.toLowerCase()))
      if (!match) return `No incomplete task found matching "${input.task_title}"`
      await prisma.task.update({ where: { id: match.id }, data: { completed: true, completedAt: new Date() } })
      return `Completed task: "${match.title}"`
    }

    if (name === 'edit_task') {
      // Find task by id or fuzzy title (searches all incomplete tasks, not just today)
      let task: { id: string; title: string; tags: string[] } | null = null
      if (input.task_id) {
        task = await prisma.task.findUnique({ where: { id: input.task_id as string }, select: { id: true, title: true, tags: true } })
      } else if (input.task_title) {
        const recent = await prisma.task.findMany({
          where: { userId, completed: false },
          select: { id: true, title: true, tags: true },
          orderBy: { createdAt: 'desc' },
          take: 200,
        })
        const q = (input.task_title as string).toLowerCase()
        task = recent.find(t => t.title.toLowerCase().includes(q) || q.includes(t.title.toLowerCase())) ?? null
      }
      if (!task) return `No task found matching "${input.task_title || input.task_id}"`

      const updates: Record<string, unknown> = {}
      if (input.new_title)             updates.title       = (input.new_title as string).trim()
      if (input.description !== undefined) updates.description = (input.description as string) || null
      if (input.priority)              updates.priority    = input.priority
      if (input.category)              updates.category    = input.category
      if (input.date)                  updates.date        = input.date
      if (input.type)                  updates.type        = input.type
      if (input.completed !== undefined) {
        updates.completed = input.completed
        if (input.completed) updates.completedAt = new Date()
      }

      // Tags — start from provided tags or existing
      let editTags = input.tags ? [...(input.tags as string[])] : [...task.tags]

      // Business link
      if (input.business_name !== undefined) {
        if (input.business_name === '') {
          updates.businessId = null
        } else {
          const bizs = await prisma.business.findMany({ where: { userId, isActive: true }, select: { id: true, name: true } })
          const { match: biz, candidates } = fuzzyBusiness(bizs, input.business_name as string)
          if (biz) {
            updates.businessId = biz.id
            const slug = biz.name.toLowerCase().replace(/\s+/g, '-').slice(0, 20)
            if (!editTags.includes(slug)) editTags.push(slug)
            if (!editTags.includes('entrepreneurship')) editTags.push('entrepreneurship')
          } else if (candidates.length > 1) {
            return `Multiple businesses match "${input.business_name}": ${candidates.map(c => c.name).join(', ')}. Be more specific.`
          } else {
            return `No business matched "${input.business_name}".`
          }
        }
      }

      updates.tags = editTags.slice(0, 5)
      await prisma.task.update({ where: { id: task.id }, data: updates })
      const changed = Object.keys(updates).filter(k => k !== 'completedAt' && k !== 'tags').join(', ')
      return `Updated "${task.title}": ${changed || 'tags'}${updates.businessId ? ` → linked to business` : ''}`
    }

    if (name === 'log_sleep') {
      await prisma.dailyLog.upsert({
        where: { userId_date: { userId, date: today } },
        update: { sleepHours: input.hours as number, sleepQuality: (input.quality as number) || 3 },
        create: mkLog(userId, today, { sleepHours: input.hours, sleepQuality: input.quality || 3 }),
      })
      return `Logged ${input.hours}h sleep (quality ${input.quality || 3}/5)`
    }

    if (name === 'log_meal') {
      const nutritionDay = await prisma.nutritionDay.findUnique({
        where: { userId_date: { userId, date: today } },
      })
      type MealRow = { id: string; name: unknown; type: unknown; calories: number; protein: number; carbs: number; fat: number; time: string }
      const existing = (nutritionDay?.meals as MealRow[]) || []
      const newMeal: MealRow = {
        id: Date.now().toString(),
        name: input.name,
        type: input.meal_type || 'meal',
        calories: input.calories as number,
        protein: input.protein as number,
        carbs: input.carbs as number,
        fat: input.fat as number,
        time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      }
      const allMeals = [...existing, newMeal]
      const totals = allMeals.reduce(
        (acc, m) => ({ calories: acc.calories + m.calories, protein: acc.protein + m.protein, carbs: acc.carbs + m.carbs, fat: acc.fat + m.fat }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      )
      await prisma.nutritionDay.upsert({
        where: { userId_date: { userId, date: today } },
        update: { meals: allMeals as unknown as never, ...totals },
        create: { userId, date: today, meals: allMeals as unknown as never, hydration: 0, ...totals },
      })
      const dl = await prisma.dailyLog.findUnique({ where: { userId_date: { userId, date: today } } })
      await prisma.dailyLog.upsert({
        where: { userId_date: { userId, date: today } },
        update: { proteinGrams: (dl?.proteinGrams || 0) + (input.protein as number), caloriesTotal: (dl?.caloriesTotal || 0) + (input.calories as number) },
        create: mkLog(userId, today, { proteinGrams: input.protein, caloriesTotal: input.calories }),
      })
      return `Logged ${input.name}: ${input.calories} kcal, ${input.protein}g protein`
    }

    if (name === 'log_workout') {
      await prisma.workoutLog.create({
        data: {
          userId,
          date: today,
          name: input.name as string,
          duration: (input.duration as number) || 60,
          notes: (input.notes as string) || '',
          exercises: [],
          mood: 'good',
        },
      })
      return `Logged workout: ${input.name} (${input.duration} min)`
    }

    if (name === 'log_mood') {
      const updates: Record<string, number> = {}
      if (input.mood !== undefined) updates.mood = input.mood as number
      if (input.energy !== undefined) updates.energy = input.energy as number
      await prisma.dailyLog.upsert({
        where: { userId_date: { userId, date: today } },
        update: updates,
        create: mkLog(userId, today, updates),
      })
      const parts: string[] = []
      if (input.mood !== undefined) parts.push(`mood ${input.mood}/10`)
      if (input.energy !== undefined) parts.push(`energy ${input.energy}/5`)
      return `Logged ${parts.join(', ')}`
    }

    if (name === 'log_weight') {
      await prisma.bodyStat.create({
        data: { userId, date: today, weight: input.weight_kg as number },
      })
      return `Logged weight: ${input.weight_kg} kg`
    }

    if (name === 'log_water') {
      const existing = await prisma.dailyLog.findUnique({ where: { userId_date: { userId, date: today } } })
      await prisma.dailyLog.upsert({
        where: { userId_date: { userId, date: today } },
        update: { hydrationGlasses: (existing?.hydrationGlasses || 0) + (input.ml as number) },
        create: mkLog(userId, today, { hydrationGlasses: input.ml }),
      })
      return `Logged ${input.ml}ml water`
    }

    if (name === 'log_finance') {
      const txDate = (input.date as string) || today
      const desc = input.description as string
      const txType = (input.type as string) || 'expense'
      const { autoTag, suggestCategory } = await import('@/lib/utils/autoTag')
      const tags = autoTag(desc, txType)
      const suggestedCat = suggestCategory(desc, txType)
      const cat = txType === 'income'
        ? (suggestedCat ?? 'other_income')
        : ((input.category as string) && (input.category as string) !== 'other'
          ? (input.category as string)
          : (suggestedCat ?? 'miscellaneous'))
      await prisma.transaction.create({
        data: {
          userId,
          date: txDate,
          amount: input.amount as number,
          description: desc,
          category: cat,
          type: txType,
          isImpulse: (input.is_impulse as boolean) || false,
          tags,
        },
      })
      return `Logged ${input.type}: $${input.amount} — ${desc} [${cat}${tags.length ? ', tags: ' + tags.join(', ') : ''}] (${txDate})`
    }

    if (name === 'edit_transaction') {
      const query = (input.description_match as string).toLowerCase()
      const all = await prisma.transaction.findMany({ where: { userId }, orderBy: { date: 'desc' }, take: 100 })
      const match = all.find(t => t.description.toLowerCase().includes(query))
      if (!match) return `No transaction found matching "${input.description_match}"`
      const updateData: Record<string, unknown> = {}
      if (input.new_description) updateData.description = input.new_description
      if (input.new_category) updateData.category = input.new_category
      if (input.is_impulse !== undefined) updateData.isImpulse = input.is_impulse
      if (input.new_tags) {
        updateData.tags = input.new_tags
      } else if (input.add_tags) {
        const existing = match.tags as string[]
        updateData.tags = [...new Set([...existing, ...(input.add_tags as string[])])]
      }
      await prisma.transaction.update({ where: { id: match.id }, data: updateData })
      const updatedTags = (updateData.tags ?? match.tags) as string[]
      return `Updated "${match.description}" → category: ${updateData.category ?? match.category}${updatedTags?.length ? ', tags: ' + updatedTags.join(', ') : ''}`
    }

    if (name === 'log_urge') {
      const action = (input.action as string) || 'resisted'
      await prisma.urgeLog.create({
        data: {
          userId,
          date: today,
          time: new Date().toLocaleTimeString(),
          trigger: input.trigger as string,
          intensity: input.intensity as number,
          actionTaken: action,
        },
      })
      return `Logged urge: ${input.trigger} (intensity ${input.intensity}/10) — ${action}`
    }

    if (name === 'update_daily_log') {
      const fieldMap: Record<string, string> = {
        sleep_hours: 'sleepHours',
        sleep_quality: 'sleepQuality',
        mood: 'mood',
        energy: 'energy',
        hydration_ml: 'hydrationGlasses',
        protein_grams: 'proteinGrams',
        calories: 'caloriesTotal',
      }
      const dbField = fieldMap[input.field as string]
      if (!dbField) return `Unknown field: ${input.field}`
      await prisma.dailyLog.upsert({
        where: { userId_date: { userId, date: today } },
        update: { [dbField]: input.value },
        create: mkLog(userId, today, { [dbField]: input.value }),
      })
      return `Updated ${input.field} to ${input.value}`
    }

    if (name === 'delete_meal') {
      const nutritionDay = await prisma.nutritionDay.findUnique({
        where: { userId_date: { userId, date: today } },
      })
      type MealRow = { id: string; name: string; calories: number; protein: number; carbs: number; fat: number }
      const meals = (nutritionDay?.meals as MealRow[]) || []
      const query = (input.meal_name as string).toLowerCase()
      const remaining = meals.filter(m => !m.name.toLowerCase().includes(query))
      if (remaining.length === meals.length) return `No meal found matching "${input.meal_name}"`
      const removed = meals.find(m => m.name.toLowerCase().includes(query))!
      const totals = remaining.reduce(
        (acc, m) => ({ calories: acc.calories + m.calories, protein: acc.protein + m.protein, carbs: acc.carbs + m.carbs, fat: acc.fat + m.fat }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 }
      )
      await prisma.nutritionDay.update({
        where: { userId_date: { userId, date: today } },
        data: { meals: remaining as unknown as never, ...totals },
      })
      const dl = await prisma.dailyLog.findUnique({ where: { userId_date: { userId, date: today } } })
      if (dl) {
        await prisma.dailyLog.update({
          where: { userId_date: { userId, date: today } },
          data: {
            proteinGrams: Math.max(0, (dl.proteinGrams || 0) - removed.protein),
            caloriesTotal: Math.max(0, (dl.caloriesTotal || 0) - removed.calories),
          },
        })
      }
      return `Deleted meal: "${removed.name}" (${removed.calories} kcal, ${removed.protein}g protein)`
    }

    if (name === 'get_calendar') {
      const days = (input.days as number) || 7
      const res = await fetch(`${BASE_URL}/api/google/calendar?days=${days}`, { headers: await internalHeaders(userId) })
      if (!res.ok) return 'Google Calendar is not connected for this account — connect it in Settings → Google Integration.'
      const events = await res.json() as Array<{ title: string; start: string; location?: string }>
      if (!Array.isArray(events)) return 'Could not read the calendar right now — try reconnecting Google in Settings.'
      if (!events.length) return `No events in the next ${days} days.`
      // Compute tomorrow string relative to the client-supplied today date
      const tomorrowDate = new Date(today + 'T12:00:00')
      tomorrowDate.setDate(tomorrowDate.getDate() + 1)
      const tomorrow = tomorrowDate.toISOString().slice(0, 10)
      return events.map(e => {
        const d = new Date(e.start)
        const dayName = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'America/Toronto' })
        const eventDate = e.start.slice(0, 10)
        // Use string comparison against known today/tomorrow to avoid server-clock drift
        const rel = eventDate < today ? 'ongoing' : eventDate === today ? 'today' : eventDate === tomorrow ? 'tomorrow' : `starts ${eventDate}`
        return `${dayName} ${e.start.slice(0, 16).replace('T', ' ')} (${rel}): ${e.title}${e.location ? ` @ ${e.location}` : ''}`
      }).join('\n')
    }

    if (name === 'add_calendar_event') {
      const res = await fetch(`${BASE_URL}/api/google/calendar`, {
        method: 'POST',
        headers: await internalHeaders(userId, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(input),
      })
      if (!res.ok) return 'Google Calendar is not connected for this account — connect it in Settings → Google Integration.'
      const event = await res.json() as { title?: string; start?: { dateTime?: string; date?: string } }
      return `Added to calendar: "${input.title}" on ${input.date}${input.start_time ? ` at ${input.start_time}` : ''}`
    }

    if (name === 'get_emails') {
      const fromName = String(input.from_name ?? '').trim()
      const params = new URLSearchParams()
      // Searching for a person implies "recently", not "today" — widen the window
      const hours = input.hours ? Number(input.hours) : fromName ? 336 : 24
      params.set('hours', String(hours))
      params.set('limit', fromName ? '40' : String(input.limit ?? 10))
      if (input.query) params.set('q', input.query as string)
      const res = await fetch(`${BASE_URL}/api/google/gmail?${params}`, { headers: await internalHeaders(userId) })
      if (!res.ok) return 'Gmail is not connected for this account — connect it in Settings → Google Integration.'
      let emails = await res.json() as Array<{ subject: string; from: string; snippet: string; body: string; isUnread: boolean }>
      if (!Array.isArray(emails)) return 'Could not read Gmail right now — try reconnecting Google in Settings.'
      if (fromName && emails.length) {
        // Fuzzy sender match: tolerate nicknames and STT misspellings
        // (e.g. "Tommy" matching "Thomas Danner") via 3+ char shared prefixes per token.
        const wantTokens = fromName.toLowerCase().split(/\s+/).filter(Boolean)
        const tokenHit = (a: string, b: string) => {
          if (a === b || a.startsWith(b) || b.startsWith(a)) return true
          let i = 0
          while (i < a.length && i < b.length && a[i] === b[i]) i++
          return i >= 3
        }
        const senderMatch = (from: string) =>
          wantTokens.some(t =>
            from.toLowerCase().split(/[\s<>@".,;()]+/).some(w => w.length >= 2 && tokenHit(w, t))
          )
        const matched = emails.filter(e => senderMatch(e.from))
        if (!matched.length) {
          const senders = [...new Set(emails.map(e => (e.from.replace(/<[^>]*>/g, '').trim() || e.from)))].slice(0, 8)
          return `No emails matching sender "${fromName}" in the last ${Math.round(hours / 24)} days. Recent senders: ${senders.join('; ')}. Ask the user which of these they meant before retrying.`
        }
        emails = matched.slice(0, Number(input.limit ?? 5))
      }
      if (!emails.length) return 'No emails found for the given timeframe.'
      // Fire-and-forget CRM auto-log for any email whose sender matches a known contact
      const crmContacts = await prisma.crmContact.findMany({ where: { userId, email: { not: null } } })
      for (const email of emails) {
        if (!email.isUnread) continue // Only auto-log unread emails on fetch
        const senderEmail = (email.from.match(/<([^>]+)>/) || [])[1] || email.from
        const matched = crmContacts.find(c => c.email && c.email.toLowerCase() === senderEmail.toLowerCase())
        if (matched) {
          prisma.crmInteraction.create({
            data: {
              userId,
              businessId: matched.businessId,
              contactId: matched.id,
              type: 'email_received',
              subject: email.subject,
              content: email.body || email.snippet,
              keyPoints: [],
              sentiment: 'neutral',
              date: today,
            },
          }).then(() => prisma.crmContact.update({ where: { id: matched.id }, data: { updatedAt: new Date() } })).catch(() => {})
        }
      }
      return emails.map(e =>
        `[${e.isUnread ? 'UNREAD' : 'read'}] From: ${e.from}\nSubject: ${e.subject}\n${e.body || e.snippet}`
      ).join('\n---\n')
    }

    if (name === 'send_email') {
      const res = await fetch(`${BASE_URL}/api/google/gmail`, {
        method: 'POST',
        headers: await internalHeaders(userId, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ to: input.to, subject: input.subject, body: input.body }),
      })
      if (!res.ok) return 'Could not send — Gmail is not connected for this account (Settings → Google Integration) or the send failed.'
      // Auto-log to CRM if recipient is a known contact
      const recipientEmail = (input.to as string).toLowerCase().trim()
      const crmContacts = await prisma.crmContact.findMany({ where: { userId, email: { not: null } } })
      const matched = crmContacts.find(c => c.email && c.email.toLowerCase() === recipientEmail)
      if (matched) {
        prisma.crmInteraction.create({
          data: {
            userId,
            businessId: matched.businessId,
            contactId: matched.id,
            type: 'email_sent',
            subject: input.subject as string,
            content: input.body as string,
            keyPoints: [],
            sentiment: 'neutral',
            date: today,
          },
        }).then(() => prisma.crmContact.update({ where: { id: matched.id }, data: { updatedAt: new Date() } })).catch(() => {})
      }
      return `Email sent to ${input.to} — Subject: "${input.subject}"`
    }

    if (name === 'delete_transaction') {
      const query = (input.description as string).toLowerCase()
      const txns = await prisma.transaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      })
      const match = txns.find(t => t.description.toLowerCase().includes(query))
      if (!match) return `No transaction found matching "${input.description}"`
      if (input.amount && Math.abs((match.amount as number) - (input.amount as number)) > 0.5)
        return `Found "${match.description}" but amount $${match.amount} doesn't match $${input.amount}. Be more specific.`
      await prisma.transaction.delete({ where: { id: match.id } })
      return `Deleted transaction: ${match.description} $${match.amount} (${match.date})`
    }

    if (name === 'add_savings_goal') {
      await prisma.savingsGoal.create({
        data: {
          userId,
          name: input.name as string,
          targetAmount: input.target_amount as number,
          currentAmount: (input.current_amount as number) || 0,
          deadline: input.deadline as string,
          icon: (input.icon as string) || '🎯',
        },
      })
      return `Created savings goal: "${input.name}" — target $${input.target_amount} by ${input.deadline}`
    }

    if (name === 'update_savings_goal') {
      const goals = await prisma.savingsGoal.findMany({ where: { userId } })
      const query = (input.name as string).toLowerCase()
      const match = goals.find(g => g.name.toLowerCase().includes(query))
      if (!match) return `No savings goal found matching "${input.name}"`
      const newAmount = input.add_amount !== undefined
        ? (match.currentAmount as number) + (input.add_amount as number)
        : (input.current_amount as number)
      await prisma.savingsGoal.update({
        where: { id: match.id },
        data: { currentAmount: newAmount },
      })
      return `Updated "${match.name}": now $${newAmount.toFixed(2)} / $${match.targetAmount}`
    }

    if (name === 'edit_habit') {
      const habits = await prisma.habit.findMany({ where: { userId } })
      const query = (input.habit_name as string).toLowerCase()
      const match = habits.find(h => h.name.toLowerCase().includes(query) || query.includes(h.name.toLowerCase()))
      if (!match) return `No habit found matching "${input.habit_name}". Available: ${habits.map(h => h.name).join(', ')}`
      const updates: Record<string, unknown> = {}
      if (input.new_name) updates.name = input.new_name
      if (input.new_icon) updates.icon = input.new_icon
      if (input.new_category) updates.category = input.new_category
      if (input.new_target_days !== undefined) updates.targetDaysPerWeek = input.new_target_days
      if (Object.keys(updates).length === 0) return `No changes specified for "${match.name}"`
      await prisma.habit.update({ where: { id: match.id }, data: updates })
      const changes = Object.entries(updates).map(([k, v]) => `${k}: ${v}`).join(', ')
      return `Updated habit "${match.name}": ${changes}`
    }

    if (name === 'delete_habit') {
      const habits = await prisma.habit.findMany({ where: { userId } })
      const query = (input.habit_name as string).toLowerCase()
      const match = habits.find(h => h.name.toLowerCase().includes(query) || query.includes(h.name.toLowerCase()))
      if (!match) return `No habit found matching "${input.habit_name}". Available: ${habits.map(h => h.name).join(', ')}`
      await prisma.habit.delete({ where: { id: match.id } })
      return `Deleted habit: "${match.name}"`
    }

    if (name === 'add_habit') {
      const existing = await prisma.habit.findMany({ where: { userId } })
      await prisma.habit.create({
        data: {
          userId,
          name: input.name as string,
          icon: (input.icon as string) || '⭐',
          category: (input.category as string) || 'discipline',
          completedDates: [],
          streak: 0,
          targetDaysPerWeek: (input.target_days_per_week as number) || 7,
          order: existing.length,
        },
      })
      return `Added habit: "${input.name}" (${input.category}, ${input.target_days_per_week || 7}x/week)`
    }

    if (name === 'create_miro_card') {
      const miroToken = await prisma.miroToken.findUnique({ where: { id: 'miro_token_primary' } })
      if (!miroToken?.boardId) {
        return 'Miro is not connected or no board has been selected. Ask Temi to visit /settings to connect Miro and choose a board.'
      }

      const { getValidMiroToken } = await import('@/lib/miro-client')
      const token = await getValidMiroToken()
      if (!token) return 'Miro authentication failed. Ask Temi to reconnect at /settings.'

      const boardId = miroToken.boardId
      const itemType = (input.type as string) || 'card'

      let res: Response
      if (itemType === 'sticky_note') {
        const content = input.description
          ? `<p><strong>${input.title}</strong></p><p>${input.description}</p>`
          : `<p>${input.title}</p>`
        res = await fetch(`https://api.miro.com/v2/boards/${boardId}/sticky_notes`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            data: { content, shape: 'square' },
            style: { fillColor: 'light_yellow' },
            geometry: { width: 199 },
          }),
        })
      } else {
        res = await fetch(`https://api.miro.com/v2/boards/${boardId}/cards`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            data: { title: input.title as string, description: (input.description as string) || '' },
            style: { cardTheme: '#2d9bf0' },
          }),
        })
      }

      if (!res.ok) return `Failed to create Miro ${itemType} — check Miro connection at /settings.`
      const boardLabel = miroToken.boardName || boardId
      return `Created ${itemType} on Miro board "${boardLabel}": "${input.title}"`
    }

    if (name === 'save_note') {
      const tags = (input.tags as string[] | undefined) || []
      await prisma.stickyNote.create({
        data: {
          userId,
          content: input.content as string,
          color: (input.color as string) || 'gold',
          tags: tags.slice(0, 3),
        },
      })
      const preview = (input.content as string).slice(0, 60)
      const tagNote = tags.length ? ` [${tags.join(', ')}]` : ''
      return `Note saved: "${preview}${(input.content as string).length > 60 ? '…' : ''}"${tagNote}`
    }

    if (name === 'save_brain_dump') {
      const content = input.content as string

      // Run idea detection in parallel with the dump save
      const [dump, extracted] = await Promise.all([
        prisma.brainDump.create({
          data: {
            userId,
            content,
            summary: (input.summary as string) || '',
            tags: (input.tags as string[]) || [],
          },
        }),
        extractBrainDumpStructure(content),
      ])

      // Respect Alfred's task list but apply intent rules (skip steps if idea detected)
      const alfredTasks = (input.tasks_to_create as string[]) || []
      const tasksToCreate = extracted.businessIdea ? [] : alfredTasks
      for (const title of tasksToCreate) {
        await prisma.task.create({
          data: {
            userId,
            title,
            category: 'discipline',
            priority: 'medium',
            completed: false,
            date: today,
            type: 'daily',
            recurring: false,
          },
        })
      }

      // Create business idea entry + sticky note if detected (dedupes by name)
      let ideaNote = ''
      if (extracted.businessIdea) {
        const biz = await createBusinessIdeaFromDump(userId, extracted.businessIdea, dump.id)
        ideaNote = biz.deduped
          ? ` — linked to existing venture "${biz.name}"`
          : ` — idea "${biz.name}" added to Founder portal`
      }

      const tags = (input.tags as string[]) || []
      const taskNote = tasksToCreate.length ? ` — ${tasksToCreate.length} task${tasksToCreate.length > 1 ? 's' : ''} created` : ''
      return `Brain dump saved (${tags.join(', ') || 'untagged'})${taskNote}${ideaNote}`
    }

    if (name === 'set_detox_start') {
      const date = input.clean_since_date as string
      await prisma.user.update({
        where: { id: userId },
        data: { detoxStartDate: date } as Record<string, unknown>,
      })
      const start = new Date(date + 'T00:00:00').getTime()
      const days = Math.max(0, Math.floor((Date.now() + 30 * 60 * 1000 - start) / 86400000))
      return `Detox streak set — clean since ${date} (${days} day${days !== 1 ? 's' : ''})`
    }

    if (name === 'add_subscription') {
      const startDate = (input.start_date as string) || today
      const freqLabel: Record<string, string> = { weekly: 'weekly', biweekly: 'bi-weekly', monthly: 'monthly', yearly: 'yearly' }
      const sub = await prisma.subscription.create({
        data: {
          userId,
          name: input.name as string,
          amount: input.amount as number,
          frequency: (input.frequency as string) || 'monthly',
          subcategory: (input.subcategory as string) || 'other',
          entryType: 'expense',
          startDate,
          isActive: true,
          notes: (input.notes as string) || '',
        },
      })
      return `Added subscription: ${sub.name} — $${sub.amount} ${freqLabel[sub.frequency] || sub.frequency} (${sub.subcategory})`
    }

    if (name === 'add_recurring_income') {
      const startDate = (input.start_date as string) || today
      const freqLabel: Record<string, string> = { weekly: 'weekly', biweekly: 'bi-weekly', monthly: 'monthly', yearly: 'yearly' }
      const sub = await prisma.subscription.create({
        data: {
          userId,
          name: input.name as string,
          amount: input.amount as number,
          frequency: (input.frequency as string) || 'monthly',
          subcategory: (input.subcategory as string) || 'other',
          entryType: 'income',
          startDate,
          isActive: true,
          notes: (input.notes as string) || '',
        },
      })
      return `Added recurring income: ${sub.name} — $${sub.amount} ${freqLabel[sub.frequency] || sub.frequency}`
    }

    if (name === 'delete_subscription') {
      const query = (input.name as string).toLowerCase()
      const subs = await prisma.subscription.findMany({ where: { userId, isActive: true } })
      const match = subs.find(s => s.name.toLowerCase().includes(query))
      if (!match) return `No subscription found matching "${input.name}". Active: ${subs.map(s => s.name).join(', ') || 'none'}`
      await prisma.subscription.delete({ where: { id: match.id } })
      return `Removed subscription: ${match.name}`
    }

    if (name === 'list_businesses') {
      const businesses = await prisma.business.findMany({
        where: { userId, ...(input.include_archived ? {} : { isActive: true }) },
        orderBy: { createdAt: 'asc' },
        select: { name: true, stage: true, priority: true, conviction: true, isActive: true },
      })
      if (businesses.length === 0) return 'No ventures yet. Temi can add one in Founder OS, or you can create one with create_business.'
      return businesses
        .map(b => `• ${b.name} — ${b.stage}, ${b.priority}${b.conviction ? `, conviction ${b.conviction}/10` : ''}${b.isActive ? '' : ' (archived)'}`)
        .join('\n')
    }

    if (name === 'create_business') {
      const nm = (input.name as string).trim()
      const desc = ((input.description as string) || '').trim()
      if (!nm) return 'Need a name to create a venture.'
      const ventures = await loadVentureLite(userId)
      const existing = findExistingVenture(ventures, nm, desc)
      if (existing) {
        return `That matches existing venture "${existing.name}" (slug/description dedupe) — not creating a duplicate. Use update_business to change it, or link work to "${existing.name}".`
      }
      const created = await prisma.business.create({
        data: {
          userId,
          name: nm,
          description: ((input.description as string) || '').trim(),
          stage: (input.stage as string) || 'idea',
          emoji: (input.emoji as string) || '🚀',
          priority: (input.priority as string) || 'active',
        },
        select: { name: true, stage: true },
      })
      return `Created venture "${created.name}" (${created.stage}) in Founder OS.`
    }

    if (name === 'update_business') {
      const all = await prisma.business.findMany({ where: { userId, isActive: true }, select: { id: true, name: true } })
      const { match, candidates } = fuzzyBusiness(all, input.business_name as string)
      if (!match) {
        if (candidates.length > 1) return `"${input.business_name}" matched several ventures: ${candidates.map(c => c.name).join(', ')}. Which one?`
        return `No active venture matched "${input.business_name}". Active: ${all.map(b => b.name).join(', ') || 'none'}`
      }
      const data: Record<string, unknown> = {}
      if (input.new_name !== undefined) data.name = (input.new_name as string).trim()
      if (input.description !== undefined) data.description = (input.description as string).trim()
      if (input.stage !== undefined) data.stage = input.stage
      if (input.emoji !== undefined) data.emoji = input.emoji
      if (input.priority !== undefined) data.priority = input.priority
      if (input.conviction !== undefined) data.conviction = Math.max(0, Math.min(10, Math.round(input.conviction as number)))
      if (Object.keys(data).length === 0) return `Nothing to update on "${match.name}".`
      const updated = await prisma.business.update({ where: { id: match.id }, data, select: { name: true, stage: true, priority: true } })
      return `Updated "${updated.name}" — stage ${updated.stage}, priority ${updated.priority}.`
    }

    if (name === 'archive_business') {
      const all = await prisma.business.findMany({ where: { userId, isActive: true }, select: { id: true, name: true } })
      const { match, candidates } = fuzzyBusiness(all, input.business_name as string)
      if (!match) {
        if (candidates.length > 1) return `"${input.business_name}" matched several ventures: ${candidates.map(c => c.name).join(', ')}. Which one should I archive?`
        return `No active venture matched "${input.business_name}".`
      }
      await prisma.business.update({ where: { id: match.id }, data: { isActive: false } })
      return `Archived "${match.name}". It's out of the active hub but its data is kept — Temi can restore or permanently delete it from Founder OS.`
    }

    if (name === 'get_pitch_feedback') {
      const ventures = await loadVentureLite(userId)
      const businesses = await prisma.business.findMany({
        where: { userId, isActive: true },
        include: { pitchSessions: { orderBy: { createdAt: 'desc' }, take: 3 } },
      })
      const { match: resolved } = resolveVenture(ventures, {
        query: (input.business_name as string) || '',
        preferFocus: !(input.business_name as string),
      })
      const match = resolved ? businesses.find(b => b.id === resolved.id) : undefined
      if (!match) {
        return `No venture found${input.business_name ? ` matching "${input.business_name}"` : ''}. Available: ${businesses.map(b => b.name).join(', ') || 'none'}`
      }
      const { formatPitchSessionSummary, formatPitchSituationHint } = await import('@/lib/pitch-context')
      if (!match.pitchSessions.length) {
        return `${match.name} has no pitch sessions yet — use save_pitch_session when Temi delivers a pitch.`
      }
      const parts = [`Pitch feedback for ${match.name}:`]
      match.pitchSessions.forEach((s, i) => parts.push(formatPitchSessionSummary(s, i)))
      const hint = formatPitchSituationHint(match.name, match.pitchSessions[0]!)
      if (hint) parts.push(hint)
      return parts.join('\n\n')
    }

    if (name === 'save_pitch_session') {
      const transcript = (input.transcript as string)?.trim() || ''
      if (transcript.length < 40) return 'Transcript too short — need the full spoken pitch (at least ~40 characters).'

      const ventures = await loadVentureLite(userId)
      const { match: resolved } = resolveVenture(ventures, {
        query: (input.business_name as string) || '',
        contextText: transcript,
        preferFocus: !(input.business_name as string),
      })
      if (!resolved) {
        return `No venture found${input.business_name ? ` matching "${input.business_name}"` : ''}. Available: ${ventures.map(b => b.name).join(', ') || 'none'}`
      }
      const match = { id: resolved.id, name: resolved.name }

      const { savePitchSessionForBusiness, normalizePitchType } = await import('@/lib/pitch-analysis')
      const durationSec = (input.duration_seconds as number | undefined)
        ?? Math.max(15, Math.round(transcript.split(/\s+/).length / 2.4))
      const pitchType = normalizePitchType(input.pitch_type as string | undefined, durationSec)

      try {
        const saved = await savePitchSessionForBusiness(match.id, match.name, transcript, pitchType, durationSec)
        const dims = saved.feedback.dimensions
          .map(d => `${d.label} ${d.score}/10`)
          .join(', ')
        return `${saved.summary}\nDimensions: ${dims}\nNext step: ${saved.feedback.nextStep}\nView in Founder OS → Pitch tab (session ${saved.sessionId}).`
      } catch (e) {
        return `Pitch save failed: ${e instanceof Error ? e.message : 'unknown error'}`
      }
    }

    if (name === 'get_business_context') {
      const query = (input.business_name as string).toLowerCase()
      const businesses = await prisma.business.findMany({
        where: { userId, isActive: true },
        include: {
          files: true,
          planDoc: true,
          canvas: true,
          pitchSessions: { orderBy: { createdAt: 'desc' }, take: 3 },
        },
      })
      const match = businesses.find(b => b.name.toLowerCase().includes(query) || query.includes(b.name.toLowerCase()))
      if (!match) {
        const names = businesses.map(b => b.name).join(', ')
        return `No business found matching "${input.business_name}". Available: ${names || 'none'}`
      }
      const { formatPitchSessionSummary } = await import('@/lib/pitch-context')
      const parts: string[] = [`Business: ${match.name} (${match.stage}) — ${match.description}`]
      if (match.planDoc?.content) {
        const preview = match.planDoc.content.slice(0, 600)
        parts.push(`Business plan (excerpt): ${preview}${match.planDoc.content.length > 600 ? '…' : ''}`)
      }
      if (match.canvas) {
        const bmc = match.canvas.bmc as Record<string, string>
        const vp = bmc.valuePropositions || ''
        if (vp) parts.push(`Value proposition: ${vp.slice(0, 300)}`)
      }
      if (match.pitchSessions.length > 0) {
        parts.push(`Pitch practice (last ${match.pitchSessions.length} session${match.pitchSessions.length !== 1 ? 's' : ''}):`)
        match.pitchSessions.forEach((s, i) => {
          parts.push(formatPitchSessionSummary(s, i))
        })
      } else {
        parts.push('No pitch sessions recorded yet.')
      }
      if (match.files.length > 0) {
        parts.push(`Uploaded files (${match.files.length}):`)
        for (const f of match.files) {
          const preview = f.content.slice(0, 400)
          parts.push(`— ${f.name} (${f.fileType}): ${preview}${f.content.length > 400 ? '…' : ''}`)
        }
      } else {
        parts.push('No files uploaded yet.')
      }
      return parts.join('\n\n')
    }

    if (name === 'sync_gmail') {
      return 'Transactions are now imported via bank statement CSV. In the Finance page, click "Import Statement" and upload a CSV export from your online banking. All new transactions will be added as pending for your review.'
    }

    if (name === 'get_shopping_list') {
      const { format: dateFmt } = await import('date-fns')
      const week = dateFmt(new Date(today + 'T12:00:00'), 'yyyy-ww')
      const list = await prisma.shoppingList.findUnique({ where: { userId_week: { userId, week } } })
      type ShoppingItem = { name: string; quantity: string; category: string; checked: boolean }
      const items = (list?.items as ShoppingItem[]) || []
      if (!items.length) return 'Shopping list is empty this week.'
      const unchecked = items.filter(i => !i.checked)
      const checked = items.filter(i => i.checked)
      return `Shopping list (${unchecked.length} remaining, ${checked.length} bought):\n` +
        unchecked.map(i => `  [ ] ${i.name} (${i.quantity})`).join('\n') +
        (checked.length ? '\n  Bought: ' + checked.map(i => i.name).join(', ') : '')
    }

    if (name === 'check_item') {
      const { format: dateFmt } = await import('date-fns')
      const week = dateFmt(new Date(today + 'T12:00:00'), 'yyyy-ww')
      const list = await prisma.shoppingList.findUnique({ where: { userId_week: { userId, week } } })
      type ShoppingItem = { id: string; name: string; quantity: string; category: string; checked: boolean; estimatedCost: number }
      const items = (list?.items as ShoppingItem[]) || []
      const query = (input.item_name as string).toLowerCase()
      const updated = items.map(i => i.name.toLowerCase().includes(query) ? { ...i, checked: true } : i)
      const matched = updated.find(i => i.name.toLowerCase().includes(query))
      if (!matched) return `No item found matching "${input.item_name}"`
      await prisma.shoppingList.update({
        where: { userId_week: { userId, week } },
        data: { items: updated as unknown as never },
      })
      return `Checked off: ${matched.name}`
    }

    if (name === 'delete_savings_goal') {
      const goals = await prisma.savingsGoal.findMany({ where: { userId } })
      const query = (input.name as string).toLowerCase()
      const match = goals.find(g => g.name.toLowerCase().includes(query))
      if (!match) return `No savings goal found matching "${input.name}". Goals: ${goals.map(g => g.name).join(', ') || 'none'}`
      await prisma.savingsGoal.delete({ where: { id: match.id } })
      return `Deleted savings goal: "${match.name}"`
    }

    if (name === 'add_journal_entry') {
      const updates: Record<string, unknown> = {}
      if (input.focus) updates.todaysFocus = input.focus
      if (input.reflection) updates.reflection = input.reflection
      if (input.wins) updates.wins = input.wins
      if (input.challenges) updates.challenges = input.challenges
      if (input.tomorrow_intention) updates.tomorrowIntention = input.tomorrow_intention
      if (input.mood !== undefined) updates.mood = input.mood
      if (input.gratitude) updates.gratitude = input.gratitude
      if (Object.keys(updates).length === 0) return 'No journal fields provided'
      await prisma.journalEntry.upsert({
        where: { userId_date: { userId, date: today } },
        update: updates,
        create: { userId, date: today, todaysFocus: '', brainDump: '', futureVision: '', mood: 5, reflection: '', wins: [], challenges: '', tomorrowIntention: '', gratitude: [], ...updates },
      })
      const parts: string[] = []
      if (input.focus) parts.push(`focus: "${input.focus}"`)
      if (input.wins && (input.wins as string[]).length) parts.push(`${(input.wins as string[]).length} win${(input.wins as string[]).length !== 1 ? 's' : ''}`)
      if (input.reflection) parts.push('reflection')
      if (input.gratitude && (input.gratitude as string[]).length) parts.push(`${(input.gratitude as string[]).length} gratitude item${(input.gratitude as string[]).length !== 1 ? 's' : ''}`)
      if (input.tomorrow_intention) parts.push('tomorrow intention')
      return `Journal updated — ${parts.join(', ') || 'entry saved'}`
    }

    if (name === 'complete_routine') {
      const field = (input.type as string) === 'morning' ? 'morningRoutineDone' : 'eveningRoutineDone'
      await prisma.dailyLog.upsert({
        where: { userId_date: { userId, date: today } },
        update: { [field]: true },
        create: mkLog(userId, today, { [field]: true }),
      })
      return `${input.type === 'morning' ? 'Morning' : 'Evening'} routine marked complete`
    }

    // ── CRM tools ────────────────────────────────────────────────────────────

    if (name === 'add_crm_contact') {
      const bizQuery = (input.business_name as string).toLowerCase()
      const businesses = await prisma.business.findMany({ where: { userId, isActive: true } })
      const biz = businesses.find(b => b.name.toLowerCase().includes(bizQuery) || bizQuery.includes(b.name.toLowerCase()))
      if (!biz) return `No business found matching "${input.business_name}". Available: ${businesses.map(b => b.name).join(', ') || 'none'}`
      const contact = await prisma.crmContact.create({
        data: {
          userId,
          businessId: biz.id,
          name: input.name as string,
          email: (input.email as string) || null,
          phone: (input.phone as string) || null,
          company: (input.company as string) || null,
          role: (input.role as string) || 'lead',
          status: 'active',
          tags: [],
          notes: (input.notes as string) || null,
        },
      })
      return `Added ${contact.role} contact "${contact.name}" to ${biz.name} CRM${contact.email ? ` (${contact.email})` : ''}`
    }

    if (name === 'log_crm_note') {
      const bizQuery = (input.business_name as string).toLowerCase()
      const businesses = await prisma.business.findMany({ where: { userId, isActive: true } })
      const biz = businesses.find(b => b.name.toLowerCase().includes(bizQuery) || bizQuery.includes(b.name.toLowerCase()))
      if (!biz) return `No business found matching "${input.business_name}"`
      const contacts = await prisma.crmContact.findMany({ where: { businessId: biz.id, userId } })
      const contactQuery = (input.contact_name as string).toLowerCase()
      const contact = contacts.find(c => c.name.toLowerCase().includes(contactQuery) || contactQuery.includes(c.name.toLowerCase()))
      if (!contact) return `No contact found matching "${input.contact_name}" in ${biz.name}. Contacts: ${contacts.map(c => c.name).join(', ') || 'none'}`
      await prisma.crmInteraction.create({
        data: {
          userId,
          businessId: biz.id,
          contactId: contact.id,
          type: (input.type as string) || 'note',
          subject: (input.subject as string) || null,
          content: input.content as string,
          keyPoints: (input.key_points as string[]) || [],
          sentiment: (input.sentiment as string) || 'neutral',
          date: today,
        },
      })
      await prisma.crmContact.update({ where: { id: contact.id }, data: { updatedAt: new Date() } })
      const typeLabel: Record<string, string> = { note: 'note', call: 'call log', meeting: 'meeting note', email_sent: 'sent email', email_received: 'received email' }
      return `Logged ${typeLabel[(input.type as string) || 'note'] || 'note'} on "${contact.name}" (${biz.name})`
    }

    if (name === 'get_crm_contacts') {
      const bizQuery = (input.business_name as string).toLowerCase()
      const businesses = await prisma.business.findMany({ where: { userId, isActive: true } })
      const biz = businesses.find(b => b.name.toLowerCase().includes(bizQuery) || bizQuery.includes(b.name.toLowerCase()))
      if (!biz) return `No business found matching "${input.business_name}"`
      const where: Record<string, unknown> = { businessId: biz.id, userId, status: 'active' }
      if (input.role) where.role = input.role
      const contacts = await prisma.crmContact.findMany({ where, orderBy: { updatedAt: 'desc' } })
      if (!contacts.length) return `No contacts in ${biz.name} CRM yet.`
      return contacts.map(c => `${c.name} (${c.role})${c.email ? ` — ${c.email}` : ''}${c.company ? ` @ ${c.company}` : ''}`).join('\n')
    }

    if (name === 'add_crm_deal') {
      const bizQuery = (input.business_name as string).toLowerCase()
      const businesses = await prisma.business.findMany({ where: { userId, isActive: true } })
      const biz = businesses.find(b => b.name.toLowerCase().includes(bizQuery) || bizQuery.includes(b.name.toLowerCase()))
      if (!biz) return `No business found matching "${input.business_name}"`
      let contactId: string | null = null
      if (input.contact_name) {
        const contacts = await prisma.crmContact.findMany({ where: { businessId: biz.id, userId } })
        const q = (input.contact_name as string).toLowerCase()
        const c = contacts.find(c => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()))
        if (c) contactId = c.id
      }
      const deal = await prisma.crmDeal.create({
        data: {
          userId,
          businessId: biz.id,
          contactId,
          title: input.title as string,
          value: input.value ? (input.value as number) : null,
          stage: (input.stage as string) || 'prospect',
          notes: (input.notes as string) || null,
        },
      })
      return `Added deal "${deal.title}" to ${biz.name} pipeline (${deal.stage}${deal.value ? `, $${deal.value.toLocaleString()}` : ''})`
    }

    if (name === 'update_crm_deal') {
      const bizQuery = (input.business_name as string).toLowerCase()
      const businesses = await prisma.business.findMany({ where: { userId, isActive: true } })
      const biz = businesses.find(b => b.name.toLowerCase().includes(bizQuery) || bizQuery.includes(b.name.toLowerCase()))
      if (!biz) return `No business found matching "${input.business_name}"`
      const deals = await prisma.crmDeal.findMany({ where: { businessId: biz.id, userId } })
      const q = (input.deal_title as string).toLowerCase()
      const deal = deals.find(d => d.title.toLowerCase().includes(q) || q.includes(d.title.toLowerCase()))
      if (!deal) return `No deal found matching "${input.deal_title}" in ${biz.name}`
      const updates: Record<string, unknown> = {}
      if (input.stage) updates.stage = input.stage
      if (input.notes) updates.notes = input.notes
      if (input.value !== undefined) updates.value = input.value
      await prisma.crmDeal.update({ where: { id: deal.id }, data: updates })
      return `Updated deal "${deal.title}" → stage: ${input.stage || deal.stage}${input.value ? `, $${(input.value as number).toLocaleString()}` : ''}`
    }

    // ── Phase 7.3 — Web research tools ───────────────────────────────────────
    if (name === 'web_search') {
      const { executeWebSearch } = await import('@/lib/anima/web-tools')
      return executeWebSearch(input)
    }
    if (name === 'web_fetch') {
      const { executeWebFetch } = await import('@/lib/anima/web-tools')
      return executeWebFetch(input)
    }
    if (name === 'web_research') {
      const { executeWebResearch } = await import('@/lib/anima/web-tools')
      return executeWebResearch(input)
    }

    // ── Goal Hierarchy ────────────────────────────────────────────────────────
    if (name === 'add_goal') {
      const goal = await prisma.goal.create({
        data: {
          userId,
          title:       (input.title as string).trim(),
          description: (input.description as string | undefined) || null,
          horizon:     input.horizon as string,
          targetDate:  (input.target_date as string | undefined) || null,
          parentId:    (input.parent_id as string | undefined) || null,
          businessId:  (input.business_id as string | undefined) || null,
          tags:        (input.tags as string[] | undefined) || [],
        },
      })
      return `Goal created: "${goal.title}" [${goal.horizon}] (ID: ${goal.id})`
    }

    if (name === 'list_goals') {
      const horizon = (input.horizon as string | undefined) ?? 'all'
      const status  = (input.status  as string | undefined) ?? 'active'
      const goals = await prisma.goal.findMany({
        where: {
          userId,
          ...(horizon !== 'all' ? { horizon } : {}),
          ...(status  !== 'all' ? { status  } : {}),
        },
        include: { _count: { select: { tasks: true, children: true } } },
        orderBy: [{ horizon: 'asc' }, { createdAt: 'asc' }],
        take: 50,
      })
      if (goals.length === 0) return 'No goals found.'
      return goals.map(g =>
        `[${g.horizon.toUpperCase()}] ${g.title} (${g.status}) — ${g._count.tasks} tasks, ${g._count.children} children | ID: ${g.id}${g.targetDate ? ` | due ${g.targetDate}` : ''}`
      ).join('\n')
    }

    if (name === 'complete_goal') {
      const query = (input.title as string).toLowerCase()
      const goals = await prisma.goal.findMany({ where: { userId, status: 'active' } })
      const match = goals.find(g => g.title.toLowerCase().includes(query) || query.includes(g.title.toLowerCase()))
      if (!match) return `No active goal found matching "${input.title}"`
      await prisma.goal.update({ where: { id: match.id }, data: { status: 'done' } })
      return `Marked done: "${match.title}" [${match.horizon}]`
    }

    if (name === 'create_curriculum') {
      const topic         = (input.topic as string).trim()
      const weeks         = Math.min(12, (input.weeks as number | undefined) ?? 4)
      const weeklyThemes  = input.weekly_themes as string[]
      const weeklyTasks   = input.weekly_tasks as string[][]
      const category      = (input.category as string | undefined) || 'learning'
      const businessId    = (input.business_id as string | undefined) || null

      // Create mission
      const mission = await prisma.goal.create({
        data: { userId, title: `Learn ${topic}`, horizon: 'mission', tags: ['learning', topic.toLowerCase()], businessId },
      })
      // Create goal under mission
      const goal = await prisma.goal.create({
        data: { userId, title: `${topic} — ${weeks}-week curriculum`, horizon: 'goal', parentId: mission.id, tags: ['learning'], businessId },
      })

      const created: string[] = [`Mission: "${mission.title}"`, `Goal: "${goal.title}"`]
      let taskCount = 0

      for (let w = 0; w < Math.min(weeks, weeklyThemes.length, weeklyTasks.length); w++) {
        const weekStart = new Date()
        weekStart.setDate(weekStart.getDate() + w * 7)
        const weekDate = weekStart.toISOString().slice(0, 10)
        const theme = weeklyThemes[w]

        // Milestone per week
        const milestone = await prisma.goal.create({
          data: { userId, title: `Week ${w + 1}: ${theme}`, horizon: 'milestone', parentId: goal.id, targetDate: weekDate, tags: ['learning'], businessId },
        })

        // Tasks per week — deduplicate against existing
        const tasks = weeklyTasks[w] || []
        const existingTitles = new Set(
          (await prisma.task.findMany({ where: { userId, title: { in: tasks } } })).map(t => t.title)
        )
        for (const title of tasks) {
          if (existingTitles.has(title)) continue
          await prisma.task.create({
            data: { userId, title, category, priority: 'medium', date: weekDate, goalId: milestone.id, businessId, tags: ['learning', topic.toLowerCase()] },
          })
          taskCount++
        }
        created.push(`  Milestone W${w + 1}: "${milestone.title}" — ${tasks.length - existingTitles.size} tasks on ${weekDate}`)
      }

      return `Curriculum built for "${topic}":\n${created.join('\n')}\n${taskCount} tasks created total, properly dated across ${weeks} weeks.`
    }

    if (name === 'create_revenue_plan') {
      const targetAmount = Number(input.target_amount)
      const targetDate = (input.target_date as string).trim()
      if (!targetAmount || !targetDate) return 'target_amount and target_date are required.'

      let businessId: string | null = null
      let linkNote = ''
      if (input.business_name) {
        const bizs = await loadVentureLite(userId)
        const { match } = fuzzyBusiness(bizs, input.business_name as string)
        if (match) {
          businessId = match.id
          linkNote = ` → linked to ${match.name}`
        }
      }

      const monthly = (input.monthly_milestones as Array<{ title: string; target_amount: number; due_date: string }>) || []
      const initial = (input.initial_tasks as Array<{ title: string; date?: string; priority?: string }>) || []
      if (monthly.length === 0) return 'Provide at least one monthly_milestone.'
      if (initial.length < 3) return 'Provide at least 3 initial_tasks.'

      const mission = await prisma.goal.create({
        data: {
          userId,
          title: `Earn $${targetAmount.toLocaleString('en-CA')} by ${targetDate}`,
          horizon: 'mission',
          targetDate,
          businessId,
          tags: ['revenue', 'entrepreneurship'],
          description: (input.plan_summary as string | undefined) || null,
        },
      })
      const goal = await prisma.goal.create({
        data: {
          userId,
          title: `Revenue plan — $${targetAmount.toLocaleString('en-CA')}`,
          horizon: 'goal',
          parentId: mission.id,
          targetDate,
          businessId,
          tags: ['revenue'],
        },
      })

      const created: string[] = [`Mission: "${mission.title}"`, `Goal: "${goal.title}"`]
      let firstMilestoneId = ''
      for (const m of monthly) {
        const milestone = await prisma.goal.create({
          data: {
            userId,
            title: m.title,
            horizon: 'milestone',
            parentId: goal.id,
            targetDate: m.due_date,
            businessId,
            tags: ['revenue'],
            description: `Target: $${m.target_amount.toLocaleString('en-CA')}`,
          },
        })
        if (!firstMilestoneId) firstMilestoneId = milestone.id
        created.push(`  Milestone: "${milestone.title}" (due ${m.due_date})`)
      }

      const existingTitles = new Set(
        (await prisma.task.findMany({ where: { userId } })).map(t => t.title),
      )
      let taskCount = 0
      for (const t of initial) {
        const title = t.title.trim()
        if (!title || existingTitles.has(title)) continue
        await prisma.task.create({
          data: {
            userId,
            title,
            category: 'entrepreneurship',
            priority: (t.priority as string) || 'high',
            date: t.date || today,
            goalId: firstMilestoneId || null,
            businessId,
            tags: ['revenue', 'entrepreneurship'],
          },
        })
        existingTitles.add(title)
        taskCount++
      }

      const end = new Date(targetDate + 'T12:00:00')
      const start = new Date(today + 'T12:00:00')
      const daysLeft = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000))
      const daily = Math.round(targetAmount / daysLeft)

      return `Revenue plan saved${linkNote}: $${targetAmount.toLocaleString('en-CA')} by ${targetDate} (~$${daily}/day over ${daysLeft} days).\n${created.join('\n')}\n${taskCount} tasks created. View in Tasks and goal hierarchy.`
    }

    if (name === 'update_business_canvas') {
      const query = ((input.business_name as string) || '').toLowerCase()
      const businesses = await prisma.business.findMany({
        where: { userId, isActive: true },
        include: { canvas: true },
      })
      const match = query
        ? businesses.find(b => b.name.toLowerCase().includes(query) || query.includes(b.name.toLowerCase()))
        : businesses.find(b => b.priority === 'focus') ?? businesses[0]
      if (!match) {
        return `No venture found${query ? ` matching "${input.business_name}"` : ''}. Available: ${businesses.map(b => b.name).join(', ') || 'none'}`
      }

      const bmcIn = (input.bmc as Record<string, string> | undefined) ?? {}
      const vpcIn = (input.vpc as Record<string, string> | undefined) ?? {}
      if (!Object.keys(bmcIn).length && !Object.keys(vpcIn).length) {
        return 'Provide at least one bmc or vpc field to update.'
      }

      const existingBmc = (match.canvas?.bmc as Record<string, string> | null) ?? {}
      const existingVpc = (match.canvas?.vpc as Record<string, string> | null) ?? {}
      const nextBmc = { ...existingBmc, ...bmcIn }
      const nextVpc = { ...existingVpc, ...vpcIn }

      await prisma.businessCanvas.upsert({
        where: { businessId: match.id },
        update: {
          ...(Object.keys(bmcIn).length ? { bmc: nextBmc } : {}),
          ...(Object.keys(vpcIn).length ? { vpc: nextVpc } : {}),
        },
        create: { businessId: match.id, bmc: nextBmc, vpc: nextVpc },
      })

      const updated = [...Object.keys(bmcIn), ...Object.keys(vpcIn).map(k => `vpc.${k}`)]
      return `Canvas updated for ${match.name}: ${updated.join(', ')}. Open Founder OS → Canvases to review.`
    }

    if (name === 'save_venture_note') {
      const { stripUnsafeHtml } = await import('@/lib/venture-note-refs')
      const ventures = await loadVentureLite(userId)
      const { match } = resolveVenture(ventures, {
        query: (input.business_name as string) || '',
        preferFocus: !(input.business_name as string),
      })
      if (!match) return `No venture matched. Active: ${ventures.map(v => v.name).join(', ') || 'none'}`
      const title = ((input.title as string) || 'Untitled').trim()
      const content = stripUnsafeHtml((input.content as string) || '')
      const noteId = input.note_id as string | undefined
      if (noteId) {
        const updated = await prisma.businessNote.update({
          where: { id: noteId },
          data: { title, content },
        })
        return `Notepad updated: "${updated.title}" on ${match.name}. Open Founder OS → Notepad.`
      }
      const created = await prisma.businessNote.create({
        data: { businessId: match.id, title, content },
      })
      return `Notepad note created: "${created.title}" on ${match.name} (ID ${created.id}). Open Founder OS → Notepad.`
    }

    // ── Live Watch ────────────────────────────────────────────────────────────
    if (name === 'watch_live') {
      const topic = input.topic as string
      const searchQuery = input.search_query as string
      const durationMin = Math.min(480, (input.duration_minutes as number | undefined) ?? 120)
      const expiresAt = new Date(Date.now() + durationMin * 60 * 1000)
      // Cancel any existing active watches for clean state
      await prisma.animaWatch.updateMany({ where: { userId, active: true }, data: { active: false } })
      await prisma.animaWatch.create({ data: { userId, topic, searchQuery, expiresAt } })
      return `Watch set on "${topic}" — will alert you when something changes, for the next ${durationMin} minutes.`
    }

    // ── Phase 7.6 — Queue autonomous task ────────────────────────────────────
    if (name === 'queue_agent_task') {
      const task = await prisma.agentTask.create({
        data: {
          userId,
          title:       input.title as string,
          description: (input.description as string) || '',
          status:      'queued',
        },
      })
      // Kick off the runner in the background (non-blocking)
      import('@/lib/anima/agent-runner').then(({ runAgentTask }) => {
        runAgentTask(task.id).catch(e => console.error('[agent] Task failed:', e))
      }).catch(() => {})
      return `Queued task "${task.title}" (ID: ${task.id}). I'll work on it independently and save findings to memory. You can check progress at /anima/tasks.`
    }

    if (name === 'sc_log_meeting') {
      const text = String(input.meeting_text ?? '').trim()
      if (!text) return 'No meeting text provided.'
      const parseRes = await fetch(`${BASE_URL}/api/sc/meetings/parse`, {
        method: 'POST',
        headers: await internalHeaders(userId, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ text }),
      })
      if (!parseRes.ok) {
        const err = await parseRes.json().catch(() => ({})) as { error?: string }
        if (err.error === 'not_a_meeting') return 'That text does not look like a meeting recap — nothing was logged.'
        return 'Could not parse the meeting recap right now — try again in a moment.'
      }
      const { parsed, matchedContactId, matchedContactName } = await parseRes.json() as {
        parsed: {
          clientName: string | null; date: string | null; quickRecap: string; summary: string
          keyPoints: string[]; nextSteps: { person: string; items: string[] }[]
          suggestedFollowUp: { title: string; daysFromNow: number } | null
        }
        matchedContactId: string | null
        matchedContactName: string | null
      }
      const clientName = (input.client_name as string | undefined)?.trim() || parsed.clientName || matchedContactName || ''
      // The client's own action items go on their list; everyone else's are the advisor's
      const clientTaskTitles: string[] = []
      const advisorTaskTitles: string[] = []
      const clientLower = (matchedContactName || clientName).toLowerCase()
      for (const step of parsed.nextSteps ?? []) {
        const isClient = !!clientLower && step.person.toLowerCase().split(/\s+/).some(t => t && clientLower.includes(t))
        for (const item of step.items ?? []) (isClient ? clientTaskTitles : advisorTaskTitles).push(item)
      }
      let followUp: { createReminder: true; remindAt: string; reminderTitle: string } | undefined
      if (parsed.suggestedFollowUp) {
        const d = new Date(today + 'T09:00:00')
        d.setDate(d.getDate() + Math.max(1, parsed.suggestedFollowUp.daysFromNow || 3))
        followUp = { createReminder: true, remindAt: d.toISOString(), reminderTitle: parsed.suggestedFollowUp.title }
      }
      const saveRes = await fetch(`${BASE_URL}/api/sc/meetings`, {
        method: 'POST',
        headers: await internalHeaders(userId, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          contactId: matchedContactId ?? undefined,
          newClientName: matchedContactId ? undefined : (clientName || undefined),
          date: parsed.date ?? undefined,
          quickRecap: parsed.quickRecap,
          summary: parsed.summary,
          keyPoints: parsed.keyPoints,
          clientTaskTitles,
          advisorTaskTitles,
          ...(followUp ?? {}),
        }),
      })
      if (!saveRes.ok) return 'Parsed the recap but could not save the meeting — try again.'
      const saved = await saveRes.json() as { reminderId?: string }
      const who = matchedContactName || clientName || 'the client'
      const itemCount = clientTaskTitles.length + advisorTaskTitles.length
      return `Meeting logged for ${who}: "${parsed.quickRecap.slice(0, 110)}". ${itemCount} action item(s) captured${saved.reminderId ? ', follow-up scheduled' : ''}. It lives on their profile under Clients.`
    }

    if (name === 'sc_schedule_followup') {
      const { resolveScContact, createScFollowUp } = await import('@/lib/sc/actions')
      const remindOn = String(input.remind_on ?? '')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(remindOn)) return 'remind_on must be a yyyy-MM-dd date.'
      const resolved = await resolveScContact(userId, { contactName: String(input.client_name ?? '') })
      if ('error' in resolved) {
        return `${resolved.error}${resolved.candidates.length ? ` Closest matches: ${resolved.candidates.map(c => c.name).join(', ')}.` : ''}`
      }
      const category = input.category === 'post_pitch' ? ('post_pitch' as const) : ('normal' as const)
      const created = await createScFollowUp(userId, {
        contactId: resolved.contact.id,
        remindAt: new Date(remindOn + 'T09:00:00'),
        category,
      })
      if ('error' in created) return `Could not schedule the follow-up: ${created.error}`
      return `Follow-up scheduled with ${resolved.contact.name} for ${remindOn} — it's on the Follow-ups page and the task list.`
    }

    if (name === 'sc_log_client_note') {
      const { resolveScContact, logScClientNote } = await import('@/lib/sc/actions')
      const note = String(input.note ?? '').trim()
      if (!note) return 'No note content provided.'
      const resolved = await resolveScContact(userId, { contactName: String(input.client_name ?? '') })
      if ('error' in resolved) {
        return `${resolved.error}${resolved.candidates.length ? ` Closest matches: ${resolved.candidates.map(c => c.name).join(', ')}.` : ''}`
      }
      const logged = await logScClientNote(userId, { contactId: resolved.contact.id, note })
      if ('error' in logged) return `Could not log the note: ${logged.error}`
      return `Note logged on ${resolved.contact.name}'s record.`
    }

    if (name === 'open_website') {
      const site = String(input.site ?? '').trim()
      if (!site) return 'No website specified.'
      // Looks like a bare domain or URL → open directly
      const cleaned = site.replace(/^the\s+|\s+website$/gi, '').trim()
      const domainish = cleaned.match(/^(https?:\/\/)?([a-z0-9-]+(\.[a-z0-9-]+)+)(\/\S*)?$/i)
      if (domainish) {
        const url = domainish[1] ? cleaned : `https://${cleaned}`
        return `Opening ${domainish[2]} in a new tab. URL: ${url}`
      }
      // Resolve a name ("the WWE website") to its official site via search
      const { executeWebSearch } = await import('@/lib/anima/web-tools')
      const results = await executeWebSearch({ query: `${cleaned} official website`, max_results: 3 })
      const url = results.match(/\]\((https?:\/\/[^)]+)\)/)?.[1]
      if (!url) return `Could not find a website for "${site}".`
      const host = url.match(/^https?:\/\/([^/]+)/)?.[1] ?? url
      return `Opening ${host} in a new tab. URL: ${url}`
    }

    if (name === 'send_to_phone') {
      const message = String(input.message ?? '').trim()
      if (!message) return 'No message provided.'
      const url = typeof input.url === 'string' && /^https?:\/\//.test(input.url) ? input.url : undefined
      const { sendWebPush } = await import('@/lib/anima/push')
      const result = await sendWebPush(userId, { body: message, url })
      if (result.subscribed === 0) {
        return 'No phone is linked yet — open Manifest on their phone and enable notifications (the install card on the home screen) to link it.'
      }
      if (result.sent === 0) return 'The push could not be delivered — their device may be offline.'
      // Log it as a proactive event so it appears in Recent Events
      prisma.proactiveEvent.create({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data: { userId, type: 'voice_ping', text: message, payload: { url: url ?? null } as any },
      }).catch(() => {})
      return `Pinged to their phone: "${message.slice(0, 80)}"${url ? ' (with link)' : ''}.`
    }

    if (name === 'schedule_ping') {
      const message = String(input.message ?? '').trim()
      if (!message) return 'No message provided for the ping.'

      const minutesFromNow  = typeof input.minutes_from_now === 'number' ? input.minutes_from_now : null
      const atTime          = typeof input.at_time === 'string' ? input.at_time.trim() : null
      const searchQuery     = typeof input.search_query === 'string' && input.search_query.trim() ? input.search_query.trim() : null
      const url             = typeof input.url === 'string' && input.url.trim() ? input.url.trim() : null

      // __utcOffsetMinutes is injected by the route for at_time HH:mm resolution
      const utcOffsetMinutes = typeof input.__utcOffsetMinutes === 'number' ? input.__utcOffsetMinutes : null

      const now = new Date()
      let dueAt: Date

      if (minutesFromNow !== null) {
        const clamped = Math.max(1, Math.min(minutesFromNow, 7 * 24 * 60))
        dueAt = new Date(now.getTime() + clamped * 60 * 1000)
      } else if (atTime !== null) {
        // Full ISO datetime — parse directly
        if (atTime.includes('T') || atTime.match(/^\d{4}-\d{2}-\d{2}/)) {
          const parsed = new Date(atTime)
          if (isNaN(parsed.getTime())) return `Invalid datetime: "${atTime}". Use "HH:mm" or ISO format.`
          dueAt = parsed
        } else {
          // "HH:mm" — interpret as the user's local time using the injected UTC offset
          const hmMatch = atTime.match(/^(\d{1,2}):(\d{2})$/)
          if (!hmMatch) return `Invalid time format: "${atTime}". Use "HH:mm" (24-hour) or include a full date.`
          const h = parseInt(hmMatch[1], 10)
          const m = parseInt(hmMatch[2], 10)
          if (h < 0 || h > 23 || m < 0 || m > 59) return `Time out of range: "${atTime}".`

          if (utcOffsetMinutes !== null) {
            // Build the target time in user's local timezone via the known UTC offset.
            // User's local "now" in epoch minutes = now.getTime()/60000 + utcOffsetMinutes
            // Local midnight today (user's date) = floor that to the start of user's local day
            const nowLocalMinutes = Math.floor(now.getTime() / 60000) + utcOffsetMinutes
            const localMidnight   = Math.floor(nowLocalMinutes / (24 * 60)) * (24 * 60)  // minutes since epoch of local midnight
            const targetLocalMin  = localMidnight + h * 60 + m
            let targetEpochMs     = (targetLocalMin - utcOffsetMinutes) * 60 * 1000
            // If that target is already past (within the next minute), schedule for tomorrow
            if (targetEpochMs <= now.getTime() + 60 * 1000) {
              targetEpochMs += 24 * 60 * 60 * 1000
            }
            dueAt = new Date(targetEpochMs)
          } else {
            // No offset available — fall back to server local time (same timezone as Railway)
            const candidate = new Date(now)
            candidate.setHours(h, m, 0, 0)
            if (candidate.getTime() <= now.getTime() + 60 * 1000) {
              candidate.setDate(candidate.getDate() + 1)
            }
            dueAt = candidate
          }
        }
      } else {
        return 'Please specify either minutes_from_now or at_time so I know when to ping you.'
      }

      await prisma.scheduledPing.create({
        data: { userId, message, searchQuery, url, dueAt },
      })

      // Human-readable fire time: prefer user-local rendering if offset is known
      let humanTime: string
      if (utcOffsetMinutes !== null) {
        const localMs   = dueAt.getTime() + utcOffsetMinutes * 60 * 1000
        const localDate = new Date(localMs)
        const hh        = String(localDate.getUTCHours()).padStart(2, '0')
        const mm        = String(localDate.getUTCMinutes()).padStart(2, '0')
        // Show "today" vs "tomorrow" vs full date
        const nowLocalMs  = now.getTime() + utcOffsetMinutes * 60 * 1000
        const nowDate     = new Date(nowLocalMs)
        const sameDay     = localDate.getUTCFullYear() === nowDate.getUTCFullYear()
                         && localDate.getUTCMonth()    === nowDate.getUTCMonth()
                         && localDate.getUTCDate()     === nowDate.getUTCDate()
        const nextDay     = new Date(nowLocalMs + 24 * 60 * 60 * 1000)
        const isNextDay   = localDate.getUTCFullYear() === nextDay.getUTCFullYear()
                         && localDate.getUTCMonth()    === nextDay.getUTCMonth()
                         && localDate.getUTCDate()     === nextDay.getUTCDate()
        const hour12      = localDate.getUTCHours() % 12 || 12
        const ampm        = localDate.getUTCHours() < 12 ? 'AM' : 'PM'
        const timeStr     = `${hour12}:${mm} ${ampm}`
        humanTime = sameDay ? `${timeStr} today` : isNextDay ? `${timeStr} tomorrow` : `${hh}:${mm} on ${localDate.toISOString().slice(0, 10)}`
      } else {
        humanTime = dueAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      }

      return `Ping scheduled for ${humanTime}.`
    }

    return `Unknown tool: ${name}`
  } catch (e) {
    console.error(`Tool ${name} failed:`, e)
    return `Failed to execute ${name}`
  }
}

// ── Multi-tenant tool gating ──────────────────────────────────────────────────
// Every tool maps to what grants it: 'always' (every user), 'owner' (platform
// owner only — singleton integrations like Google/Gmail/Miro run on the owner's
// tokens, and autonomous agents are owner infrastructure), or a moduleKey from
// lib/user-modules.ts (tool available only while that module is enabled for the
// user). Tools missing from this map default to OWNER-ONLY so a future tool can
// never leak to client accounts by omission.
export const TOOL_MODULE_REQUIREMENTS: Record<string, string> = {
  // Universal primitives — every template seeds tasks, goals, habits, notes
  add_task: 'always', complete_task: 'always', edit_task: 'always',
  add_goal: 'always', list_goals: 'always', complete_goal: 'always',
  save_note: 'always',
  complete_habit: 'always', add_habit: 'always', edit_habit: 'always', delete_habit: 'always',
  web_search: 'always', web_fetch: 'always',
  open_website: 'always', send_to_phone: 'always', schedule_ping: 'always', render: 'always',

  // Personal finance tracker module
  add_transaction: 'finance', log_finance: 'finance', delete_transaction: 'finance',
  edit_transaction: 'finance',
  add_savings_goal: 'finance', update_savings_goal: 'finance', delete_savings_goal: 'finance',
  add_subscription: 'finance', add_recurring_income: 'finance', delete_subscription: 'finance',

  // Personal wellness / daily tracking modules
  log_sleep: 'wellness', log_mood: 'wellness', log_weight: 'wellness', log_water: 'wellness',
  update_daily_log: 'wellness', complete_routine: 'wellness',
  log_workout: 'fitness',
  log_meal: 'nutrition', delete_meal: 'nutrition',
  get_shopping_list: 'nutrition', check_item: 'nutrition',
  log_urge: 'dopamine', set_detox_start: 'dopamine',
  save_brain_dump: 'braindump',
  add_journal_entry: 'journal',

  // Founder venture workspace (Temi's startup CRM/canvas/pitch — NOT the SC CRM)
  get_business_context: 'founder', get_pitch_feedback: 'founder', save_pitch_session: 'founder',
  list_businesses: 'founder', create_business: 'founder', update_business: 'founder',
  archive_business: 'founder',
  add_crm_contact: 'founder', log_crm_note: 'founder', get_crm_contacts: 'founder',
  add_crm_deal: 'founder', update_crm_deal: 'founder',
  update_business_canvas: 'founder', save_venture_note: 'founder',
  create_curriculum: 'founder', create_revenue_plan: 'founder',

  // Google tools are per-user since per-user OAuth (each account links its own
  // Calendar/Gmail in Settings); they report "not connected" when unlinked.
  get_calendar: 'always', add_calendar_event: 'always',
  get_emails: 'always', send_email: 'always',
  // Shoks Capital practice tools — require the SC CRM module
  sc_log_meeting: 'sc-clients',
  sc_schedule_followup: 'sc-clients',
  sc_log_client_note: 'sc-clients',

  // Owner-token integrations + autonomous agents
  sync_gmail: 'owner',
  create_miro_card: 'owner',
  web_research: 'anima-tasks', queue_agent_task: 'anima-tasks', watch_live: 'anima-tasks',
}

/** Filter the voice toolset down to what this user's modules + role grant. */
export function filterToolsForUser<T extends { name: string }>(
  tools: T[],
  enabledModuleKeys: string[],
  isOwner: boolean,
): T[] {
  const enabled = new Set(enabledModuleKeys)
  return tools.filter(t => {
    const req = TOOL_MODULE_REQUIREMENTS[t.name] ?? 'owner'
    if (req === 'always') return true
    if (req === 'owner') return isOwner
    return enabled.has(req)
  })
}
