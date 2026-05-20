import { NextRequest, NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { parseStatementCsv, parseStatementPdf } from '@/lib/finance/parse-statement'
import { suggestCategory, autoTag } from '@/lib/utils/autoTag'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function POST(req: NextRequest) {
  try {
    const userId = await uid()
    const formData = await req.formData()
    const file = formData.get('file')
    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 })
    }

    const f = file as File
    const isPdf = f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf'

    let transactions, errors, format
    if (isPdf) {
      const buffer = Buffer.from(await f.arrayBuffer())
      ;({ transactions, errors, format } = await parseStatementPdf(buffer))
    } else {
      const text = await f.text()
      ;({ transactions, errors, format } = parseStatementCsv(text))
    }

    if (transactions.length === 0) {
      return NextResponse.json({ imported: 0, skipped: 0, errors, format })
    }

    let imported = 0
    let skipped = 0

    // Auto-confirm transactions from months before the current month
    const currentMonthStart = new Date().toISOString().slice(0, 7) // "YYYY-MM"

    for (const tx of transactions) {
      const existing = await prisma.transaction.findUnique({
        where: { statementHash: tx.statementHash },
        select: { id: true },
      })
      if (existing) { skipped++; continue }

      const category = suggestCategory(tx.description, tx.type) ?? 'miscellaneous'
      const tags = autoTag(tx.description, tx.type)
      const status = tx.date.slice(0, 7) < currentMonthStart ? 'confirmed' : 'pending'

      await prisma.transaction.create({
        data: {
          userId,
          date: tx.date,
          amount: tx.amount,
          description: tx.description,
          category,
          type: tx.type,
          tags,
          statementHash: tx.statementHash,
          status,
        },
      })
      imported++
    }

    return NextResponse.json({ imported, skipped, errors, format, total: transactions.length })
  } catch (err) {
    console.error('import-statement error:', err)
    return NextResponse.json({ error: 'Failed to process statement' }, { status: 500 })
  }
}
