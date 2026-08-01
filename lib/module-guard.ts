/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

/**
 * Server-side route authorization.
 *
 * Module assignment (UserModule rows) controls both the nav sidebar AND which
 * pages a user may open. Each protected route group has a layout.tsx that calls
 * one of the guards below; an unauthorized user is redirected to /unauthorized.
 *
 * Limitation: these guards protect *pages* only. API routes under /api/* still
 * rely on authentication (proxy.ts) + per-route userId scoping, not module
 * membership. Before onboarding a real paying client, API handlers should also
 * check module access (reuse getEnabledModuleKeys()).
 */

/** Request-scoped: one DB query per request regardless of how many guards run. */
export const getEnabledModuleKeys = cache(async (): Promise<Set<string>> => {
  const userId = await getCurrentUserId() // throws if unauthenticated
  const rows = await prisma.userModule.findMany({
    where: { userId, enabled: true },
    select: { moduleKey: true },
  })
  return new Set(rows.map(r => r.moduleKey))
})

async function loadKeysOrLogin(): Promise<Set<string>> {
  try {
    return await getEnabledModuleKeys()
  } catch {
    // proxy.ts normally redirects unauthenticated users before this runs;
    // this is a defensive fallback. redirect() is called OUTSIDE this try so
    // its NEXT_REDIRECT control-flow error is never swallowed by the catch.
    return new Set<string>(['__unauthenticated__'])
  }
}

/** Exact-key guard for single-module routes (e.g. requireModule('coach')). */
export async function requireModule(moduleKey: string): Promise<void> {
  const keys = await loadKeysOrLogin()
  if (keys.has('__unauthenticated__')) redirect('/login')
  if (!keys.has(moduleKey)) redirect('/unauthorized')
}

/**
 * Prefix guard: user must have at least one enabled module whose key starts
 * with `prefix` (e.g. requireModulePrefix('sc-') for any Shoks Capital page,
 * requireModulePrefix('anima-') for /anima/*).
 */
export async function requireModulePrefix(prefix: string): Promise<void> {
  const keys = await loadKeysOrLogin()
  if (keys.has('__unauthenticated__')) redirect('/login')
  for (const k of keys) if (k.startsWith(prefix)) return
  redirect('/unauthorized')
}
