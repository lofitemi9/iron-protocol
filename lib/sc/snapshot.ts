/**
 * Derives the Client Financial Snapshot model from a raw ScIntake.sections blob.
 * Pure + framework-free so the print page and the AI narrative route share one
 * source of truth. Intake values are user-entered strings, so everything is
 * parsed defensively.
 */

/** AI-written narrative blocks for the snapshot deck (cached on ScIntake). */
export type SnapshotNarrative = {
  headline: string
  spendingNote: string
  accountsNote: string
  tension: { tag: string; title: string; body: string }
  debtNote: string
  priorities: { tag: string; title: string; body: string }[]
  sequence: string
  guidanceNote: string
  recommendedMonthly: number
}

export type SnapshotCategory = { label: string; amount: number }
export type SnapshotAccount = { label: string; amount: number; kind: 'cash' | 'invest' }
export type SnapshotDebt = { name: string; balance: number; rate: number | null; payment: number | null }

export type SnapshotData = {
  client: { name: string; location: string; city: string; age: string; lifeStage: string; advisor: string }
  symbol: string
  monthlyIncome: number
  monthlyExpenses: number
  disposable: number
  liquidCash: number
  invested: number
  totalAssets: number
  totalLiabilities: number
  netWorth: number
  cashRunwayMonths: number | null
  spending: SnapshotCategory[]
  accounts: SnapshotAccount[]
  debts: SnapshotDebt[]
  topDebtRate: number | null
  goals: { priorities: string; shortTerm: string; midTerm: string; longTerm: string }
  risk: string
}

type AnyObj = Record<string, unknown>

const REGION_SYMBOL: Record<string, string> = { US: '$', Canada: '$', UK: '£' }

function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj
  for (const key of path.split('.')) {
    if (!cur || typeof cur !== 'object') return undefined
    cur = (cur as AnyObj)[key]
  }
  return cur
}

/** Parse a user-entered money/number string ("$1,234.50", "1200") → number. */
function num(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  const s = String(v ?? '').replace(/[^0-9.\-]/g, '')
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

function str(obj: unknown, path: string): string {
  const v = getPath(obj, path)
  return v === null || v === undefined ? '' : String(v)
}

function sumPaths(s: AnyObj, paths: string[]): number {
  return paths.reduce((acc, p) => acc + num(getPath(s, p)), 0)
}

export function buildSnapshot(sections: AnyObj): SnapshotData {
  const s = sections ?? {}
  const location = str(s, 'client.location') || 'US'
  const symbol = REGION_SYMBOL[location] ?? '$'

  const snap = (getPath(s, 'snapshot') ?? {}) as AnyObj

  // ── Spending categories (monthly) ──
  const spendDefs: { label: string; paths: string[] }[] = [
    { label: 'Housing & Utilities', paths: ['housing.rentMortgage', 'housing.insurance', 'housing.utilities', 'housing.internet', 'housing.phone'] },
    { label: 'Transportation', paths: ['transport.carPayment', 'transport.insurance', 'transport.gasTransit', 'transport.maintenance'] },
    { label: 'Food & Dining', paths: ['food.groceries', 'food.eatingOut'] },
    { label: 'Subscriptions', paths: ['subscriptions.monthlyTotal'] },
    { label: 'Personal & Health', paths: ['personal.beauty', 'personal.clothing', 'personal.healthInsurance', 'personal.medical', 'personal.therapy', 'personal.travelMonthly'] },
    { label: 'Family & Giving', paths: ['family.support', 'family.giving'] },
  ]
  const spending = spendDefs
    .map(d => ({ label: d.label, amount: sumPaths(s, d.paths) }))
    .filter(c => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)

  // ── Cash + investment accounts ──
  const checking = num(getPath(s, 'cash.checking'))
  const savings = num(getPath(s, 'cash.savings'))
  const hysa = num(getPath(s, 'cash.hysa'))
  const liquidCash = checking + savings + hysa

  const invAccounts = (getPath(s, 'investments.accounts') ?? {}) as Record<string, { balance?: unknown }>
  const investRows: SnapshotAccount[] = Object.entries(invAccounts)
    .map(([name, v]) => ({ label: name, amount: num(v?.balance), kind: 'invest' as const }))
    .filter(a => a.amount > 0)
  const invested = investRows.reduce((acc, a) => acc + a.amount, 0)

  const cashRows: SnapshotAccount[] = [
    { label: 'Checking', amount: checking, kind: 'cash' as const },
    { label: 'Savings', amount: savings, kind: 'cash' as const },
    { label: 'High-Yield Savings', amount: hysa, kind: 'cash' as const },
  ].filter(a => a.amount > 0)
  const accounts = [...cashRows, ...investRows].sort((a, b) => b.amount - a.amount)

  // ── Debts ──
  const cards = (getPath(s, 'debts.cards') ?? []) as AnyObj[]
  const loans = (getPath(s, 'debts.loans') ?? []) as AnyObj[]
  const debts: SnapshotDebt[] = [...cards, ...loans]
    .map(r => ({
      name: String(r.name ?? '').trim() || 'Unnamed',
      balance: num(r.balance),
      rate: str(r, 'rate').trim() ? num(r.rate) : null,
      payment: str(r, 'payment').trim() ? num(r.payment) : null,
    }))
    .filter(d => d.balance > 0)
    .sort((a, b) => b.balance - a.balance)
  const topDebtRate = debts.reduce<number | null>((max, d) => (d.rate !== null && (max === null || d.rate > max) ? d.rate : max), null)

  // ── Totals (prefer the intake's computed snapshot, else derive) ──
  const monthlyIncome = num(snap.monthlyIncome) || sumPaths(s, ['income.primaryMonthly', 'income.additional'])
  const monthlyExpenses = num(snap.monthlyExpenses) || spending.reduce((acc, c) => acc + c.amount, 0)
  const totalAssets = num(snap.totalAssets) || liquidCash + invested
  const totalLiabilities = num(snap.totalLiabilities) || debts.reduce((acc, d) => acc + d.balance, 0)
  const netWorth = snap.netWorth !== undefined && snap.netWorth !== '' ? num(snap.netWorth) : totalAssets - totalLiabilities
  const disposable = snap.disposable !== undefined && snap.disposable !== '' ? num(snap.disposable) : monthlyIncome - monthlyExpenses
  const cashRunwayMonths = monthlyExpenses > 0 ? Math.round(liquidCash / monthlyExpenses) : null

  return {
    client: {
      name: str(s, 'client.name') || 'Client',
      location,
      city: str(s, 'client.city'),
      age: str(s, 'client.age'),
      lifeStage: str(s, 'client.lifeStage'),
      advisor: str(s, 'client.advisor') || 'Shoks Capital',
    },
    symbol,
    monthlyIncome,
    monthlyExpenses,
    disposable,
    liquidCash,
    invested,
    totalAssets,
    totalLiabilities,
    netWorth,
    cashRunwayMonths,
    spending,
    accounts,
    debts,
    topDebtRate,
    goals: {
      priorities: str(s, 'goalsDetail.priorities'),
      shortTerm: str(s, 'goalsDetail.shortTerm'),
      midTerm: str(s, 'goalsDetail.midTerm'),
      longTerm: str(s, 'goalsDetail.longTerm'),
    },
    risk: str(s, 'riskDetail.tolerance'),
  }
}

/** Projected portfolio value if `monthly` is invested at `rate` for n years (future value of an annuity). */
export function projectGrowth(monthly: number, years: number, annualRate = 0.08): number {
  const r = annualRate / 12
  const n = years * 12
  if (r === 0) return Math.round(monthly * n)
  return Math.round(monthly * ((Math.pow(1 + r, n) - 1) / r))
}
