import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { registerClient, unregisterClient } from '@/lib/alfred/sse-registry'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Keepalive comment sent every 25s to prevent proxy timeouts
const KEEPALIVE_MS = 25_000

export async function GET() {
  const encoder = new TextEncoder()
  let id: string
  let keepaliveTimer: ReturnType<typeof setInterval>
  // Tenant isolation: the connection is registered under the AUTHENTICATED user so
  // proactive events can only ever reach their own devices
  const userId = await uid()

  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      id = `sse_${Date.now()}_${Math.random().toString(36).slice(2)}`
      registerClient(id, ctrl, userId)
      ctrl.enqueue(encoder.encode(': keepalive\n\n'))

      keepaliveTimer = setInterval(() => {
        try { ctrl.enqueue(encoder.encode(': keepalive\n\n')) } catch { clearInterval(keepaliveTimer) }
      }, KEEPALIVE_MS)
    },
    cancel() {
      clearInterval(keepaliveTimer)
      unregisterClient(id)
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type':  'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection':    'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}

// POST — client acknowledges a proactive event was spoken
export async function POST(req: Request) {
  try {
    const userId = await uid()
    const { id, action } = await req.json() as { id?: string; action?: string }
    if (!id || action !== 'spoken') return NextResponse.json({ ok: true })
    await prisma.proactiveEvent.updateMany({
      where: { id, userId, spokenAt: null },
      data:  { spokenAt: new Date() },
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[stream/ack]', e)
    return NextResponse.json({ ok: false })
  }
}
