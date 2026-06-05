export async function register() {
  // Only run cron jobs in the Node.js runtime (not edge), and only once (not in the client bundle)
  if (process.env.NEXT_RUNTIME !== 'nodejs') return

  // One-time, idempotent data migration: client lifecycle 'closed' → 'active'
  // (Phase 17 renamed the signed-client stage). Runs once per boot; after the
  // first deploy it matches zero rows. Wrapped so it never blocks cron setup.
  try {
    const { prisma } = await import('@/lib/prisma')
    const migrated = await prisma.crmContact.updateMany({ where: { status: 'closed' }, data: { status: 'active' } })
    if (migrated.count > 0) console.log(`[boot] Migrated ${migrated.count} client(s) closed → active`)
  } catch (e) { console.error('[boot] client status migration failed:', e) }

  const cron = await import('node-cron')
  const { runDailySummary, runWeeklySummary } = await import('@/lib/cron/summaries')
  const { runTriggers } = await import('@/lib/alfred/triggers')

  // Daily summary at 23:59 every day — Toronto time (America/Toronto)
  cron.schedule(
    '59 23 * * *',
    async () => {
      console.log('[cron] Running daily summary email…')
      try { await runDailySummary() } catch (e) { console.error('[cron] Daily summary failed:', e) }
    },
    { timezone: 'America/Toronto' }
  )

  // Weekly summary on Sunday at 23:59 — same timezone
  cron.schedule(
    '59 23 * * 0',
    async () => {
      console.log('[cron] Running weekly summary email…')
      try { await runWeeklySummary() } catch (e) { console.error('[cron] Weekly summary failed:', e) }
    },
    { timezone: 'America/Toronto' }
  )

  // Alfred proactive trigger engine — every 60 seconds
  cron.schedule('* * * * *', async () => {
    try { await runTriggers() } catch (e) { console.error('[cron] Alfred triggers failed:', e) }
  })

  // Anima dreaming — nightly at 03:00 Toronto time (memory consolidation)
  if (process.env.ANIMA_MEMORY_ENABLED === 'true') {
    cron.schedule(
      '0 3 * * *',
      async () => {
        console.log('[cron] Running Anima dream cycle…')
        try {
          const { runDreamCycle } = await import('@/lib/anima/dream-runner')
          const result = await runDreamCycle()
          console.log(`[cron] Dream cycle complete: ${result.filesUpdated} files updated — ${result.summary}`)
        } catch (e) { console.error('[cron] Dream cycle failed:', e) }
      },
      { timezone: 'America/Toronto' }
    )
  }

  console.log('[cron] Scheduled: daily@23:59, weekly@Sun23:59, alfred-triggers@1min, dream@03:00 (America/Toronto)')
}
