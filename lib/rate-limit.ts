// In-memory per-user rate limiter — safe for single-instance Railway deployments.
// Resets on server restart; sufficient for a small multi-tenant SaaS.

import { prisma } from '@/lib/prisma'
import { format } from 'date-fns'

type Window = { count: number; resetAt: number }

const store = new Map<string, Window>()

/** Returns true if the request is within limits. Increments the counter. */
export function rateLimit(userId: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now()
  const key = userId
  const existing = store.get(key)

  if (!existing || now >= existing.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }

  if (existing.count >= maxRequests) return false

  existing.count++
  return true
}

/** Convenience: 20 AI calls per user per 10 minutes */
export function scAiRateLimit(userId: string): boolean {
  return rateLimit(userId, 20, 10 * 60 * 1000)
}

/** Best-effort client IP from proxy headers, for pre-auth (login) rate limiting. */
export function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  return req.headers.get('x-real-ip') ?? 'unknown'
}

/** Login brute-force guard: 10 attempts per IP per 10 minutes. */
export function loginRateLimit(ip: string): boolean {
  return rateLimit(`login:${ip}`, 10, 10 * 60 * 1000)
}

// ── DB-backed monthly usage tracking ─────────────────────────────────────────

export async function checkMonthlyLimit(
  userId: string,
  type: 'voice' | 'text',
): Promise<{ allowed: boolean; reason?: string }> {
  const month = format(new Date(), 'yyyy-MM')
  const [usage, config] = await Promise.all([
    prisma.userApiUsage.findUnique({
      where: { userId_month: { userId, month } },
      select: { voiceSessions: true, textMessages: true },
    }),
    prisma.userConfig.findUnique({
      where: { userId },
      select: { role: true, voiceLimitMonthly: true, textLimitMonthly: true },
    }),
  ])

  if (config?.role === 'owner') return { allowed: true }
  if (!usage) return { allowed: true }

  const voiceCap = config?.voiceLimitMonthly ?? 900
  const textCap = config?.textLimitMonthly ?? 1800

  if (type === 'voice' && usage.voiceSessions >= voiceCap) {
    return { allowed: false, reason: `Monthly voice limit reached (${usage.voiceSessions}/${voiceCap})` }
  }
  if (type === 'text' && usage.textMessages >= textCap) {
    return { allowed: false, reason: `Monthly message limit reached (${usage.textMessages}/${textCap})` }
  }
  return { allowed: true }
}

export async function incrementUsage(
  userId: string,
  type: 'voice' | 'text',
  extras?: { claudeInputTokens?: number; claudeOutputTokens?: number; elevenLabsChars?: number; deepgramMinutes?: number },
) {
  const month = format(new Date(), 'yyyy-MM')
  const voiceDelta = type === 'voice' ? 1 : 0
  const textDelta = type === 'text' ? 1 : 0
  await prisma.userApiUsage.upsert({
    where: { userId_month: { userId, month } },
    update: {
      voiceSessions: { increment: voiceDelta },
      textMessages: { increment: textDelta },
      claudeInputTokens: { increment: extras?.claudeInputTokens ?? 0 },
      claudeOutputTokens: { increment: extras?.claudeOutputTokens ?? 0 },
      elevenLabsChars: { increment: extras?.elevenLabsChars ?? 0 },
      deepgramMinutes: { increment: extras?.deepgramMinutes ?? 0 },
    },
    create: {
      userId,
      month,
      voiceSessions: voiceDelta,
      textMessages: textDelta,
      claudeInputTokens: extras?.claudeInputTokens ?? 0,
      claudeOutputTokens: extras?.claudeOutputTokens ?? 0,
      elevenLabsChars: extras?.elevenLabsChars ?? 0,
      deepgramMinutes: extras?.deepgramMinutes ?? 0,
    },
  })
}
