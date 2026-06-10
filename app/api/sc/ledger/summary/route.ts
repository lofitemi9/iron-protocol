import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

// ── GET /api/sc/ledger/summary?year=YYYY ──────────────────────────────────────

export async function GET(req: Request) {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const rawYear = searchParams.get('year') ?? String(new Date().getFullYear())

  // Validate: must be a 4-digit integer in [2000, 2100]
  const yearNum = parseInt(rawYear, 10)
  if (!/^\d{4}$/.test(rawYear) || yearNum < 2000 || yearNum > 2100) {
    return NextResponse.json({ error: 'year must be a 4-digit number between 2000 and 2100' }, { status: 400 })
  }

  const year = yearNum

  try {
    const entries = await prisma.scLedgerEntry.findMany({
      where: {
        userId,
        date: {
          gte: `${year}-01-01`,
          lte: `${year}-12-31`,
        },
      },
    })

    // ── Build month buckets (all 12, zero-filled) ─────────────────────────────
    const monthMap: Record<string, { income: number; expense: number }> = {}
    for (let m = 1; m <= 12; m++) {
      const key = `${year}-${String(m).padStart(2, '0')}`
      monthMap[key] = { income: 0, expense: 0 }
    }

    // ── Build category accumulators ───────────────────────────────────────────
    const incomeCats: Record<string, number> = {}
    const expenseCats: Record<string, number> = {}

    // ── YTD totals ────────────────────────────────────────────────────────────
    let ytdIncome = 0
    let ytdExpense = 0

    for (const entry of entries) {
      const monthKey = entry.date.slice(0, 7)           // 'yyyy-MM'
      const cat = entry.category ?? 'Uncategorized'

      if (entry.type === 'income') {
        if (monthMap[monthKey]) monthMap[monthKey]!.income += entry.amount
        incomeCats[cat] = (incomeCats[cat] ?? 0) + entry.amount
        ytdIncome += entry.amount
      } else {
        if (monthMap[monthKey]) monthMap[monthKey]!.expense += entry.amount
        expenseCats[cat] = (expenseCats[cat] ?? 0) + entry.amount
        ytdExpense += entry.amount
      }
    }

    const months = Object.entries(monthMap).map(([month, { income, expense }]) => ({
      month,
      income,
      expense,
      net: income - expense,
    }))

    const sortDesc = (map: Record<string, number>) =>
      Object.entries(map)
        .map(([category, total]) => ({ category, total }))
        .sort((a, b) => b.total - a.total)

    return NextResponse.json({
      year,
      months,
      categories: {
        income: sortDesc(incomeCats),
        expense: sortDesc(expenseCats),
      },
      ytd: {
        income: ytdIncome,
        expense: ytdExpense,
        net: ytdIncome - ytdExpense,
      },
    })
  } catch (err) {
    console.error('[sc/ledger/summary GET]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
