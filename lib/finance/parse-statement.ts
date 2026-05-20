import { createHash } from 'crypto'
import { PDFParse } from 'pdf-parse'

export interface ParsedTransaction {
  date: string        // YYYY-MM-DD
  description: string
  amount: number      // always positive
  type: 'income' | 'expense'
  statementHash: string
}

export interface ParseResult {
  transactions: ParsedTransaction[]
  errors: string[]
  format: string
}

const MONTH_MAP: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
}

function makeHashCsv(date: string, description: string, amount: number): string {
  return createHash('md5').update(`${date}|${description}|${amount.toFixed(2)}`).digest('hex').slice(0, 16)
}

// PDF hash includes running balance so identical same-day charges (e.g. two Roblox $7.06) stay unique
function makeHashPdf(date: string, description: string, amount: number, balance: number): string {
  return createHash('md5').update(`${date}|${description}|${amount.toFixed(2)}|${balance.toFixed(2)}`).digest('hex').slice(0, 16)
}

// ─── CSV ────────────────────────────────────────────────────────────────────

function parseDateCsv(raw: string): string | null {
  const s = raw.trim()
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (slash) return `${slash[3]}-${slash[1].padStart(2, '0')}-${slash[2].padStart(2, '0')}`
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const dash = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/)
  if (dash) return `${dash[3]}-${dash[1].padStart(2, '0')}-${dash[2].padStart(2, '0')}`
  return null
}

function cleanAmount(raw: string): number {
  return parseFloat(raw.replace(/[$,\s]/g, '')) || 0
}

function parseCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (const ch of line) {
    if (ch === '"') { inQuotes = !inQuotes }
    else if (ch === ',' && !inQuotes) { result.push(current.trim()); current = '' }
    else { current += ch }
  }
  result.push(current.trim())
  return result
}

function detectCsvColumns(headers: string[]) {
  const h = headers.map(s => s.toLowerCase().replace(/[^a-z]/g, ''))
  const dateIdx = h.findIndex(s => s.includes('date'))
  const descIdx = h.findIndex(s => s.includes('desc') || s.includes('narr') || s.includes('detail') || s.includes('memo') || s.includes('payee'))
  if (dateIdx === -1 || descIdx === -1) return null
  const debitIdx = h.findIndex(s => s.includes('withdrawal') || s.includes('debit'))
  const creditIdx = h.findIndex(s => s.includes('deposit') || s.includes('credit'))
  if (debitIdx !== -1 && creditIdx !== -1) return { format: 'scotiabank-csv', dateIdx, descIdx, debitIdx, creditIdx, amountIdx: null }
  const amountIdx = h.findIndex(s => s.includes('amount') || s.includes('amt'))
  if (amountIdx !== -1) return { format: 'generic-csv', dateIdx, descIdx, debitIdx: null, creditIdx: null, amountIdx }
  return null
}

export function parseStatementCsv(csvText: string): ParseResult {
  const errors: string[] = []
  const transactions: ParsedTransaction[] = []
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')

  let headerIdx = -1
  for (let i = 0; i < lines.length; i++) {
    if (/date/i.test(lines[i])) { headerIdx = i; break }
  }
  if (headerIdx === -1) return { transactions, errors: ['No "Date" header row found.'], format: 'unknown' }

  const cols = detectCsvColumns(parseCsvLine(lines[headerIdx]))
  if (!cols) return { transactions, errors: [`Unrecognised CSV columns: ${lines[headerIdx]}`], format: 'unknown' }

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    const cells = parseCsvLine(line)
    if (cells.length < 2) continue

    const date = parseDateCsv(cells[cols.dateIdx] ?? '')
    if (!date) continue
    const description = (cells[cols.descIdx] ?? '').replace(/"/g, '').trim()
    if (!description) continue

    let amount = 0
    let type: 'income' | 'expense' = 'expense'

    if (cols.format === 'scotiabank-csv' && cols.debitIdx != null && cols.creditIdx != null) {
      const debit = cleanAmount(cells[cols.debitIdx] ?? '')
      const credit = cleanAmount(cells[cols.creditIdx] ?? '')
      if (credit > 0) { amount = credit; type = 'income' }
      else if (debit > 0) { amount = debit; type = 'expense' }
      else continue
    } else if (cols.amountIdx != null) {
      const raw = cleanAmount(cells[cols.amountIdx] ?? '')
      if (raw < 0) { amount = Math.abs(raw); type = 'expense' }
      else if (raw > 0) { amount = raw; type = 'income' }
      else continue
    }

    transactions.push({ date, description, amount, type, statementHash: makeHashCsv(date, description, amount) })
  }

  return { transactions, errors, format: cols.format }
}

// ─── PDF (Scotiabank e-statement) ───────────────────────────────────────────

// Matches "Jan 10", "Apr 9", "Dec 10" at start of a line
const TX_DATE_RE = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(.+)$/i
const YEAR_LINE_RE = /^\s*(20\d{2})\s*$/
const AMOUNT_IN_LINE_RE = /([\d,]+\.\d{2})/g

function isJunkLine(line: string): boolean {
  const t = line.trim()
  if (t.length < 2) return true
  if (/^-+$/.test(t) || t === '|') return true
  if (/^\d+$/.test(t)) return true                       // standalone number
  if (/^\s*[-–]\s+\d+\s*$/.test(t)) return true         // "- 0358615"
  if (/^[A-Z]{2,6}$/.test(t)) return true               // "HRI", "ONCA"
  if (/^[A-Z]\d[A-Z]\s*\d[A-Z]\d/.test(t)) return true  // postal code "K1W 0L7"
  if (/^--\s*\d/.test(t)) return true                   // "-- 1 of 4 --"
  if (/\*\d{6,}\*/.test(t)) return true                 // "*222000000*"
  if (/^\d{4,5}\s+\d{4,5}/.test(t)) return true        // account number "61176 09570 89"
  if (/\b20\d{2}\s+to\s+[A-Z]/i.test(t)) return true   // date range "April 10 to May 9, 2026"
  if (/^(SBSAV|continued\s+on|page\s+\d|here.?s\s+what|amounts\s+amounts|date\s+trans|your\s+(preferred|account)|mr\s+[a-z]|questions\?|call\s+1\s|for\s+online\s|www\.|opening balance on|closing balance on|minus total|plus total)/i.test(t)) return true
  return false
}

function buildDescription(main: string, continuations: string[]): string {
  const raw = continuations.join(' ').trim()
  // Strip POS terminal prefix: Apos, Opos, Vpos, Mpos, Cpos, etc.
  const cont = raw.replace(/^[A-Za-z]pos\s+/i, '').trim()
  const m = main.toLowerCase()

  if (m.includes('point of sale purchase')) return cont || 'POS Purchase'
  if (m.includes('point of sale refund'))   return `Refund${cont ? `: ${cont}` : ''}`
  if (m.includes('error correction'))       return `Reversal${cont ? `: ${cont}` : ''}`
  if (m.startsWith('payroll dep'))          return `Payroll${cont ? ` - ${cont}` : ''}`
  if (m.startsWith('mb-transfer from'))     return 'MB Transfer In'
  if (m.startsWith('mb-transfer to'))       return 'MB Transfer Out'
  if (m.startsWith('withdrawal') && raw.toLowerCase().includes('interac')) return 'E-Transfer Sent'
  if (m.startsWith('deposit')   && raw.toLowerCase().includes('interac')) return 'E-Transfer Received'
  if (m.startsWith('investment'))           return `Investment${cont ? ` - ${cont}` : ''}`
  if (m.startsWith('misc. payment'))        return cont || 'Misc. payment'
  if (m.startsWith('withdrawal'))           return cont ? `Withdrawal - ${cont}` : 'Withdrawal'
  if (m.startsWith('deposit'))              return cont ? `Deposit - ${cont}` : 'Deposit'

  return cont ? `${main} - ${cont}` : main
}

export async function parseStatementPdf(buffer: Buffer): Promise<ParseResult> {
  const errors: string[] = []
  const transactions: ParsedTransaction[] = []

  let rawText: string
  try {
    const parser = new PDFParse({ data: buffer })
    const result = await parser.getText()
    rawText = result.text
  } catch {
    return { transactions, errors: ['Could not read PDF — file may be password-protected or corrupt.'], format: 'pdf' }
  }

  // Determine starting year from the first 4-digit year in the header area
  const yearMatch = rawText.slice(0, 600).match(/\b(20\d{2})\b/)
  let currentYear = yearMatch ? parseInt(yearMatch[1]) : new Date().getFullYear()

  const lines = rawText.replace(/\r/g, '').split('\n')

  // Pending transaction state
  let pendingDate: string | null = null
  let pendingMain = ''
  let pendingContinuations: string[] = []
  let prevBalance: number | null = null

  function commitPending() {
    if (!pendingDate) return

    // Extract all dollar amounts from the main line
    const amounts = [...pendingMain.matchAll(AMOUNT_IN_LINE_RE)].map(m => parseFloat(m[1].replace(/,/g, '')))
    if (amounts.length === 0) { pendingDate = null; return }

    // Description: text before the first amount
    const firstAmtIdx = pendingMain.search(AMOUNT_IN_LINE_RE)
    const rawMain = (firstAmtIdx > 0 ? pendingMain.slice(0, firstAmtIdx) : pendingMain).trim()

    const mainLower = rawMain.toLowerCase()

    // Skip opening / closing balance lines — just update prevBalance
    if (mainLower.includes('opening balance') || mainLower.includes('closing balance')) {
      prevBalance = amounts[amounts.length - 1]
      pendingDate = null
      return
    }

    // Need at least 2 amounts: txAmount and balance
    if (amounts.length < 2) { pendingDate = null; return }

    const txAmount = amounts[amounts.length - 2]
    const balance  = amounts[amounts.length - 1]

    // Determine type by comparing balance to previous balance
    let type: 'income' | 'expense'
    if (prevBalance !== null) {
      type = balance > prevBalance ? 'income' : 'expense'
    } else {
      // Fallback heuristic
      type = /payroll|deposit|error correction|refund|mb-transfer from/i.test(rawMain) ? 'income' : 'expense'
    }
    prevBalance = balance

    const description = buildDescription(rawMain, pendingContinuations)
    if (!description) { pendingDate = null; return }

    // PDF hash includes balance to handle duplicate same-day same-amount charges
    const statementHash = makeHashPdf(pendingDate, description, txAmount, balance)
    transactions.push({ date: pendingDate, description, amount: txAmount, type, statementHash })
    pendingDate = null
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    // Year marker (e.g. "2026" on its own line)
    if (YEAR_LINE_RE.test(line)) {
      currentYear = parseInt(line.trim())
      continue
    }

    if (isJunkLine(line)) continue

    // New transaction line starting with "MMM DD"
    const txMatch = line.match(TX_DATE_RE)
    if (txMatch) {
      commitPending()
      const mon = MONTH_MAP[txMatch[1].toLowerCase()]
      const day = txMatch[2].padStart(2, '0')
      pendingDate = `${currentYear}-${mon}-${day}`
      pendingMain = txMatch[3].trim()
      pendingContinuations = []
    } else if (pendingDate) {
      // Continuation line — attach to current pending transaction
      pendingContinuations.push(line)
    }
  }

  commitPending()

  return { transactions, errors, format: 'pdf-scotiabank' }
}
