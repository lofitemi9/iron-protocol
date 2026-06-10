import { format } from 'date-fns'
import { prisma } from '@/lib/prisma'
import { todayInTZ, TZ_CALIFORNIA } from '@/lib/utils'

/** Shoks Capital business id — kept in sync with app/api/sc/followups/route.ts */
export const SC_BIZ_ID = 'shoks_capital_biz'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

type FollowUpCategory = 'normal' | 'post_pitch'

/**
 * Create a CRM follow-up reminder plus a companion Task that surfaces it on the
 * Today board. Mirrors POST /api/sc/followups exactly.
 */
export async function createScFollowUp(
  userId: string,
  opts: { contactId: string; remindAt: Date; title?: string; category?: FollowUpCategory }
) {
  const category: FollowUpCategory = opts.category ?? 'normal'

  const contact = await prisma.crmContact.findFirst({ where: { id: opts.contactId, userId } })
  if (!contact) return { error: 'Contact not found' as const }

  const resolvedTitle =
    opts.title ??
    (category === 'post_pitch'
      ? `Post-pitch follow up with ${contact.name}`
      : `Follow up with ${contact.name}`)

  const reminder = await prisma.crmReminder.create({
    data: {
      userId,
      businessId: SC_BIZ_ID,
      contactId: opts.contactId,
      remindAt: opts.remindAt,
      title: resolvedTitle,
      fired: false,
      category,
    },
  })

  const task = await prisma.task.create({
    data: {
      userId,
      title: resolvedTitle,
      category: 'CRM',
      date: format(opts.remindAt, 'yyyy-MM-dd'),
      priority: 'medium',
      type: 'daily',
      tags: [],
    },
  })

  return { reminder, task, contact }
}

/** Create a standalone dated Task matching the SC Task shape. */
export async function createScTask(
  userId: string,
  opts: { title: string; date: string; priority?: string }
) {
  if (!DATE_RE.test(opts.date)) return { error: 'date must be yyyy-MM-dd' as const }

  const task = await prisma.task.create({
    data: {
      userId,
      title: opts.title,
      category: 'CRM',
      date: opts.date,
      priority: opts.priority ?? 'medium',
      type: 'daily',
      tags: [],
    },
  })

  return { task }
}

/** Log a note interaction against a CRM contact. */
export async function logScClientNote(
  userId: string,
  opts: { contactId: string; note: string }
) {
  const contact = await prisma.crmContact.findFirst({ where: { id: opts.contactId, userId } })
  if (!contact) return { error: 'Contact not found' as const }

  const interaction = await prisma.crmInteraction.create({
    data: {
      userId,
      businessId: SC_BIZ_ID,
      contactId: opts.contactId,
      type: 'note',
      content: opts.note,
      keyPoints: [],
      date: todayInTZ(TZ_CALIFORNIA),
    },
  })

  return { interaction, contact }
}

type ResolvedContact = { id: string; name: string }

/**
 * Resolve a CRM contact from either an id or a name. Name resolution prefers an
 * exact case-insensitive match, then falls back to a contains-insensitive search.
 * Returns the contact, or an error + candidate list when zero or many match.
 */
export async function resolveScContact(
  userId: string,
  ref: { contactId?: string; contactName?: string }
): Promise<{ contact: ResolvedContact } | { error: string; candidates: ResolvedContact[] }> {
  if (ref.contactId) {
    const contact = await prisma.crmContact.findFirst({
      where: { id: ref.contactId, userId },
      select: { id: true, name: true },
    })
    if (!contact) return { error: 'No contact found with that id.', candidates: [] }
    return { contact }
  }

  const name = ref.contactName?.trim()
  if (!name) return { error: 'No contact id or name was provided.', candidates: [] }

  const exact = await prisma.crmContact.findFirst({
    where: { userId, name: { equals: name, mode: 'insensitive' } },
    select: { id: true, name: true },
  })
  if (exact) return { contact: exact }

  const partial = await prisma.crmContact.findMany({
    where: { userId, name: { contains: name, mode: 'insensitive' } },
    select: { id: true, name: true },
    take: 10,
  })

  if (partial.length === 1) return { contact: partial[0] }
  if (partial.length === 0) {
    return { error: `No contact found matching "${name}".`, candidates: [] }
  }
  return {
    error: `Multiple contacts match "${name}" — ask which one.`,
    candidates: partial,
  }
}
