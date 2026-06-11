import type { Prisma } from '@/app/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { IRON_PROTOCOL_MODULES, SHOKS_CAPITAL_MODULES } from '@/lib/user-modules'

export type ClientTemplate = {
  id: string
  name: string
  description: string
  moduleKeys: string[]
  defaultConfig: {
    aiName: string
    accentColor: string
    businessName: string
    theme?: Prisma.InputJsonValue
  }
  starterHabits?: Array<{
    name: string
    icon: string
    category: string
    targetDaysPerWeek: number
    order: number
  }>
  starterGoals?: Array<{
    title: string
    description?: string
    horizon: string
    tags: string[]
  }>
}

export const TEMPLATES: Record<string, ClientTemplate> = {
  iron_protocol: {
    id: 'iron_protocol',
    name: 'Iron Protocol',
    description: 'Personal OS — productivity, fitness, finance, entrepreneurship',
    moduleKeys: IRON_PROTOCOL_MODULES,
    defaultConfig: {
      aiName: 'Anima',
      accentColor: '#C8A048',
      businessName: '',
    },
    starterHabits: [
      { name: 'Morning Routine', icon: '🌅', category: 'discipline', targetDaysPerWeek: 7, order: 0 },
      { name: 'Work Out',        icon: '💪', category: 'fitness',    targetDaysPerWeek: 5, order: 1 },
      { name: 'Read / Learn',    icon: '📖', category: 'learning',   targetDaysPerWeek: 7, order: 2 },
      { name: 'Track Spending',  icon: '💰', category: 'finance',    targetDaysPerWeek: 7, order: 3 },
    ],
    starterGoals: [
      {
        title: 'Define your Iron Protocol',
        description: 'Set your 3-month mission and daily non-negotiables',
        horizon: 'mission',
        tags: ['foundation'],
      },
    ],
  },

  shoks_capital: {
    id: 'shoks_capital',
    name: 'Shoks Capital',
    description: 'Business OS for financial advisors — client management, content, market intelligence',
    moduleKeys: SHOKS_CAPITAL_MODULES,
    defaultConfig: {
      aiName: 'Alfred',
      accentColor: '#C9A84C',
      businessName: 'My Advisory Practice',
    },
    starterHabits: [
      { name: 'Morning Review',  icon: '📋', category: 'discipline', targetDaysPerWeek: 7, order: 0 },
      { name: 'Client Outreach', icon: '📞', category: 'business',   targetDaysPerWeek: 5, order: 1 },
      { name: 'Read / Learn',    icon: '📖', category: 'learning',   targetDaysPerWeek: 7, order: 2 },
      { name: 'Work Out',        icon: '💪', category: 'fitness',    targetDaysPerWeek: 5, order: 3 },
    ],
    starterGoals: [
      {
        title: 'Grow to 20 active clients',
        description: 'Scale your advisory practice to 20 paying clients',
        horizon: 'goal',
        tags: ['business'],
      },
    ],
  },
}

export type ProvisionResult = {
  userId: string
  modules: number
  habitsSeeded: boolean
  goalsSeeded: boolean
  staleModulesDisabled: number
}

/**
 * Atomically provisions a user from a template: User + UserConfig + UserModules + starter data.
 * Safe to call repeatedly — all operations are upserts.
 *
 * opts.userId: provide to keep a stable known ID (existing users); omit to auto-generate.
 * opts.configOverrides: merge over the template's defaultConfig (e.g. businessName for a specific client).
 * opts.role: user role — only set explicitly; never defaults to 'owner'.
 * opts.limits: assignable monthly usage caps for this user.
 * opts.resetCredentials: when true, re-applies email/password/slug/name to an EXISTING
 *   user (use only for a deliberate credential reset). Default false — re-provisioning
 *   NEVER overwrites an existing user's login/identity or personalizations. App-wide rule:
 *   a re-seed/redeploy only enforces admin-controlled grants (modules, role, limits) and
 *   leaves everything the user owns (password, name, voice name, accent, theme) intact.
 */
export async function provisionUserFromTemplate(opts: {
  userId?: string
  email: string
  passwordHash: string
  slug: string
  name: string
  templateId: string
  configOverrides?: Partial<ClientTemplate['defaultConfig']>
  role?: string
  limits?: { voiceLimitMonthly?: number; textLimitMonthly?: number }
  resetCredentials?: boolean
}): Promise<ProvisionResult> {
  const template = TEMPLATES[opts.templateId]
  if (!template) throw new Error(`Unknown template: ${opts.templateId}`)

  const mergedConfig = { ...template.defaultConfig, ...opts.configOverrides }

  // On update we only touch identity/credentials when an explicit reset is requested —
  // otherwise an existing user keeps their (possibly changed) password, name, and slug.
  const userUpdate = opts.resetCredentials
    ? { email: opts.email, passwordHash: opts.passwordHash, slug: opts.slug, name: opts.name }
    : {}

  // Upsert user — by ID for existing fixed-ID users, by email for new clients
  const user = opts.userId
    ? await prisma.user.upsert({
        where: { id: opts.userId },
        create: {
          id: opts.userId,
          email: opts.email,
          passwordHash: opts.passwordHash,
          slug: opts.slug,
          name: opts.name,
        },
        update: userUpdate,
      })
    : await prisma.user.upsert({
        where: { email: opts.email },
        create: {
          email: opts.email,
          passwordHash: opts.passwordHash,
          slug: opts.slug,
          name: opts.name,
        },
        update: userUpdate,
      })

  const userId = user.id

  // Upsert config. On UPDATE (re-provisioning / re-seed) we must NOT clobber the
  // user's own personalizations — aiName, accentColor, businessName, and theme are
  // all set once at create and owned by the user thereafter (a re-seed previously
  // reset a customized voice name back to the template default). Only role + usage
  // limits are admin-controlled and re-applied on update.
  await prisma.userConfig.upsert({
    where: { userId },
    create: {
      userId,
      aiName: mergedConfig.aiName,
      accentColor: mergedConfig.accentColor,
      businessName: mergedConfig.businessName,
      theme: (mergedConfig.theme ?? {}) as Prisma.InputJsonValue,
      ...(opts.role ? { role: opts.role } : {}),
      ...(opts.limits?.voiceLimitMonthly !== undefined ? { voiceLimitMonthly: opts.limits.voiceLimitMonthly } : {}),
      ...(opts.limits?.textLimitMonthly !== undefined ? { textLimitMonthly: opts.limits.textLimitMonthly } : {}),
    },
    update: {
      ...(opts.role ? { role: opts.role } : {}),
      ...(opts.limits?.voiceLimitMonthly !== undefined ? { voiceLimitMonthly: opts.limits.voiceLimitMonthly } : {}),
      ...(opts.limits?.textLimitMonthly !== undefined ? { textLimitMonthly: opts.limits.textLimitMonthly } : {}),
    },
  })

  // Upsert modules
  for (let i = 0; i < template.moduleKeys.length; i++) {
    const moduleKey = template.moduleKeys[i]!
    await prisma.userModule.upsert({
      where: { userId_moduleKey: { userId, moduleKey } },
      create: { userId, moduleKey, enabled: true, sortOrder: i },
      update: { enabled: true, sortOrder: i },
    })
  }

  // Self-heal: disable stale modules no longer in the template
  const staleResult = await prisma.userModule.updateMany({
    where: { userId, enabled: true, moduleKey: { notIn: template.moduleKeys } },
    data: { enabled: false },
  })

  // Seed starter habits if none exist
  let habitsSeeded = false
  if (template.starterHabits) {
    const habitCount = await prisma.habit.count({ where: { userId } })
    if (habitCount === 0) {
      await prisma.habit.createMany({
        data: template.starterHabits.map(h => ({
          userId,
          name: h.name,
          icon: h.icon,
          category: h.category,
          targetDaysPerWeek: h.targetDaysPerWeek,
          order: h.order,
          completedDates: [],
          streak: 0,
        })),
      })
      habitsSeeded = true
    }
  }

  // Seed starter goals if none exist
  let goalsSeeded = false
  if (template.starterGoals) {
    const goalCount = await prisma.goal.count({ where: { userId } })
    if (goalCount === 0) {
      await prisma.goal.createMany({
        data: template.starterGoals.map(g => ({
          userId,
          title: g.title,
          description: g.description,
          horizon: g.horizon,
          tags: g.tags,
          status: 'active',
        })),
      })
      goalsSeeded = true
    }
  }

  return {
    userId,
    modules: template.moduleKeys.length,
    habitsSeeded,
    goalsSeeded,
    staleModulesDisabled: staleResult.count,
  }
}
