import { prisma } from '@/lib/prisma'

export type CrmContactMatch = {
  contactId: string
  contactName: string
  businessId: string
  businessName: string
  role: string
}

type ContactRow = {
  id: string
  name: string
  role: string
  businessId: string
  business: { name: string }
}

function scoreName(who: string, name: string): number {
  const w = who.toLowerCase().trim()
  const n = name.toLowerCase().trim()
  if (!w || !n) return 0
  if (n === w) return 100
  if (n.startsWith(w) || w.startsWith(n)) return 90
  const parts = w.split(/\s+/).filter(Boolean)
  if (parts.length > 0 && parts.every(p => n.includes(p))) return 75
  if (n.includes(w) || w.includes(n)) return 60
  return 0
}

async function loadContacts(userId: string, preferredBusinessId?: string | null): Promise<ContactRow[]> {
  const where: { userId: string; status: string; businessId?: string } = {
    userId,
    status: 'active',
  }
  if (preferredBusinessId) where.businessId = preferredBusinessId

  return prisma.crmContact.findMany({
    where,
    include: { business: { select: { name: true } } },
    orderBy: { updatedAt: 'desc' },
    take: 40,
  })
}

/** Fuzzy-match a spoken name to an existing CRM contact. */
export async function matchCrmContact(
  userId: string,
  who: string,
  preferredBusinessId?: string | null,
): Promise<CrmContactMatch | null> {
  const contacts = await loadContacts(userId, preferredBusinessId)
  if (!contacts.length && preferredBusinessId) {
    return matchCrmContact(userId, who, null)
  }

  let best: { row: ContactRow; score: number } | null = null
  for (const row of contacts) {
    const score = scoreName(who, row.name)
    if (score >= 60 && (!best || score > best.score)) {
      best = { row, score }
    }
  }
  if (!best) return null

  return {
    contactId: best.row.id,
    contactName: best.row.name,
    businessId: best.row.businessId,
    businessName: best.row.business.name,
    role: best.row.role,
  }
}

/** Short list for workflow hints and quick-reply chips. */
export async function listCrmContactsBrief(
  userId: string,
  preferredBusinessId?: string | null,
  limit = 6,
): Promise<CrmContactMatch[]> {
  const contacts = await loadContacts(userId, preferredBusinessId)
  return contacts.slice(0, limit).map(c => ({
    contactId: c.id,
    contactName: c.name,
    businessId: c.businessId,
    businessName: c.business.name,
    role: c.role,
  }))
}

export function formatCrmContactsHint(matches: CrmContactMatch[]): string {
  if (!matches.length) return ''
  const lines = matches.map(m => `${m.contactName} (${m.role}, ${m.businessName})`)
  return `[CRM contacts] ${lines.join(' · ')}`
}
