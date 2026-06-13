/**
 * Alfred proactive trigger engine.
 * Evaluates conditions every 60 seconds and fires SSE events when thresholds are crossed.
 * Called by instrumentation.ts cron.
 */

import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { sendEventToUser, hasClientsFor } from './sse-registry'
import { sendWebPush as sendUserWebPush } from '@/lib/anima/push'
import { todayInTZ, hourInTZ } from '@/lib/utils'

interface TriggerSettings {
  proactivityEnabled: boolean
  quietHoursStart: number  // 0-23
  quietHoursEnd: number    // 0-23
  calendarAlerts: boolean
  statAlerts: boolean
  briefingAlerts: boolean
  streakAlerts: boolean
}

async function getSettings(): Promise<TriggerSettings> {
  try {
    const KEYS = [
      'alfred_proactive_enabled', 'alfred_quiet_start', 'alfred_quiet_end',
      'alfred_calendar_alerts', 'alfred_stat_alerts', 'alfred_briefing_alerts', 'alfred_streak_alerts',
    ]
    const rows = await prisma.appSetting.findMany({ where: { key: { in: KEYS } } })
    const m = Object.fromEntries(rows.map(r => [r.key, r.value]))
    return {
      proactivityEnabled: (m['alfred_proactive_enabled'] ?? 'true') === 'true',
      quietHoursStart:    parseInt(m['alfred_quiet_start'] ?? '23', 10),
      quietHoursEnd:      parseInt(m['alfred_quiet_end']   ?? '7',  10),
      calendarAlerts:     (m['alfred_calendar_alerts']    ?? 'true') === 'true',
      statAlerts:         (m['alfred_stat_alerts']        ?? 'true') === 'true',
      briefingAlerts:     (m['alfred_briefing_alerts']    ?? 'true') === 'true',
      streakAlerts:       (m['alfred_streak_alerts']      ?? 'true') === 'true',
    }
  } catch {
    return { proactivityEnabled: true, quietHoursStart: 23, quietHoursEnd: 7, calendarAlerts: true, statAlerts: true, briefingAlerts: true, streakAlerts: true }
  }
}

function isQuietHours(settings: TriggerSettings): boolean {
  const h = hourInTZ()
  const { quietHoursStart: s, quietHoursEnd: e } = settings
  if (s > e) return h >= s || h < e   // wraps midnight e.g. 23-7
  return h >= s && h < e
}

async function alreadyFiredToday(type: string): Promise<boolean> {
  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const existing = await prisma.proactiveEvent.findFirst({
    where: { userId: ANIMA_USER_ID, type, createdAt: { gte: todayStart } },
  })
  return !!existing
}

async function sendWebPush(text: string) {
  try {
    const vapidPublic  = process.env.VAPID_PUBLIC_KEY
    const vapidPrivate = process.env.VAPID_PRIVATE_KEY
    const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com'
    if (!vapidPublic || !vapidPrivate) return

    const { default: webpush } = await import('web-push')
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)

    const subs = await prisma.pushSubscription.findMany({ where: { userId: ANIMA_USER_ID } })
    const payload = JSON.stringify({ title: 'Anima', body: text, url: '/' })
    const dead: string[] = []

    await Promise.allSettled(
      subs.map(s =>
        webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload)
          .catch(err => {
            if (err.statusCode === 404 || err.statusCode === 410) dead.push(s.endpoint)
          })
      )
    )
    if (dead.length > 0) {
      await prisma.pushSubscription.deleteMany({ where: { endpoint: { in: dead } } })
    }
  } catch (e) {
    console.error('[triggers] web-push error:', e)
  }
}

async function fireEvent(type: string, text: string, payload: Record<string, unknown> = {}) {
  const event = await prisma.proactiveEvent.create({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: { userId: ANIMA_USER_ID, type, text, payload: payload as any },
  })
  // The trigger engine watches the OWNER's stats — deliver only to the owner's devices
  sendEventToUser(ANIMA_USER_ID, { id: event.id, type, text, ...payload })
  // If none of the owner's devices are connected, fall back to Web Push
  if (!hasClientsFor(ANIMA_USER_ID)) {
    await sendWebPush(text)
  }
  console.log(`[triggers] fired: ${type} — "${text.slice(0, 80)}"`)
}

async function checkStatThresholds(today: string) {
  const nowHour = hourInTZ()
  const [dailyLog, workouts] = await Promise.all([
    prisma.dailyLog.findUnique({ where: { userId_date: { userId: ANIMA_USER_ID, date: today } } }),
    prisma.workoutLog.findMany({ where: { userId: ANIMA_USER_ID }, orderBy: { date: 'desc' }, take: 1 }),
  ])

  // Protein alert — < 60g past 18:00
  if (nowHour >= 18 && (dailyLog?.proteinGrams ?? 0) < 60) {
    if (!(await alreadyFiredToday('stat_protein_low'))) {
      const p = dailyLog?.proteinGrams ?? 0
      await fireEvent('stat_protein_low', `Protein at ${p}g past 18:00 — ${120 - p}g short of target, sir.`)
    }
  }

  // Workout gap — > 3 days
  if (workouts[0]?.date) {
    const gap = Math.floor((new Date(today + 'T12:00:00').getTime() - new Date((workouts[0] as { date: string }).date + 'T12:00:00').getTime()) / 86400000)
    if (gap >= 3 && !(await alreadyFiredToday('stat_workout_gap'))) {
      await fireEvent('stat_workout_gap', `You haven't trained in ${gap} days. The gap is beginning to compound.`)
    }
  }
}

async function checkDetoxMilestone(today: string) {
  const user = await prisma.user.findUnique({ where: { id: ANIMA_USER_ID }, select: { detoxStartDate: true } })
  if (!user?.detoxStartDate) return
  const days = Math.max(0, Math.floor((new Date(today + 'T12:00:00').getTime() - new Date(user.detoxStartDate + 'T00:00:00').getTime()) / 86400000))
  const MILESTONES = [7, 14, 30, 60, 90, 100, 365]
  if (MILESTONES.includes(days) && !(await alreadyFiredToday(`streak_milestone_${days}`))) {
    await fireEvent(
      `streak_milestone_${days}`,
      `${days} days clean, sir. That is a milestone worth acknowledging — and then continuing past.`
    )
  }
  // Day-before nudge
  const tomorrow = days + 1
  if (MILESTONES.includes(tomorrow) && !(await alreadyFiredToday(`streak_eve_${tomorrow}`))) {
    await fireEvent(
      `streak_eve_${tomorrow}`,
      `Tomorrow marks ${tomorrow} days clean. Steady.`
    )
  }
}

async function checkBriefingWindows() {
  const nowHour = hourInTZ()
  const nowMin  = new Date().getMinutes()

  // Morning briefing window: 08:00–08:05
  if (nowHour === 8 && nowMin <= 5 && !(await alreadyFiredToday('briefing_morning'))) {
    try {
      const { runMorningBriefing } = await import('@/lib/cron/briefs')
      const text = await runMorningBriefing()
      if (text) await fireEvent('briefing_morning', text)
    } catch (e) { console.error('[triggers] morning briefing error:', e) }
  }

  // Evening close window: 21:30–21:35
  if (nowHour === 21 && nowMin >= 30 && nowMin <= 35 && !(await alreadyFiredToday('briefing_evening'))) {
    try {
      const { runEveningClose } = await import('@/lib/cron/briefs')
      const text = await runEveningClose()
      if (text) await fireEvent('briefing_evening', text)
    } catch (e) { console.error('[triggers] evening close error:', e) }
  }
}

async function checkCalendarEvents(today: string) {
  try {
    const { isGoogleConnected, getAuthenticatedClient } = await import('@/lib/google-client')
    const { google } = await import('googleapis')
    if (!(await isGoogleConnected())) return
    const client = await getAuthenticatedClient()
    if (!client) return

    const now   = new Date()
    const in15  = new Date(now.getTime() + 15 * 60 * 1000)
    const in16  = new Date(now.getTime() + 16 * 60 * 1000)

    const res = await google.calendar({ version: 'v3', auth: client }).events.list({
      calendarId: 'primary',
      timeMin: in15.toISOString(),
      timeMax: in16.toISOString(),
      singleEvents: true,
      maxResults: 3,
    })

    for (const event of res.data.items ?? []) {
      const eventId = event.id ?? 'cal'
      const key     = `calendar_${eventId}_${today}`
      if (!(await alreadyFiredToday(key))) {
        const time = event.start?.dateTime
          ? new Date(event.start.dateTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' })
          : 'shortly'
        await fireEvent(key, `"${event.summary}" begins in 15 minutes, sir — ${time}.`)
      }
    }
  } catch { /* Google unavailable */ }
}

async function runLiveWatches() {
  const now = new Date()
  // Expire watches past their duration
  await prisma.animaWatch.updateMany({
    where: { userId: ANIMA_USER_ID, active: true, expiresAt: { lte: now } },
    data: { active: false },
  })
  const watches = await prisma.animaWatch.findMany({
    where: { userId: ANIMA_USER_ID, active: true },
  })
  if (watches.length === 0) return

  const { searchLiveSummary } = await import('@/lib/anima/web-tools')

  await Promise.allSettled(
    watches.map(async w => {
      try {
        // Don't fire more than once every 3 minutes per watch to avoid spam
        const minGapMs = 3 * 60 * 1000
        if (w.lastFiredAt && now.getTime() - w.lastFiredAt.getTime() < minGapMs) return

        const summary = await searchLiveSummary(w.searchQuery)
        if (!summary) return

        // Normalise before comparing — Tavily rephrases slightly each call
        const normalised = summary.toLowerCase().replace(/\s+/g, ' ').trim()
        const lastNorm = (w.lastSummary ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
        if (normalised === lastNorm) return

        await fireEvent(
          `live_watch_${w.id}_${now.getTime()}`,
          `${w.topic} — ${summary.slice(0, 220)}`,
          { watchId: w.id },
        )
        await prisma.animaWatch.update({
          where: { id: w.id },
          data: { lastSummary: summary, lastFiredAt: now },
        })
      } catch (e) {
        console.error(`[triggers] live watch ${w.id} failed:`, e)
      }
    })
  )
}

async function runCrmReminders() {
  const now = new Date()
  const due = await prisma.crmReminder.findMany({
    where: { userId: ANIMA_USER_ID, fired: false, remindAt: { lte: now } },
    include: { contact: { select: { name: true } } },
    take: 20,
  })
  if (due.length === 0) return

  await Promise.allSettled(
    due.map(async r => {
      const who = r.contact?.name ? ` — ${r.contact.name}` : ''
      await fireEvent(
        `crm_reminder_${r.id}`,
        `CRM reminder${who}: ${r.title}`,
        { reminderId: r.id, contactId: r.contactId, businessId: r.businessId },
      )
      await prisma.crmReminder.update({ where: { id: r.id }, data: { fired: true } })
    })
  )
}

/**
 * Fire any scheduled pings that are past due.
 * Runs for ALL users (not just ANIMA_USER_ID) — pings are multi-tenant.
 * Uses an atomic update-where guard to prevent double-fire in concurrent runs.
 */
async function checkScheduledPings() {
  const now = new Date()
  const due = await prisma.scheduledPing.findMany({
    where: { sentAt: null, dueAt: { lte: now } },
    take: 20,
  })
  if (due.length === 0) return

  const { executeWebSearch } = await import('@/lib/anima/web-tools')

  await Promise.allSettled(
    due.map(async ping => {
      try {
        // Atomic guard: mark sentAt ONLY if it is still null — prevents double-fire
        const updated = await prisma.scheduledPing.updateMany({
          where: { id: ping.id, sentAt: null },
          data: { sentAt: now },
        })
        if (updated.count === 0) return  // another process already fired this ping

        let body = ping.message
        let notifUrl = ping.url ?? '/'

        // Optional fresh info: one web search, first result title only
        if (ping.searchQuery) {
          try {
            const markdown = await executeWebSearch({ query: ping.searchQuery, max_results: 2 })
            // Extract first [title](url) from the markdown returned by executeWebSearch
            const match = markdown.match(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/)
            if (match) {
              const firstTitle = match[1]
              const firstUrl   = match[2]
              body = `${ping.message} — ${firstTitle}`.slice(0, 200)
              if (!ping.url) notifUrl = firstUrl
            }
          } catch (e) {
            console.error(`[triggers] ping ${ping.id} search failed:`, e)
          }
        } else {
          body = body.slice(0, 200)
        }

        // Persist event log
        const event = await prisma.proactiveEvent.create({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          data: { userId: ping.userId, type: 'scheduled_ping', text: body, payload: { pingId: ping.id } as any },
        })

        // SSE delivery (speaks in-app if the user has the app open)
        if (hasClientsFor(ping.userId)) {
          sendEventToUser(ping.userId, { id: event.id, type: 'scheduled_ping', text: body })
        }

        // Web push to every subscribed device regardless of SSE state
        await sendUserWebPush(ping.userId, { body, url: notifUrl })

        console.log(`[triggers] scheduled_ping ${ping.id} fired for user ${ping.userId} — "${body.slice(0, 80)}"`)
      } catch (e) {
        console.error(`[triggers] scheduled_ping ${ping.id} failed:`, e)
      }
    })
  )
}

export async function runTriggers() {
  // Note: do NOT skip when no SSE clients — Web Push is the fallback for background delivery.
  // fireEvent() handles the SSE vs Push routing internally.
  const settings = await getSettings()
  if (!settings.proactivityEnabled) return
  if (isQuietHours(settings)) return

  const today = todayInTZ()

  // Fire scheduled pings FIRST, for ALL users (multi-tenant, not owner-only)
  await checkScheduledPings()

  await Promise.allSettled([
    settings.statAlerts     ? checkStatThresholds(today)     : Promise.resolve(),
    settings.streakAlerts   ? checkDetoxMilestone(today)     : Promise.resolve(),
    settings.briefingAlerts ? checkBriefingWindows()         : Promise.resolve(),
    settings.calendarAlerts ? checkCalendarEvents(today)     : Promise.resolve(),
    runCrmReminders(),
    runLiveWatches(),
    (async () => {
      const { runMeetingCrmFollowups } = await import('@/lib/anima/meeting-followup')
      await runMeetingCrmFollowups(ANIMA_USER_ID)
    })(),
  ])
}
