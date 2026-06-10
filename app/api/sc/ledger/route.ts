import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { format } from 'date-fns'

// ── Validation helpers ────────────────────────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const VALID_TYPES = new Set(['income', 'expense'])

interface LedgerWriteFields {
  date?: string
  description?: string
  amount?: number
  type?: string
  category?: string | null
}

function validateFields(
  fields: LedgerWriteFields,
  requireAll: boolean,
): string | null {
  const { date, description, amount, type, category } = fields

  if (requireAll || date !== undefined) {
    if (!date || !DATE_RE.test(date)) {
      return 'date must match yyyy-MM-dd'
    }
  }

  if (requireAll || description !== undefined) {
    if (!description || description.trim().length === 0) {
      return 'description is required'
    }
    if (description.length > 200) {
      return 'description must be ≤200 characters'
    }
  }

  if (requireAll || amount !== undefined) {
    if (amount === undefined || amount === null) {
      return 'amount is required'
    }
    if (!isFinite(amount) || amount <= 0 || amount > 100_000_000) {
      return 'amount must be a finite number > 0 and ≤ 100000000'
    }
  }

  if (requireAll || type !== undefined) {
    if (!type || !VALID_TYPES.has(type)) {
      return "type must be 'income' or 'expense'"
    }
  }

  if (category !== undefined && category !== null) {
    if (category.length > 50) {
      return 'category must be ≤50 characters'
    }
  }

  return null
}

// ── GET /api/sc/ledger?month=yyyy-MM ─────────────────────────────────────────

export async function GET(req: Request) {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const month = searchParams.get('month') ?? format(new Date(), 'yyyy-MM')

  try {
    const entries = await prisma.scLedgerEntry.findMany({
      where: {
        userId,
        date: { startsWith: month },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    })

    const summary = entries.reduce(
      (acc, e) => {
        if (e.type === 'income') acc.income += e.amount
        else acc.expense += e.amount
        return acc
      },
      { income: 0, expense: 0 },
    )

    return NextResponse.json({
      entries,
      summary: {
        income: summary.income,
        expense: summary.expense,
        net: summary.income - summary.expense,
      },
    })
  } catch (err) {
    console.error('[sc/ledger GET]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ── POST /api/sc/ledger ───────────────────────────────────────────────────────

export async function POST(req: Request) {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  let body: LedgerWriteFields
  try {
    body = (await req.json()) as LedgerWriteFields
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const validationError = validateFields(body, true)
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 })
  }

  try {
    const entry = await prisma.scLedgerEntry.create({
      data: {
        userId,
        date: body.date!,
        description: body.description!.trim(),
        amount: body.amount!,
        type: body.type!,
        category: body.category ?? null,
      },
    })

    return NextResponse.json({ entry }, { status: 201 })
  } catch (err) {
    console.error('[sc/ledger POST]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ── PATCH /api/sc/ledger ──────────────────────────────────────────────────────

export async function PATCH(req: Request) {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  let body: LedgerWriteFields & { id?: string }
  try {
    body = (await req.json()) as LedgerWriteFields & { id?: string }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { id, ...fields } = body

  if (!id) {
    return NextResponse.json({ error: 'id is required' }, { status: 400 })
  }

  // Validate only the fields that were provided
  const validationError = validateFields(fields, false)
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 })
  }

  try {
    // Ownership check
    const existing = await prisma.scLedgerEntry.findFirst({
      where: { id, userId },
    })
    if (!existing) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    const updateData: Partial<{
      date: string
      description: string
      amount: number
      type: string
      category: string | null
    }> = {}

    if (fields.date !== undefined) updateData.date = fields.date
    if (fields.description !== undefined) updateData.description = fields.description.trim()
    if (fields.amount !== undefined) updateData.amount = fields.amount
    if (fields.type !== undefined) updateData.type = fields.type
    if (fields.category !== undefined) updateData.category = fields.category ?? null

    const entry = await prisma.scLedgerEntry.update({
      where: { id },
      data: updateData,
    })

    return NextResponse.json({ entry })
  } catch (err) {
    console.error('[sc/ledger PATCH]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ── DELETE /api/sc/ledger ─────────────────────────────────────────────────────

export async function DELETE(req: Request) {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }

  let body: { id?: string }
  try {
    body = (await req.json()) as { id?: string }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { id } = body
  if (!id) {
    return NextResponse.json({ error: 'id is required' }, { status: 400 })
  }

  try {
    const result = await prisma.scLedgerEntry.deleteMany({
      where: { id, userId },
    })

    return NextResponse.json({ ok: true, deleted: result.count })
  } catch (err) {
    console.error('[sc/ledger DELETE]', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
