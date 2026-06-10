/**
 * seeds the two initial users: Owner (Iron Protocol) and Client (Shoks Capital).
 * Run with: npx tsx scripts/seed-users.ts
 *
 * Owner's existing data uses id='anima_primary_user' — we upsert that exact ID
 * so all existing tasks/habits/etc remain linked without any re-keying.
 */

import bcrypt from 'bcryptjs'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'
import { PrismaClient } from '../app/generated/prisma/client'
import { IRON_PROTOCOL_MODULES, SHOKS_CAPITAL_MODULES } from '../lib/user-modules'
import * as dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

const pool = new Pool({ connectionString: process.env.DATABASE_URL! })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

async function seedUser(opts: {
  id: string
  email: string
  password: string
  slug: string
  name: string
  modules: string[]
  aiName: string
  accentColor: string
  businessName?: string
  role?: string
}) {
  const passwordHash = await bcrypt.hash(opts.password, 12)

  // Re-running this script must not reset an existing user's password/identity
  // (create-only; user-owned thereafter). Pass RESET_CREDENTIALS=1 to force a reset.
  const resetCreds = process.env.RESET_CREDENTIALS === '1'
  await prisma.user.upsert({
    where: { id: opts.id },
    create: {
      id: opts.id,
      email: opts.email,
      passwordHash,
      slug: opts.slug,
      name: opts.name,
    },
    update: resetCreds
      ? { email: opts.email, passwordHash, slug: opts.slug, name: opts.name }
      : {},
  })

  // Upsert UserConfig — on update, preserve user personalizations (aiName/accent/
  // businessName are create-only; a re-seed must not reset a chosen voice name)
  await prisma.userConfig.upsert({
    where: { userId: opts.id },
    create: {
      userId: opts.id,
      aiName: opts.aiName,
      accentColor: opts.accentColor,
      businessName: opts.businessName ?? '',
      role: opts.role ?? 'client',
    },
    update: {
      ...(opts.role ? { role: opts.role } : {}),
    },
  })

  // Upsert UserModules
  for (let i = 0; i < opts.modules.length; i++) {
    const moduleKey = opts.modules[i]!
    await prisma.userModule.upsert({
      where: { userId_moduleKey: { userId: opts.id, moduleKey } },
      create: { userId: opts.id, moduleKey, enabled: true, sortOrder: i },
      update: { enabled: true, sortOrder: i },
    })
  }

  console.log(`✓ Seeded user: ${opts.name} (${opts.email}) with ${opts.modules.length} modules`)
}

async function main() {
  console.log('Seeding users…\n')

  await seedUser({
    id: 'anima_primary_user',
    email: 'owner@example.com',
    password: process.env.OWNER_PASSWORD ?? process.env.SITE_PASSWORD ?? 'change-me',
    slug: 'owner',
    name: 'Owner',
    modules: IRON_PROTOCOL_MODULES,
    aiName: 'Anima',
    accentColor: '#C8A048',
    role: 'owner',
  })

  await seedUser({
    id: 'shoks_capital_user',
    email: 'client@example.com',
    password: process.env.CLIENT_PASSWORD ?? 'change-me',
    slug: 'client',
    name: 'Client',
    modules: SHOKS_CAPITAL_MODULES,
    aiName: 'Alfred',
    accentColor: '#C9A84C',
    businessName: 'Shoks Capital',
    role: 'client',
  })

  console.log('\nDone. Set OWNER_PASSWORD and CLIENT_PASSWORD in .env.local to override defaults.')
}

main().catch(console.error).finally(() => prisma.$disconnect())
