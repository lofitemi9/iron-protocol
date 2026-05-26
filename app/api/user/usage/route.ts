import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { format } from 'date-fns'

export async function GET() {
  try {
    const userId = await getCurrentUserId()
    const month = format(new Date(), 'yyyy-MM')

    const [usage, config] = await Promise.all([
      prisma.userApiUsage.findUnique({
        where: { userId_month: { userId, month } },
      }),
      prisma.userConfig.findUnique({
        where: { userId },
        select: { role: true, voiceLimitMonthly: true, textLimitMonthly: true },
      }),
    ])

    return NextResponse.json({
      month,
      role: config?.role ?? 'client',
      voiceSessions: usage?.voiceSessions ?? 0,
      voiceLimit: config?.voiceLimitMonthly ?? 900,
      textMessages: usage?.textMessages ?? 0,
      textLimit: config?.textLimitMonthly ?? 1800,
      claudeInputTokens: usage?.claudeInputTokens ?? 0,
      claudeOutputTokens: usage?.claudeOutputTokens ?? 0,
      deepgramMinutes: usage?.deepgramMinutes ?? 0,
      elevenLabsChars: usage?.elevenLabsChars ?? 0,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg === 'Unauthenticated' || msg === 'Invalid session') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error(e)
    return NextResponse.json({ error: 'Usage unavailable' }, { status: 500 })
  }
}
