import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { autoTag, suggestCategory } from '@/lib/utils/autoTag'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '2000') || 2000, 1), 5000)
  const type = searchParams.get('type')
  const status = searchParams.get('status') // 'pending' | 'confirmed' | null (all)
  const where: Record<string, unknown> = { userId }
  if (type) where.type = type
  if (status) where.status = status
  const transactions = await prisma.transaction.findMany({ where, orderBy: { date: 'desc' }, take: limit })
  return NextResponse.json(transactions)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { description, category, tags: clientTags, type, ...rest } = body

  // Backfill mode: re-tag + re-categorise all transactions that need it
  if (body.__backfill) {
    const needsWork = await prisma.transaction.findMany({
      where: {
        userId,
        OR: [
          { tags: { isEmpty: true } },
          { category: 'other' },
          { category: 'miscellaneous' },
          { category: 'other_income' },
        ],
      },
    })
    let count = 0
    for (const tx of needsWork) {
      const txType = tx.type as string
      const tags = autoTag(tx.description, txType)
      const suggested = suggestCategory(tx.description, txType)
      const needsCatFix = tx.category === 'other' || tx.category === 'miscellaneous' || tx.category === 'other_income'
      const newCategory = suggested ?? (needsCatFix ? (txType === 'income' ? 'other_income' : 'miscellaneous') : undefined)

      if (tags.length > 0 || newCategory) {
        await prisma.transaction.update({
          where: { id: tx.id },
          data: {
            ...(tags.length > 0 && { tags }),
            ...(newCategory && { category: newCategory }),
          },
        })
        count++
      }
    }
    return NextResponse.json({ backfilled: count })
  }

  const txType = (type as string) || 'expense'
  const autoTags = autoTag(description ?? '', txType)
  const suggestedCategory = suggestCategory(description ?? '', txType)

  // For expenses: prefer user-set category over auto, fall back to suggested
  // For income: always use the auto-detected income category (user rarely sets one)
  let finalCategory: string
  if (txType === 'income') {
    finalCategory = suggestedCategory ?? 'other_income'
  } else {
    finalCategory = category && category !== 'miscellaneous' && category !== 'other'
      ? category
      : (suggestedCategory ?? category ?? 'miscellaneous')
  }

  const finalTags: string[] = clientTags?.length ? clientTags : autoTags

  const transaction = await prisma.transaction.create({
    data: { ...rest, description, type: txType, category: finalCategory, tags: finalTags, userId },
  })
  return NextResponse.json(transaction)
}

export async function PATCH(req: Request) {
  const userId = await uid()
  const body = await req.json()
  const { id, description, category, tags, amount, type, isImpulse, date } = body
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  const existing = await prisma.transaction.findFirst({ where: { id, userId } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const updateData: Record<string, unknown> = {}
  if (description !== undefined) updateData.description = description
  if (category !== undefined) updateData.category = category
  if (tags !== undefined) updateData.tags = tags
  if (amount !== undefined) updateData.amount = amount
  if (type !== undefined) updateData.type = type
  if (isImpulse !== undefined) updateData.isImpulse = isImpulse
  if (date !== undefined) updateData.date = date

  // Re-run auto-tag on description change (unless tags explicitly provided)
  if (description !== undefined && tags === undefined) {
    const txType = type as string | undefined
    updateData.tags = autoTag(description, txType)
    if (category === undefined) {
      const suggested = suggestCategory(description, txType)
      if (suggested) updateData.category = suggested
    }
  }

  const { status } = body
  if (status !== undefined) updateData.status = status

  const transaction = await prisma.transaction.update({ where: { id }, data: updateData })
  return NextResponse.json(transaction)
}

export async function DELETE(req: Request) {
  const userId = await uid()
  const { searchParams } = new URL(req.url)
  if (searchParams.get('all') === 'true') {
    const { count } = await prisma.transaction.deleteMany({ where: { userId } })
    return NextResponse.json({ ok: true, deleted: count })
  }
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })
  await prisma.transaction.deleteMany({ where: { id, userId } })
  return NextResponse.json({ ok: true })
}
