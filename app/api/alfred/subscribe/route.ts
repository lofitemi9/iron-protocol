import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { endpoint, keys } = await req.json() as {
      endpoint: string
      keys: { p256dh: string; auth: string }
    }

    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 })
    }

    await prisma.pushSubscription.upsert({
      where:  { endpoint },
      create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
      update: { p256dh: keys.p256dh, auth: keys.auth },
    })

    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[subscribe]', e)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}

export async function DELETE(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { endpoint } = await req.json() as { endpoint: string }
    if (endpoint) {
      await prisma.pushSubscription.deleteMany({ where: { endpoint, userId } })
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[subscribe/delete]', e)
    return NextResponse.json({ ok: false }, { status: 401 })
  }
}

// GET — return VAPID public key for client subscription
export async function GET() {
  const publicKey = process.env.VAPID_PUBLIC_KEY
  if (!publicKey) return NextResponse.json({ error: 'VAPID not configured' }, { status: 503 })
  return NextResponse.json({ publicKey })
}
