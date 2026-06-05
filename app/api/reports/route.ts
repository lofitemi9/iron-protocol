import { NextResponse } from 'next/server'
import { runDailySummary, runWeeklySummary } from '@/lib/cron/summaries'

// Authenticated, user-triggered report send (e.g. History "Send Report").
// Unlike /api/cron (which is AUTH_EXEMPT and gated by CRON_SECRET), this route
// is protected by the iron_auth session cookie via the proxy middleware, so the
// browser can call it directly without exposing the cron secret.
export async function POST(req: Request) {
  const { type = 'daily', date } = await req.json().catch(() => ({ type: 'daily' }))

  if (type === 'weekly') {
    await runWeeklySummary()
    return NextResponse.json({ ok: true, type: 'weekly' })
  }

  await runDailySummary(date)
  return NextResponse.json({ ok: true, type: 'daily', date: date ?? 'today' })
}
