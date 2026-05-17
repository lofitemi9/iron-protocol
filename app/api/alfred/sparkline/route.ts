import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { format, subDays } from 'date-fns'
import { getCurrentUserId } from '@/lib/auth'
import { today } from '@/lib/utils'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

const d7    = () => format(subDays(new Date(), 7), 'yyyy-MM-dd')

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const metric = searchParams.get('metric') ?? ''

  try {
    const since = d7()
    const now   = today()

    if (metric === 'sleep' || metric === 'mood' || metric === 'calories' || metric === 'protein') {
      const field = metric === 'sleep' ? 'sleepHours' : metric === 'mood' ? 'mood' : metric === 'calories' ? 'caloriesTotal' : 'proteinGrams'
      const logs = await prisma.dailyLog.findMany({
        where: { userId, date: { gte: since, lte: now } },
        orderBy: { date: 'asc' },
        select: { [field]: true },
      })
      const values = logs.map(l => {
        const v = l[field as keyof typeof l]
        return typeof v === 'number' ? v : 0
      })
      return NextResponse.json({ values })
    }

    if (metric === 'workout') {
      const logs = await prisma.dailyLog.findMany({
        where: { userId, date: { gte: since, lte: now } },
        orderBy: { date: 'asc' },
        select: { date: true },
      })
      const workouts = await prisma.workoutLog.findMany({
        where: { userId, date: { gte: since, lte: now } },
        select: { date: true },
      })
      const workoutDates = new Set(workouts.map(w => w.date))
      const values = logs.map(l => workoutDates.has(l.date) ? 1 : 0)
      return NextResponse.json({ values })
    }

    if (metric === 'streak') {
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { detoxStartDate: true, streak: true } })
      if (!user?.detoxStartDate) return NextResponse.json({ values: [] })
      const startDate = new Date(user.detoxStartDate + 'T00:00:00')
      const days = Math.max(0, Math.floor((Date.now() - startDate.getTime()) / 86400000))
      const values = Array.from({ length: Math.min(days + 1, 14) }, (_, i) => i + Math.max(0, days - 13))
      return NextResponse.json({ values })
    }

    return NextResponse.json({ values: [] })
  } catch (e) {
    console.error('[sparkline]', e)
    return NextResponse.json({ values: [] })
  }
}
