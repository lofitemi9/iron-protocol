import { NextResponse } from 'next/server'
import { google } from 'googleapis'
import { getAuthenticatedClient } from '@/lib/google-client'
import { prisma } from '@/lib/prisma'
import { autoTag, suggestCategory } from '@/lib/utils/autoTag'
import Anthropic from '@anthropic-ai/sdk'
import { requireOwner } from '@/lib/authz'
import { getCurrentUserId } from '@/lib/auth'

function ownerOnlyError(e: unknown): Response {
  const msg = e instanceof Error ? e.message : ''
  const name = e instanceof Error ? e.name : ''
  if (name === 'OwnerOnlyError') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (msg === 'Unauthenticated' || msg === 'Invalid session') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
}

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

// Scotiabank sender filter — OR syntax, no subject filter (too restrictive)
const SCOTIA_Q = '(from:scotiabank.com OR from:scotiaalerts.com OR from:scotiaonline.scotiabank.com)'

interface ParsedTransaction {
  amount: number
  description: string
  merchant: string
  type: 'expense' | 'income'
  date: string
}

function decodeBase64(encoded: string): string {
  return Buffer.from(encoded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8')
}

function extractBody(payload: {
  mimeType?: string | null
  body?: { data?: string | null } | null
  parts?: Array<{ mimeType?: string | null; body?: { data?: string | null } | null; parts?: unknown[] }> | null
}): string {
  if (payload.body?.data) return decodeBase64(payload.body.data)
  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) return decodeBase64(part.body.data)
    }
    for (const part of payload.parts) {
      if (part.mimeType === 'text/html' && part.body?.data) {
        return decodeBase64(part.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      }
    }
  }
  return ''
}

// Regex-based Scotia parser — covers the most common alert formats
function parseScotiaEmail(subject: string, body: string, emailDate: string): ParsedTransaction | null {
  const text = `${subject}\n${body}`

  // Amount: $1,234.56 or $12.34
  const amountMatch = text.match(/\$\s*([\d,]+\.\d{2})/i)
  if (!amountMatch) return null
  const amount = parseFloat(amountMatch[1].replace(/,/g, ''))

  // Determine type — debit/interac/purchase/withdrawal always wins over income signals
  const isExpense = /\bdebit\b|interac|purchase|withdrawal|payment|charged|scotiacard was used/i.test(text)
  const isIncome = !isExpense && /\bdeposit\b|\bcredit\b|refund|transfer.{0,20}to your/i.test(text)
  const type = isIncome ? 'income' : 'expense'

  // Merchant: "at MERCHANT NAME" — skip time patterns like "at 3:32 pm"
  let merchant = ''
  const merchantCandidates = [
    text.match(/\bat\s+([A-Z][A-Z0-9 &'.,#-]{2,39}?)(?:\s+on\b|\s+for\b|\s*[\n.])/i),
    text.match(/merchant[:\s]+([A-Z0-9 &'.,-]{2,40})/i),
    text.match(/payee[:\s]+([A-Z0-9 &'.,-]{2,40})/i),
    text.match(/location[:\s]+([A-Z0-9 &'.,-]{2,40})/i),
  ]
  for (const m of merchantCandidates) {
    if (!m) continue
    const candidate = m[1].trim()
    // Skip time patterns (e.g. "3:32 pm ET", "12:00") and single words that are clearly not merchants
    if (/^\d{1,2}:\d{2}/.test(candidate)) continue
    if (/^(am|pm|et|est|edt)$/i.test(candidate)) continue
    merchant = candidate
    break
  }

  // Date: try to extract from email, fallback to email receipt date
  let date = emailDate
  const dateMatch = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}/i)
    || text.match(/\d{4}-\d{2}-\d{2}/)
    || text.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/)
  if (dateMatch) {
    const parsed = new Date(dateMatch[0])
    if (!isNaN(parsed.getTime())) date = parsed.toISOString().split('T')[0]
  }

  const description = merchant || (isIncome ? 'Deposit' : 'Interac Purchase')
  return { amount, description, merchant, type, date }
}

// Claude fallback for emails that don't match regex
async function parseWithClaude(subject: string, body: string, emailDate: string): Promise<ParsedTransaction | null> {
  try {
    const msg = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 256,
      messages: [{
        role: 'user',
        content: `Extract the transaction from this Scotiabank alert email. Return ONLY valid JSON with keys: amount (number, CAD, no $ sign), merchant (string, empty if not found), type ("expense" or "income"), date (YYYY-MM-DD, use ${emailDate} if not found). IMPORTANT: "Interac Debit", "purchase", "withdrawal", "ScotiaCard was used" = expense. Only "deposit" or incoming transfer = income. Return null if not a transaction alert.\n\nSubject: ${subject}\n\nBody:\n${body.slice(0, 1500)}`,
      }],
    })
    const text = (msg.content[0] as { type: string; text: string }).text.trim()
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null
    const parsed = JSON.parse(jsonMatch[0])
    if (!parsed || !parsed.amount || isNaN(Number(parsed.amount))) return null
    return {
      amount: Number(parsed.amount),
      merchant: parsed.merchant || '',
      description: parsed.merchant || (parsed.type === 'income' ? 'Deposit' : 'Purchase'),
      type: parsed.type === 'income' ? 'income' : 'expense',
      date: parsed.date || emailDate,
    }
  } catch {
    return null
  }
}

const LAST_SYNC_KEY = 'gmail_last_sync'

/** GET — return the last sync date for display */
export async function GET() {
  try { await requireOwner() } catch (e) { return ownerOnlyError(e) }
  const setting = await prisma.appSetting.findUnique({ where: { key: LAST_SYNC_KEY } })
  return NextResponse.json({ lastSync: setting?.value ?? null })
}

/** DELETE — clear last sync date so next POST does a full 60-day re-pull */
export async function DELETE() {
  try { await requireOwner() } catch (e) { return ownerOnlyError(e) }
  await prisma.appSetting.deleteMany({ where: { key: LAST_SYNC_KEY } })
  return NextResponse.json({ cleared: true })
}

export async function POST() {
  try { await requireOwner() } catch (e) { return ownerOnlyError(e) }
  const userId = await getCurrentUserId()
  const client = await getAuthenticatedClient()
  if (!client) return NextResponse.json({ error: 'Google not connected' }, { status: 401 })

  const gmail = google.gmail({ version: 'v1', auth: client })

  // Use last sync date from AppSetting; fall back to 60 days on first run.
  // Apply a 2-day lookback overlap so emails near midnight don't get missed.
  const lastSyncSetting = await prisma.appSetting.findUnique({ where: { key: LAST_SYNC_KEY } })
  let afterDate: Date
  if (lastSyncSetting?.value) {
    afterDate = new Date(lastSyncSetting.value)
    afterDate.setDate(afterDate.getDate() - 2) // 2-day overlap for safety
  } else {
    afterDate = new Date()
    afterDate.setDate(1) // Always start from the 1st of current month on a fresh sync
    afterDate.setHours(0, 0, 0, 0)
  }
  const afterTs = Math.floor(afterDate.getTime() / 1000)
  const q = `${SCOTIA_Q} after:${afterTs}`

  const listRes = await gmail.users.messages.list({ userId: 'me', maxResults: 100, q })
  const messages = listRes.data.messages || []

  if (!messages.length) return NextResponse.json({ imported: 0, skipped: 0, total: 0, query: q, afterDate: afterDate.toISOString().split('T')[0] })

  let imported = 0
  let skipped = 0

  for (const msg of messages) {
    const msgId = msg.id!

    // Skip already-imported emails
    const existing = await prisma.transaction.findUnique({ where: { gmailMessageId: msgId } })
    if (existing) { skipped++; continue }

    const full = await gmail.users.messages.get({ userId: 'me', id: msgId, format: 'full' })
    const headers = full.data.payload?.headers || []
    const get = (name: string) => headers.find(h => h.name === name)?.value || ''

    const subject = get('Subject')
    const from = get('From')
    const dateHeader = get('Date')

    // Only process Scotiabank emails
    if (!from.toLowerCase().includes('scotiabank') && !from.toLowerCase().includes('scotiaalerts')) {
      skipped++
      continue
    }

    // Skip "Last 5 transactions" / account-summary digests — not individual transaction alerts
    if (/last\s+5\s+transactions?|account\s+summary|balance\s+summary|your\s+last\s+5/i.test(subject)) {
      skipped++
      continue
    }

    const emailDate = dateHeader
      ? new Date(dateHeader).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0]

    const body = extractBody(full.data.payload as Parameters<typeof extractBody>[0])

    // Try regex parser first, Claude fallback
    let parsed = parseScotiaEmail(subject, body, emailDate)
    if (!parsed) parsed = await parseWithClaude(subject, body, emailDate)
    if (!parsed) { skipped++; continue }

    const tags = autoTag(parsed.description, parsed.type)
    const category = suggestCategory(parsed.description, parsed.type)
      ?? (parsed.type === 'income' ? 'other_income' : 'miscellaneous')

    await prisma.transaction.create({
      data: {
        userId,
        date: parsed.date,
        amount: parsed.amount,
        description: parsed.description,
        merchant: parsed.merchant || null,
        category,
        type: parsed.type,
        tags,
        gmailMessageId: msgId,
        status: 'pending',
      },
    })
    imported++
  }

  // Persist sync timestamp so next run only pulls new emails
  const syncedAt = new Date().toISOString().split('T')[0]
  await prisma.appSetting.upsert({
    where: { key: LAST_SYNC_KEY },
    update: { value: syncedAt },
    create: { key: LAST_SYNC_KEY, value: syncedAt },
  })

  return NextResponse.json({ imported, skipped, total: messages.length, syncedAt, query: q, afterDate: afterDate.toISOString().split('T')[0] })
}
