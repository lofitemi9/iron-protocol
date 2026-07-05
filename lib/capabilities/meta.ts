export type CapabilityMeta = { label: string; category: string; example: string; icon: string }
export type Capability = CapabilityMeta & { toolName: string }

/**
 * Client-facing presentation layer over the tool registry. This is the ONLY
 * place capability copy lives — the catalog, ambient hints, and "what can you
 * do?" all derive from it. Keys MUST be real ALFRED_TOOLS names (drift-tested).
 * Icon strings are lucide-react icon names.
 */
export const CAPABILITY_META: Record<string, CapabilityMeta> = {
  // Planning
  add_task:       { label: 'Add a task',        category: 'Planning', example: 'Add a task to email the accountant tomorrow', icon: 'CheckSquare' },
  complete_task:  { label: 'Complete a task',   category: 'Planning', example: 'Mark "email the accountant" as done',          icon: 'Check' },
  edit_task:      { label: 'Reschedule a task', category: 'Planning', example: 'Move my gym task to Friday',                    icon: 'PencilLine' },
  add_goal:       { label: 'Set a goal',        category: 'Planning', example: 'Set a goal to sign 3 new clients this quarter', icon: 'Target' },
  list_goals:     { label: 'Review my goals',   category: 'Planning', example: 'Show me my active goals',                       icon: 'ListChecks' },
  save_note:      { label: 'Save a note',       category: 'Planning', example: 'Save a note: prospect prefers Zoom over phone', icon: 'StickyNote' },

  // Habits
  add_habit:      { label: 'Add a habit',       category: 'Habits',   example: 'Add a habit: read 20 minutes every morning',    icon: 'Repeat' },
  complete_habit: { label: 'Log a habit',       category: 'Habits',   example: 'I did my morning workout',                      icon: 'Flame' },

  // Finance
  add_transaction:{ label: 'Log a transaction', category: 'Finance',  example: 'Log a $40 lunch expense',                       icon: 'DollarSign' },

  // Research & reminders
  web_search:     { label: 'Search the web',    category: 'Research', example: 'Search the web for this week’s CPI print',      icon: 'Search' },
  schedule_ping:  { label: 'Remind me',         category: 'Reminders',example: 'Remind me to call the client at 3pm',           icon: 'BellRing' },
  send_to_phone:  { label: 'Send to my phone',  category: 'Reminders',example: 'Send that link to my phone',                    icon: 'Smartphone' },

  // Daily logging
  log_sleep:      { label: 'Log sleep',         category: 'Daily',    example: 'Log 7 hours of sleep, quality 4',               icon: 'Moon' },
  log_meal:       { label: 'Log a meal',        category: 'Daily',    example: 'Log lunch: chicken and rice',                   icon: 'Utensils' },
  log_workout:    { label: 'Log a workout',     category: 'Daily',    example: 'Log a 45 minute push workout',                  icon: 'Dumbbell' },
}

/** Pure: capabilities for the tools this user was granted, in input order. */
export function resolveCapabilities(
  tools: { name: string }[],
  meta: Record<string, CapabilityMeta> = CAPABILITY_META,
): Capability[] {
  return tools.filter(t => meta[t.name]).map(t => ({ toolName: t.name, ...meta[t.name] }))
}
