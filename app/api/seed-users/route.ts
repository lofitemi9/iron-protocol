import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { provisionUserFromTemplate } from '@/lib/templates'
import { prisma } from '@/lib/prisma'

// One-time seed endpoint — guarded by CRON_SECRET so it can't be called publicly
export async function POST(req: Request) {
  const { searchParams } = new URL(req.url)
  if (searchParams.get('secret') !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const ownerPassword = process.env.OWNER_PASSWORD ?? process.env.SITE_PASSWORD ?? 'change-me'
  const clientPassword = process.env.CLIENT_PASSWORD ?? 'change-me'

  const [ownerHash, clientHash] = await Promise.all([
    bcrypt.hash(ownerPassword, 12),
    bcrypt.hash(clientPassword, 12),
  ])

  const results: string[] = []

  // Owner — Iron Protocol template (defaults match exactly; no overrides needed)
  const ownerResult = await provisionUserFromTemplate({
    userId: 'anima_primary_user',
    email: 'owner@example.com',
    passwordHash: ownerHash,
    slug: 'owner',
    name: 'Owner',
    templateId: 'iron_protocol',
    role: 'owner',
  })
  results.push(`✓ Owner seeded (${ownerResult.modules} modules)`)
  if (ownerResult.staleModulesDisabled > 0) results.push(`↳ Owner: disabled ${ownerResult.staleModulesDisabled} stale module(s)`)
  if (ownerResult.habitsSeeded) results.push('↳ Owner: starter habits seeded')
  if (ownerResult.goalsSeeded) results.push('↳ Owner: starter goals seeded')

  // Client — Shoks Capital template; override businessName from the generic default
  const clientResult = await provisionUserFromTemplate({
    userId: 'shoks_capital_user',
    email: 'client@example.com',
    passwordHash: clientHash,
    slug: 'client',
    name: 'Client',
    templateId: 'shoks_capital',
    role: 'client',
    configOverrides: { businessName: 'Shoks Capital' },
  })
  results.push(`✓ Client seeded (${clientResult.modules} modules — 10 SC + 1 personal)`)
  if (clientResult.staleModulesDisabled > 0) results.push(`↳ Client: disabled ${clientResult.staleModulesDisabled} stale module(s)`)
  if (clientResult.habitsSeeded) results.push('↳ Client: starter habits seeded')
  if (clientResult.goalsSeeded) results.push('↳ Client: starter goals seeded')

  // Client lifecycle migration: 'closed' (legacy "signed") → 'active' (idempotent)
  const migrated = await prisma.crmContact.updateMany({
    where: { status: 'closed' },
    data: { status: 'active' },
  })
  if (migrated.count > 0) results.push(`↳ Migrated ${migrated.count} client(s) closed → active`)

  return NextResponse.json({ ok: true, results })
}
