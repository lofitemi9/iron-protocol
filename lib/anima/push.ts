/**
 * Web push to a user's subscribed devices — the "ping it to my phone" channel.
 * Generalized from the meeting-followup sender so voice tools and proactive
 * jobs share one implementation.
 */

import { prisma } from '@/lib/prisma'

export async function sendWebPush(
  userId: string,
  note: { title?: string; body: string; url?: string }
): Promise<{ sent: number; subscribed: number }> {
  try {
    const vapidPublic = process.env.VAPID_PUBLIC_KEY
    const vapidPrivate = process.env.VAPID_PRIVATE_KEY
    if (!vapidPublic || !vapidPrivate) return { sent: 0, subscribed: 0 }

    const subs = await prisma.pushSubscription.findMany({ where: { userId } })
    if (!subs.length) return { sent: 0, subscribed: 0 }

    let title = note.title
    if (!title) {
      const cfg = await prisma.userConfig.findUnique({
        where: { userId },
        select: { aiName: true },
      })
      title = cfg?.aiName ?? 'Manifest'
    }

    const { default: webpush } = await import('web-push')
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
      vapidPublic,
      vapidPrivate
    )
    const payload = JSON.stringify({ title, body: note.body, url: note.url ?? '/' })
    const results = await Promise.allSettled(
      subs.map(s =>
        webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload
        )
      )
    )
    return {
      sent: results.filter(r => r.status === 'fulfilled').length,
      subscribed: subs.length,
    }
  } catch {
    return { sent: 0, subscribed: 0 }
  }
}
