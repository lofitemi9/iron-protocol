/**
 * Master module registry.
 * Each entry defines a module that can be assigned to any user.
 * The `moduleKey` maps to UserModule.moduleKey in the DB.
 */

export type ModuleDef = {
  moduleKey: string
  label: string
  href: string
  icon: string   // lucide icon name
  description: string
}

export const MODULE_REGISTRY: ModuleDef[] = [
  // ── Iron Protocol (personal) modules ──────────────────────────────────────────
  { moduleKey: 'home',         label: 'Home',      href: '/',              icon: 'LayoutDashboard', description: 'Daily dashboard' },
  { moduleKey: 'tasks',        label: 'Tasks',     href: '/tasks',         icon: 'CheckSquare',     description: 'Task management' },
  { moduleKey: 'founder',      label: 'Founder',   href: '/founder',       icon: 'Briefcase',       description: 'Venture workspace' },
  { moduleKey: 'finance',      label: 'Finance',   href: '/finance',       icon: 'TrendingUp',      description: 'Financial tracking' },
  { moduleKey: 'coach',        label: 'Chat',      href: '/coach',         icon: 'MessageCircle',   description: 'AI coach chat' },
  { moduleKey: 'fitness',      label: 'Gym',       href: '/fitness',       icon: 'Dumbbell',        description: 'Workout tracking' },
  { moduleKey: 'nutrition',    label: 'Food',      href: '/nutrition',     icon: 'ShoppingBasket',  description: 'Nutrition tracking' },
  { moduleKey: 'braindump',    label: 'Dump',      href: '/braindump',     icon: 'Brain',           description: 'Brain dump' },
  { moduleKey: 'dopamine',     label: 'Detox',     href: '/dopamine',      icon: 'Shield',          description: 'Dopamine detox' },
  { moduleKey: 'wellness',     label: 'Wellness',  href: '/wellness',      icon: 'Heart',           description: 'Wellness tracking' },
  { moduleKey: 'journal',      label: 'Journal',   href: '/journal',       icon: 'BookOpen',        description: 'Daily journal' },
  { moduleKey: 'class-notes',  label: 'Classes',   href: '/class-notes',   icon: 'GraduationCap',   description: 'Class transcripts' },
  { moduleKey: 'history',      label: 'History',   href: '/history',       icon: 'Clock',           description: 'Chat history' },
  { moduleKey: 'anima-memory', label: 'Memory',    href: '/anima/memory',  icon: 'Database',        description: 'Anima memory files' },
  { moduleKey: 'anima-tasks',  label: 'Agent',     href: '/anima/tasks',   icon: 'Bot',             description: 'Autonomous agent' },

  // ── Shoks Capital modules (advisory tenant) ──────────────────────────────────────────
  { moduleKey: 'sc-today',     label: 'Today',     href: '/sc/today',      icon: 'LayoutDashboard', description: 'Daily ops snapshot' },
  { moduleKey: 'sc-clients',   label: 'Clients',   href: '/sc/clients',    icon: 'Users',           description: 'Client CRM' },
  { moduleKey: 'sc-followups', label: 'Follow-ups',href: '/sc/followups',  icon: 'Bell',            description: 'Follow-up queue' },
  { moduleKey: 'sc-broadcast', label: 'Broadcast', href: '/sc/broadcast',  icon: 'Radio',           description: 'Mon/Fri broadcasts' },
  { moduleKey: 'sc-content',   label: 'Content',   href: '/sc/content',    icon: 'Video',           description: 'Content dashboard' },
  { moduleKey: 'sc-intake',    label: 'Intake',    href: '/sc/intake',     icon: 'ClipboardList',   description: 'Client intake form' },
  { moduleKey: 'sc-market',     label: 'Market',    href: '/sc/market',     icon: 'BarChart2',       description: 'Market news & learning' },
  { moduleKey: 'sc-analytics',  label: 'Analytics', href: '/sc/analytics',  icon: 'PieChart',        description: 'Business health metrics' },
  { moduleKey: 'sc-advisor',    label: 'Advisor',   href: '/sc/advisor',    icon: 'MessageCircle',   description: 'AI business advisor chat' },
  { moduleKey: 'sc-finance',    label: 'Finance',   href: '/sc/finance',    icon: 'TrendingUp',      description: 'Business finance — P&L, ledger, trends' },
  { moduleKey: 'sc-tools',      label: 'Tools',     href: '/sc/tools',      icon: 'Calculator',      description: 'Financial calculators — retirement (US/UK/Canada), tax, capital gains, Social Security, FX' },
  { moduleKey: 'sc-news',       label: 'News',      href: '/sc/news',       icon: 'Newspaper',       description: 'Market headlines with AI analysis for your practice' },
  { moduleKey: 'sc-meetings',   label: 'Meetings',  href: '/sc/meetings',   icon: 'CalendarClock',   description: 'Upcoming meetings + logged meeting history' },

  // ── Shared module (all templates) ─────────────────────────────────────────
  { moduleKey: 'automations',   label: 'Automations', href: '/automations', icon: 'Workflow',        description: 'Custom voice routines — trigger phrases that run your own action sequences' },
]

export const MODULE_BY_KEY = Object.fromEntries(MODULE_REGISTRY.map(m => [m.moduleKey, m]))

/** Default modules for a fresh Iron Protocol user (the owner's full set).
 *  journal + wellness removed 2026-06-12 (owner's request) — both stay in MODULE_REGISTRY,
 *  fully templated with data/API/routes intact, shippable to any future client.
 *  Voice context/tools/tutorial/help all follow these module lists automatically. */
export const IRON_PROTOCOL_MODULES = [
  'tasks', 'founder', 'finance', 'coach', 'fitness', 'nutrition',
  'braindump', 'dopamine', 'class-notes',
  'history', 'anima-memory', 'anima-tasks', 'automations',
]

/** Default modules for a Shoks Capital user (business OS + tasks).
 *  sc-analytics removed 2026-06-11 — merged into the sc-today dashboard (client request);
 *  /sc/analytics redirects there. journal removed 2026-06-11 (client request — not relevant
 *  to his professional focus). finance removed 2026-06-11 — replaced by sc-finance (dedicated
 *  Business Finance page at /sc/finance; Accounting tab moved out of sc-tools).
 *  Data + API routes retained for all removed modules. */
export const SHOKS_CAPITAL_MODULES = [
  'sc-today', 'sc-clients', 'sc-followups', 'sc-broadcast',
  'sc-content', 'sc-intake', 'sc-market', 'sc-advisor', 'sc-finance', 'sc-tools',
  'sc-news', 'sc-meetings',
  'tasks', 'automations',
]
