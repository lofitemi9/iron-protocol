/**
 * intake-snapshot.ts
 *
 * Server-side snapshot computation from persisted ScIntake.sections JSON.
 * Mirrors the useMemo formula in app/sc/intake/page.tsx — keep in sync.
 *
 * Persisted shape differences from live page state:
 *  - investments.accounts  → Record<string, { balance: string|number, contribution?: ... }>
 *  - debts.cards / debts.loans → { name, balance, rate, payment }[]
 *  - subscriptions key    → 'subscriptions' (not a local 'subs' variable)
 *
 * Defensive: treats missing sections/fields as 0 — never throws on old intakes.
 */

export interface IntakeSnapshot {
  monthlyIncome: number
  monthlyExpenses: number
  disposable: number
  totalAssets: number
  totalLiabilities: number
  netWorth: number
}

/** Coerce any value to a finite number; returns 0 for '', null, undefined, NaN. */
function num(v: unknown): number {
  if (v === '' || v === null || v === undefined) return 0
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) ? n : 0
}

type AnyObj = Record<string, unknown>

function obj(v: unknown): AnyObj {
  return (v && typeof v === 'object' && !Array.isArray(v)) ? (v as AnyObj) : {}
}

function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

export function computeIntakeSnapshot(sections: unknown): IntakeSnapshot {
  const s = obj(sections)

  // ── Income ────────────────────────────────────────────────────────────────
  const income = obj(s.income)
  const monthlyIncome = num(income.primaryMonthly) + num(income.additional)

  // ── Expenses ──────────────────────────────────────────────────────────────
  const housing = obj(s.housing)
  const transport = obj(s.transport)
  const food = obj(s.food)
  const subscriptions = obj(s.subscriptions)
  const personal = obj(s.personal)
  const family = obj(s.family)
  const debts = obj(s.debts)

  const housingExp =
    num(housing.rentMortgage) + num(housing.insurance) + num(housing.utilities) +
    num(housing.internet) + num(housing.phone)

  const transportExp =
    num(transport.carPayment) + num(transport.insurance) +
    num(transport.gasTransit) + num(transport.maintenance)

  const foodExp = num(food.groceries) + num(food.eatingOut)

  const subsExp = num(subscriptions.monthlyTotal)

  const personalExp =
    num(personal.beauty) + num(personal.clothing) + num(personal.healthInsurance) +
    num(personal.medical) + num(personal.therapy) + num(personal.travelMonthly)

  const familyExp = num(family.support) + num(family.giving)

  // Debt minimum payments (cards + loans combined)
  const cards = arr(debts.cards)
  const loans = arr(debts.loans)
  const debtPayments = [...cards, ...loans].reduce((sum: number, d) => sum + num(obj(d).payment), 0)

  const monthlyExpenses =
    housingExp + transportExp + foodExp + subsExp + personalExp + familyExp + debtPayments

  // ── Assets ────────────────────────────────────────────────────────────────
  const cash = obj(s.cash)
  const investments = obj(s.investments)
  // investments.accounts is a Record<string, { balance, contribution }>
  const accounts = obj(investments.accounts)
  const investmentTotal = Object.values(accounts).reduce(
    (sum: number, acct) => sum + num(obj(acct).balance),
    0,
  )

  const totalAssets =
    num(cash.checking) + num(cash.savings) + num(cash.hysa) + investmentTotal

  // ── Liabilities ───────────────────────────────────────────────────────────
  const totalLiabilities = [...cards, ...loans].reduce(
    (sum: number, d) => sum + num(obj(d).balance),
    0,
  )

  return {
    monthlyIncome,
    monthlyExpenses,
    disposable: monthlyIncome - monthlyExpenses,
    totalAssets,
    totalLiabilities,
    netWorth: totalAssets - totalLiabilities,
  }
}
