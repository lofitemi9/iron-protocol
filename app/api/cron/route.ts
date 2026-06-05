import { NextResponse } from 'next/server'
import { runDailySummary, runWeeklySummary } from '@/lib/cron/summaries'
import { runMorningBriefing, runEveningClose } from '@/lib/cron/briefs'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)

  // Reject requests without the correct secret key
  const key = searchParams.get('key')
  if (!key || key !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const type = searchParams.get('type') || 'daily'
  const date = searchParams.get('date') || undefined

  if (type === 'weekly') {
    await runWeeklySummary()
    return NextResponse.json({ ok: true, type: 'weekly' })
  }
  if (type === 'morning') {
    const content = await runMorningBriefing()
    return NextResponse.json({ ok: true, type: 'morning', preview: content.slice(0, 120) })
  }
  if (type === 'evening') {
    const content = await runEveningClose()
    return NextResponse.json({ ok: true, type: 'evening', preview: content.slice(0, 120) })
  }

  await runDailySummary(date)
  return NextResponse.json({ ok: true, type: 'daily', date: date ?? 'today' })
}
