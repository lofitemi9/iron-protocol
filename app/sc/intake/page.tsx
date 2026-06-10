'use client'

// Client intake — multi-slide wizard mirroring the advisor's existing intake form
// (reference: client - shokscapital/shoks_capital_intake_form-3.html).
// 16 slides, sticky progress bar, auto-computed financial snapshot,
// saves to ScIntake.sections JSON + creates a CRM contact + AI strategy overview.

import { useState, useMemo, useCallback, useEffect } from 'react'
import { ChevronLeft, ChevronRight, Check, Loader2, Plus, Trash2, ClipboardList, Sparkles, TrendingUp, Target, Zap } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { SC as C } from '@/lib/sc-theme'

// ── Field primitives ──────────────────────────────────────────────────────────

function Label({ children }: { children: React.ReactNode }) {
  return <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1.5" style={{ color: C.goldDim }}>{children}</label>
}

function TextField({ label, value, onChange, placeholder, type = 'text' }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string
}) {
  return (
    <div>
      <Label>{label}</Label>
      <input
        type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full bg-transparent outline-none text-sm rounded-lg px-3 py-2"
        style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text, colorScheme: 'dark' }}
      />
    </div>
  )
}

function MoneyField({ label, value, onChange, hint, symbol = '$' }: {
  label: string; value: string; onChange: (v: string) => void; hint?: string; symbol?: string
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center rounded-lg px-3" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
        <span className="text-sm mr-1" style={{ color: C.goldDim }}>{symbol}</span>
        <input
          type="number" min={0} step="0.01" value={value} onChange={e => onChange(e.target.value)} placeholder="0"
          className="w-full bg-transparent outline-none text-sm py-2"
          style={{ color: C.text }}
        />
      </div>
      {hint && <p className="text-[10px] mt-1" style={{ color: C.textDim }}>{hint}</p>}
    </div>
  )
}

function AreaField({ label, value, onChange, placeholder, rows = 3 }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number
}) {
  return (
    <div>
      <Label>{label}</Label>
      <textarea
        value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={rows}
        className="w-full bg-transparent outline-none text-sm leading-relaxed resize-none rounded-lg px-3 py-2"
        style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text }}
      />
    </div>
  )
}

function ChipGroup({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: string[]
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-1.5">
        {options.map(o => (
          <button
            key={o} type="button" onClick={() => onChange(o)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
            style={value === o
              ? { background: C.goldFaint, border: `1px solid ${C.gold}`, color: C.gold }
              : { background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}

// ── State shape ───────────────────────────────────────────────────────────────

type DebtRow = { name: string; balance: string; rate: string; payment: string }
type InvestRow = { balance: string; contribution: string }

// Region-adaptive account vocabulary — the advisor serves US, Canadian, and UK
// clients; the intake questions follow the client's location.
const REGION_ACCOUNTS: Record<string, string[]> = {
  US:     ['401(k)', 'Roth IRA', 'Traditional IRA', 'Brokerage', 'Rollover IRA'],
  Canada: ['RRSP', 'TFSA', 'FHSA', 'RESP', 'Non-registered'],
  UK:     ['Workplace Pension', 'Stocks & Shares ISA', 'SIPP', 'General Investment Account'],
}
const REGION_SAVINGS_LABEL: Record<string, string> = {
  US: 'HYSA', Canada: 'HISA', UK: 'Easy-access saver',
}
const REGION_SYMBOL: Record<string, string> = { US: '$', Canada: '$', UK: '£' }
const CLIENT_LOCATIONS = ['US', 'Canada', 'UK'] as const

const emptyDebt = (): DebtRow => ({ name: '', balance: '', rate: '', payment: '' })

function num(v: string): number {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function IntakePage() {
  const [slide, setSlide] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<{ strategyOverview: { picture: string; focus: string; action: string } } | null>(null)
  const [error, setError] = useState('')
  // When opened from an existing client ("run the intake form"), attach the
  // intake to THAT contact instead of creating a duplicate.
  const [contactId, setContactId] = useState<string | null>(null)

  // 0 — Client information
  const [client, setClient] = useState({ name: '', email: '', phone: '', date: new Date().toISOString().split('T')[0]!, advisor: '', location: 'US', city: '', age: '', lifeStage: '' })

  // Prefill from an existing contact when ?contactId=… is present
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('contactId')
    if (!id) return
    setContactId(id)
    fetch(`/api/sc/clients/${id}`).then(r => (r.ok ? r.json() : null)).then(d => {
      const c = d?.contact
      if (c) setClient(prev => ({ ...prev, name: c.name ?? prev.name, email: c.email ?? prev.email, phone: c.phone ?? prev.phone }))
    }).catch(() => {})
  }, [])
  const region = client.location || 'US'
  const symbol = REGION_SYMBOL[region] ?? '$'
  const investAccounts = REGION_ACCOUNTS[region] ?? REGION_ACCOUNTS.US!
  // 1 — Opening questions
  const [opening, setOpening] = useState({ moneyRelationship: '', successVision: '', sessionHopes: '' })
  // 2 — Income
  const [income, setIncome] = useState({ primaryMonthly: '', additional: '', sources: '', frequency: '', stability: '', expectedChanges: '' })
  // 3 — Housing & utilities
  const [housing, setHousing] = useState({ type: '', rentMortgage: '', insurance: '', utilities: '', internet: '', phone: '', upcomingChanges: '' })
  // 4 — Transportation
  const [transport, setTransport] = useState({ primary: '', carPayment: '', insurance: '', gasTransit: '', maintenance: '', vehicleStatus: '' })
  // 5 — Food & daily living
  const [food, setFood] = useState({ groceries: '', eatingOut: '', notes: '' })
  // 6 — Subscriptions
  const [subs, setSubs] = useState({ monthlyTotal: '', list: '' })
  // 7 — Personal, health & travel
  const [personal, setPersonal] = useState({ beauty: '', clothing: '', healthInsurance: '', medical: '', therapy: '', travelMonthly: '', majorTrips: '' })
  // 8 — Family support & giving
  const [family, setFamily] = useState({ support: '', giving: '', frequency: '', flexibility: '' })
  // 9 — Cash & savings
  const [cash, setCash] = useState({ checking: '', savings: '', hysa: '', purpose: '' })
  // 10 — Investments & retirement (rows lazily initialised per region's account names)
  const [invest, setInvest] = useState<Record<string, InvestRow>>({})
  const [investMeta, setInvestMeta] = useState({ employerMatch: '', autoInvesting: '' })
  // 11 — Debts
  const [cards, setCards] = useState<DebtRow[]>([emptyDebt()])
  const [loans, setLoans] = useState<DebtRow[]>([emptyDebt()])
  // 13 — Goals
  const [goals, setGoals] = useState({ priorities: '', shortTerm: '', midTerm: '', longTerm: '' })
  // 14 — Risk & style
  const [risk, setRisk] = useState({ tolerance: '', decisionStyle: '', constraints: '' })
  // 15 — Advisor notes
  const [advisor, setAdvisor] = useState({ redFlags: '', blindSpots: '', opportunities: '', impression: '', readiness: '', nextAction: '' })

  // 12 — Financial snapshot (auto-computed)
  const snapshot = useMemo(() => {
    const monthlyIncome = num(income.primaryMonthly) + num(income.additional)
    const monthlyExpenses =
      num(housing.rentMortgage) + num(housing.insurance) + num(housing.utilities) + num(housing.internet) + num(housing.phone) +
      num(transport.carPayment) + num(transport.insurance) + num(transport.gasTransit) + num(transport.maintenance) +
      num(food.groceries) + num(food.eatingOut) + num(subs.monthlyTotal) +
      num(personal.beauty) + num(personal.clothing) + num(personal.healthInsurance) + num(personal.medical) + num(personal.therapy) + num(personal.travelMonthly) +
      num(family.support) + num(family.giving) +
      [...cards, ...loans].reduce((s, d) => s + num(d.payment), 0)
    const totalAssets =
      num(cash.checking) + num(cash.savings) + num(cash.hysa) +
      Object.values(invest).reduce((s, r) => s + num(r.balance), 0)
    const totalLiabilities = [...cards, ...loans].reduce((s, d) => s + num(d.balance), 0)
    return {
      monthlyIncome,
      monthlyExpenses,
      disposable: monthlyIncome - monthlyExpenses,
      totalAssets,
      totalLiabilities,
      netWorth: totalAssets - totalLiabilities,
    }
  }, [income, housing, transport, food, subs, personal, family, cash, invest, cards, loans])

  const fmt$ = (n: number) => `${symbol}${Math.round(n).toLocaleString('en-US')}`

  const submit = useCallback(async () => {
    setSubmitting(true)
    setError('')
    try {
      const sections = {
        client, opening, income: { ...income, monthly: snapshot.monthlyIncome },
        housing, transport, food, subscriptions: subs, personal, family, cash,
        investments: { accounts: invest, ...investMeta },
        debts: { cards: cards.filter(c => c.name || c.balance), loans: loans.filter(l => l.name || l.balance) },
        snapshot,
        expenses: { total: snapshot.monthlyExpenses },
        goals: [goals.priorities, goals.shortTerm, goals.midTerm, goals.longTerm].filter(Boolean).join(' · '),
        goalsDetail: goals,
        riskTolerance: risk.tolerance,
        riskDetail: risk,
        advisorAssessment: advisor,
      }
      const res = await fetch('/api/sc/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sections,
          contactId: contactId || undefined,
          advisorNotes: advisor.impression || undefined,
          clientName: client.name || undefined,
          clientEmail: client.email || undefined,
          clientPhone: client.phone || undefined,
        }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setError(d.error ?? 'Save failed — try again.')
        return
      }
      const d = await res.json()
      // Normalize: new API returns {picture,focus,action}; tolerate a legacy string.
      const so = d.strategyOverview
      const overview = typeof so === 'string'
        ? { picture: so, focus: '', action: '' }
        : { picture: so?.picture ?? '', focus: so?.focus ?? '', action: so?.action ?? '' }
      setResult({ strategyOverview: overview })
    } catch {
      setError('Network error — try again.')
    } finally {
      setSubmitting(false)
    }
  }, [client, opening, income, housing, transport, food, subs, personal, family, cash, invest, investMeta, cards, loans, goals, risk, advisor, snapshot])

  // ── Debt row editors ──────────────────────────────────────────────────────
  const debtTable = (rows: DebtRow[], setRows: (r: DebtRow[]) => void, nameLabel: string, payLabel: string, addLabel: string) => (
    <div className="space-y-2">
      <div className="hidden md:grid grid-cols-[2fr_1fr_1fr_1fr_28px] gap-2 text-[9px] font-bold tracking-widest uppercase px-1" style={{ color: C.textDim }}>
        <span>{nameLabel}</span><span>Balance</span><span>Interest rate</span><span>{payLabel}</span><span />
      </div>
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr_28px] gap-2 items-center">
          <input value={row.name} onChange={e => setRows(rows.map((r, j) => j === i ? { ...r, name: e.target.value } : r))}
            placeholder={nameLabel} className="bg-transparent outline-none text-xs rounded-lg px-2.5 py-2 col-span-2 md:col-span-1"
            style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text }} />
          {(['balance', 'rate', 'payment'] as const).map(f => (
            <div key={f} className="flex items-center rounded-lg px-2" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
              <span className="text-[10px] mr-0.5" style={{ color: C.goldDim }}>{f === 'rate' ? '%' : symbol}</span>
              <input type="number" min={0} value={row[f]} onChange={e => setRows(rows.map((r, j) => j === i ? { ...r, [f]: e.target.value } : r))}
                placeholder="0" className="w-full bg-transparent outline-none text-xs py-2" style={{ color: C.text }} />
            </div>
          ))}
          <button type="button" onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [emptyDebt()])}
            className="p-1.5 rounded hover:opacity-70 justify-self-center">
            <Trash2 size={12} style={{ color: C.textDim }} />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => setRows([...rows, emptyDebt()])}
        className="flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-all hover:opacity-80"
        style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.goldDim }}>
        <Plus size={11} /> {addLabel}
      </button>
    </div>
  )

  // ── Slides ────────────────────────────────────────────────────────────────
  const slides: { eyebrow: string; title: string; body: React.ReactNode }[] = [
    {
      eyebrow: 'Getting started', title: 'Client information',
      body: (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TextField label="Client name *" value={client.name} onChange={v => setClient(p => ({ ...p, name: v }))} placeholder="Full name" />
          <TextField label="Email" value={client.email} onChange={v => setClient(p => ({ ...p, email: v }))} type="email" placeholder="client@email.com" />
          <TextField label="Phone" value={client.phone} onChange={v => setClient(p => ({ ...p, phone: v }))} type="tel" />
          <TextField label="Date" value={client.date} onChange={v => setClient(p => ({ ...p, date: v }))} type="date" />
          <TextField label="Advisor" value={client.advisor} onChange={v => setClient(p => ({ ...p, advisor: v }))} placeholder="Advisor name" />
          <TextField label="City" value={client.city} onChange={v => setClient(p => ({ ...p, city: v }))} placeholder="City, State / Province" />
          <TextField label="Age (optional)" value={client.age} onChange={v => setClient(p => ({ ...p, age: v }))} type="number" />
          <TextField label="Life stage" value={client.lifeStage} onChange={v => setClient(p => ({ ...p, lifeStage: v }))} placeholder="e.g. Early career, young family…" />
          <div className="md:col-span-2">
            <ChipGroup
              label="Client location — the questions adapt to this"
              value={client.location}
              onChange={v => setClient(p => ({ ...p, location: v }))}
              options={[...CLIENT_LOCATIONS]}
            />
          </div>
        </div>
      ),
    },
    {
      eyebrow: 'Before the numbers', title: 'Opening questions',
      body: (
        <div className="space-y-4">
          <p className="text-xs" style={{ color: C.textDim }}>These set the emotional frame for the session. Capture their words, not a summary.</p>
          <AreaField label={'"How would you describe your relationship with money?"'} value={opening.moneyRelationship} onChange={v => setOpening(p => ({ ...p, moneyRelationship: v }))} placeholder="Capture their words and tone…" />
          <AreaField label={'"What does financial success look like to you?"'} value={opening.successVision} onChange={v => setOpening(p => ({ ...p, successVision: v }))} placeholder="Security, freedom, legacy, status — what are they really chasing?" />
          <AreaField label={'"What are you hoping to get out of this session?"'} value={opening.sessionHopes} onChange={v => setOpening(p => ({ ...p, sessionHopes: v }))} placeholder="Their expectation sets the frame for everything that follows." />
        </div>
      ),
    },
    {
      eyebrow: 'Section 01', title: 'Income',
      body: (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <MoneyField symbol={symbol} label="Primary monthly income (after tax)" value={income.primaryMonthly} onChange={v => setIncome(p => ({ ...p, primaryMonthly: v }))} />
            <MoneyField symbol={symbol} label="Additional / irregular income" value={income.additional} onChange={v => setIncome(p => ({ ...p, additional: v }))} />
          </div>
          <TextField label="Income sources" value={income.sources} onChange={v => setIncome(p => ({ ...p, sources: v }))} placeholder="Salary, side business, rental…" />
          <ChipGroup label="Income frequency" value={income.frequency} onChange={v => setIncome(p => ({ ...p, frequency: v }))} options={['Bi-weekly', 'Monthly', 'Variable']} />
          <ChipGroup label="Income stability" value={income.stability} onChange={v => setIncome(p => ({ ...p, stability: v }))} options={['Stable', 'Somewhat stable', 'Unstable']} />
          <AreaField label="Expected changes (next 12 months)" value={income.expectedChanges} onChange={v => setIncome(p => ({ ...p, expectedChanges: v }))} rows={2} />
        </div>
      ),
    },
    {
      eyebrow: 'Section 02', title: 'Housing & utilities',
      body: (
        <div className="space-y-4">
          <ChipGroup label="Housing type" value={housing.type} onChange={v => setHousing(p => ({ ...p, type: v }))} options={['Rent', 'Own', 'Living with family', 'Shared housing']} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <MoneyField symbol={symbol} label="Rent / mortgage" value={housing.rentMortgage} onChange={v => setHousing(p => ({ ...p, rentMortgage: v }))} />
            <MoneyField symbol={symbol} label="Renters / home insurance" value={housing.insurance} onChange={v => setHousing(p => ({ ...p, insurance: v }))} />
            <MoneyField symbol={symbol} label="Utilities (electric, water, gas)" value={housing.utilities} onChange={v => setHousing(p => ({ ...p, utilities: v }))} />
            <MoneyField symbol={symbol} label="Internet / WiFi" value={housing.internet} onChange={v => setHousing(p => ({ ...p, internet: v }))} />
            <MoneyField symbol={symbol} label="Phone bill" value={housing.phone} onChange={v => setHousing(p => ({ ...p, phone: v }))} />
          </div>
          <AreaField label="Upcoming housing changes" value={housing.upcomingChanges} onChange={v => setHousing(p => ({ ...p, upcomingChanges: v }))} rows={2} />
        </div>
      ),
    },
    {
      eyebrow: 'Section 03', title: 'Transportation',
      body: (
        <div className="space-y-4">
          <ChipGroup label="Primary transport" value={transport.primary} onChange={v => setTransport(p => ({ ...p, primary: v }))} options={['Car', 'Public transit', 'Combination']} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <MoneyField symbol={symbol} label="Car payment(s)" value={transport.carPayment} onChange={v => setTransport(p => ({ ...p, carPayment: v }))} />
            <MoneyField symbol={symbol} label="Car insurance" value={transport.insurance} onChange={v => setTransport(p => ({ ...p, insurance: v }))} />
            <MoneyField symbol={symbol} label="Gas / transit" value={transport.gasTransit} onChange={v => setTransport(p => ({ ...p, gasTransit: v }))} />
            <MoneyField symbol={symbol} label="Maintenance (avg monthly)" value={transport.maintenance} onChange={v => setTransport(p => ({ ...p, maintenance: v }))} />
          </div>
          <ChipGroup label="Vehicle status" value={transport.vehicleStatus} onChange={v => setTransport(p => ({ ...p, vehicleStatus: v }))} options={['Owned outright', 'Financed', 'Lease ending soon', 'N/A']} />
        </div>
      ),
    },
    {
      eyebrow: 'Section 04', title: 'Food & daily living',
      body: (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <MoneyField symbol={symbol} label="Groceries (monthly avg)" value={food.groceries} onChange={v => setFood(p => ({ ...p, groceries: v }))} />
            <MoneyField symbol={symbol} label="Eating out / food delivery" value={food.eatingOut} onChange={v => setFood(p => ({ ...p, eatingOut: v }))} />
          </div>
          <AreaField label="Spending pattern notes" value={food.notes} onChange={v => setFood(p => ({ ...p, notes: v }))} rows={2} />
        </div>
      ),
    },
    {
      eyebrow: 'Section 05', title: 'Subscriptions & memberships',
      body: (
        <div className="space-y-4">
          <MoneyField symbol={symbol} label="Estimated monthly total" value={subs.monthlyTotal} onChange={v => setSubs(p => ({ ...p, monthlyTotal: v }))} />
          <AreaField label="What are they (list)" value={subs.list} onChange={v => setSubs(p => ({ ...p, list: v }))} placeholder="Streaming, gym, software…" rows={2} />
        </div>
      ),
    },
    {
      eyebrow: 'Section 06', title: 'Personal, health & travel',
      body: (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <MoneyField symbol={symbol} label="Beauty & hygiene" value={personal.beauty} onChange={v => setPersonal(p => ({ ...p, beauty: v }))} />
            <MoneyField symbol={symbol} label="Clothing" value={personal.clothing} onChange={v => setPersonal(p => ({ ...p, clothing: v }))} />
            <MoneyField symbol={symbol} label="Health insurance premiums" value={personal.healthInsurance} onChange={v => setPersonal(p => ({ ...p, healthInsurance: v }))} />
            <MoneyField symbol={symbol} label="Medications / medical" value={personal.medical} onChange={v => setPersonal(p => ({ ...p, medical: v }))} />
            <MoneyField symbol={symbol} label="Therapy / ongoing care" value={personal.therapy} onChange={v => setPersonal(p => ({ ...p, therapy: v }))} />
            <MoneyField symbol={symbol} label="Average monthly travel" value={personal.travelMonthly} onChange={v => setPersonal(p => ({ ...p, travelMonthly: v }))} />
          </div>
          <ChipGroup label="Major trips planned this year?" value={personal.majorTrips} onChange={v => setPersonal(p => ({ ...p, majorTrips: v }))} options={['Yes', 'No']} />
        </div>
      ),
    },
    {
      eyebrow: 'Section 07', title: 'Family support & giving',
      body: (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <MoneyField symbol={symbol} label="Sending money home / family support" value={family.support} onChange={v => setFamily(p => ({ ...p, support: v }))} />
            <MoneyField symbol={symbol} label="Tithes / offerings / donations" value={family.giving} onChange={v => setFamily(p => ({ ...p, giving: v }))} />
          </div>
          <ChipGroup label="Frequency" value={family.frequency} onChange={v => setFamily(p => ({ ...p, frequency: v }))} options={['Monthly', 'Occasional', 'Seasonal']} />
          <ChipGroup label="Fixed or flexible?" value={family.flexibility} onChange={v => setFamily(p => ({ ...p, flexibility: v }))} options={['Fixed', 'Somewhat flexible', 'Fully flexible']} />
        </div>
      ),
    },
    {
      eyebrow: 'Section 08', title: 'Cash & savings',
      body: (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <MoneyField symbol={symbol} label="Checking" value={cash.checking} onChange={v => setCash(p => ({ ...p, checking: v }))} />
            <MoneyField symbol={symbol} label="Savings" value={cash.savings} onChange={v => setCash(p => ({ ...p, savings: v }))} />
            <MoneyField symbol={symbol} label={REGION_SAVINGS_LABEL[region] ?? 'HYSA'} value={cash.hysa} onChange={v => setCash(p => ({ ...p, hysa: v }))} />
          </div>
          <AreaField label="Purpose of current savings" value={cash.purpose} onChange={v => setCash(p => ({ ...p, purpose: v }))} rows={2} placeholder="Emergency fund, house down payment…" />
        </div>
      ),
    },
    {
      eyebrow: 'Section 09', title: 'Investments & retirement',
      body: (
        <div className="space-y-4">
          <p className="text-xs" style={{ color: C.textDim }}>Account balances, contributions, and employer match.</p>
          <div className="space-y-2">
            <div className="hidden md:grid grid-cols-[1.4fr_1fr_1fr] gap-2 text-[9px] font-bold tracking-widest uppercase px-1" style={{ color: C.textDim }}>
              <span>Account type</span><span>Balance</span><span>Monthly contribution</span>
            </div>
            {investAccounts.map(acct => (
              <div key={acct} className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr_1fr] gap-2 items-center">
                <span className="text-xs font-semibold" style={{ color: C.text }}>{acct}</span>
                {(['balance', 'contribution'] as const).map(f => (
                  <div key={f} className="flex items-center rounded-lg px-2" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
                    <span className="text-[10px] mr-0.5" style={{ color: C.goldDim }}>{symbol}</span>
                    <input type="number" min={0} value={invest[acct]?.[f] ?? ''} placeholder="0"
                      onChange={e => setInvest(p => ({ ...p, [acct]: { ...(p[acct] ?? { balance: '', contribution: '' }), [f]: e.target.value } }))}
                      className="w-full bg-transparent outline-none text-xs py-2" style={{ color: C.text }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ChipGroup label="Employer match?" value={investMeta.employerMatch} onChange={v => setInvestMeta(p => ({ ...p, employerMatch: v }))} options={['Yes', 'No', 'Not sure']} />
            <ChipGroup label="Auto-investing?" value={investMeta.autoInvesting} onChange={v => setInvestMeta(p => ({ ...p, autoInvesting: v }))} options={['Yes', 'No']} />
          </div>
        </div>
      ),
    },
    {
      eyebrow: 'Section 10', title: 'Debts & liabilities',
      body: (
        <div className="space-y-5">
          <p className="text-xs" style={{ color: C.textDim }}>Credit cards and all loan types — enter as many as needed.</p>
          <div>
            <p className="text-xs font-bold mb-2" style={{ color: C.gold }}>Credit cards</p>
            {debtTable(cards, setCards, 'Card / lender', 'Min payment', 'Add credit card')}
          </div>
          <div>
            <p className="text-xs font-bold mb-1" style={{ color: C.gold }}>Loans</p>
            <p className="text-[10px] mb-2" style={{ color: C.textDim }}>Student, auto, personal, family, BNPL — enter any type.</p>
            {debtTable(loans, setLoans, 'Loan type / lender', 'Monthly payment', 'Add loan')}
          </div>
        </div>
      ),
    },
    {
      eyebrow: 'Advisor calculation', title: 'Financial snapshot',
      body: (
        <div className="space-y-4">
          <p className="text-xs" style={{ color: C.textDim }}>Auto-computed from everything entered so far — review with the client.</p>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {([
              ['Monthly income', snapshot.monthlyIncome, C.green],
              ['Monthly expenses', snapshot.monthlyExpenses, C.red],
              ['Disposable income', snapshot.disposable, snapshot.disposable >= 0 ? C.gold : C.red],
              ['Total assets', snapshot.totalAssets, C.green],
              ['Total liabilities', snapshot.totalLiabilities, C.red],
              ['Net worth', snapshot.netWorth, snapshot.netWorth >= 0 ? C.gold : C.red],
            ] as const).map(([label, val, color]) => (
              <div key={label} className="rounded-xl p-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
                <p className="text-[9px] font-bold tracking-[0.15em] uppercase mb-1" style={{ color: C.textDim }}>{label}</p>
                <p className="text-lg font-bold tabular-nums" style={{ color }}>{fmt$(val)}</p>
              </div>
            ))}
          </div>
        </div>
      ),
    },
    {
      eyebrow: 'Section 11', title: 'Goals & priorities',
      body: (
        <div className="space-y-4">
          <AreaField label="Top financial priorities" value={goals.priorities} onChange={v => setGoals(p => ({ ...p, priorities: v }))} rows={2} />
          <AreaField label="Short-term goals (0–12 months)" value={goals.shortTerm} onChange={v => setGoals(p => ({ ...p, shortTerm: v }))} rows={2} />
          <AreaField label="Mid-term goals (1–3 years)" value={goals.midTerm} onChange={v => setGoals(p => ({ ...p, midTerm: v }))} rows={2} />
          <AreaField label="Long-term goals (5+ years)" value={goals.longTerm} onChange={v => setGoals(p => ({ ...p, longTerm: v }))} rows={2} />
        </div>
      ),
    },
    {
      eyebrow: 'Sections 12 & 13', title: 'Risk, style & constraints',
      body: (
        <div className="space-y-4">
          <ChipGroup label="Risk tolerance" value={risk.tolerance} onChange={v => setRisk(p => ({ ...p, tolerance: v }))} options={['Conservative', 'Moderate', 'Aggressive']} />
          <ChipGroup label="Decision style" value={risk.decisionStyle} onChange={v => setRisk(p => ({ ...p, decisionStyle: v }))} options={['Wants guidance', 'Wants validation', 'Wants full control']} />
          <AreaField label="Constraints & non-negotiables" value={risk.constraints} onChange={v => setRisk(p => ({ ...p, constraints: v }))} rows={2} placeholder="Liquidity needs, ethical screens, family commitments…" />
        </div>
      ),
    },
    {
      eyebrow: 'Sections 14 & 15', title: 'Advisor notes & alignment',
      body: (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AreaField label="Red flags" value={advisor.redFlags} onChange={v => setAdvisor(p => ({ ...p, redFlags: v }))} rows={2} />
            <AreaField label="Blind spots" value={advisor.blindSpots} onChange={v => setAdvisor(p => ({ ...p, blindSpots: v }))} rows={2} />
            <AreaField label="Opportunities" value={advisor.opportunities} onChange={v => setAdvisor(p => ({ ...p, opportunities: v }))} rows={2} />
            <AreaField label="Overall impression" value={advisor.impression} onChange={v => setAdvisor(p => ({ ...p, impression: v }))} rows={2} />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <TextField label="Readiness score (1–10)" value={advisor.readiness} onChange={v => setAdvisor(p => ({ ...p, readiness: v }))} type="number" />
            <TextField label="Next action" value={advisor.nextAction} onChange={v => setAdvisor(p => ({ ...p, nextAction: v }))} placeholder="e.g. Follow-up session Friday, send plan draft…" />
          </div>
        </div>
      ),
    },
  ]

  const total = slides.length
  const pct = Math.round(((slide + 1) / total) * 100)
  const isLast = slide === total - 1
  const current = slides[slide]!

  // ── Success state ─────────────────────────────────────────────────────────
  if (result) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4 sc-page">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl p-8 space-y-5 text-center"
          style={{ background: C.surface, border: `1px solid ${C.border}` }}>
          <div className="w-14 h-14 rounded-full mx-auto flex items-center justify-center"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}` }}>
            <Check size={24} style={{ color: C.gold }} />
          </div>
          <div>
            <h2 className="text-xl font-bold" style={{ color: C.text }}>Intake saved</h2>
            <p className="text-xs mt-1" style={{ color: C.textDim }}>
              {contactId
                ? `Intake added to ${client.name || 'the client'}'s profile.`
                : client.name ? `${client.name} added to the CRM pipeline (Outreach).` : 'Saved to intake records.'}
            </p>
          </div>
          {(result.strategyOverview.picture || result.strategyOverview.focus || result.strategyOverview.action) && (
            <div className="rounded-xl p-4 text-left" style={{ background: C.goldFaint, borderLeft: `2px solid ${C.gold}` }}>
              <p className="text-[9px] font-bold tracking-[0.18em] uppercase mb-3 flex items-center gap-1.5" style={{ color: C.goldDim }}>
                <Sparkles size={10} /> Strategy overview
              </p>
              <div className="space-y-3">
                {([
                  { key: 'picture', label: 'Financial picture', Icon: TrendingUp },
                  { key: 'focus',   label: 'Primary focus',     Icon: Target },
                  { key: 'action',  label: 'Immediate action',  Icon: Zap },
                ] as const).map(({ key, label, Icon }) => {
                  const text = result.strategyOverview[key]
                  if (!text) return null
                  return (
                    <div key={key} className="flex gap-2.5">
                      <div className="flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center mt-0.5"
                        style={{ background: 'rgba(201,168,76,0.12)', border: `1px solid ${C.border}` }}>
                        <Icon size={13} style={{ color: C.gold }} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold tracking-[0.12em] uppercase mb-0.5" style={{ color: C.goldDim }}>{label}</p>
                        <p className="text-sm leading-relaxed" style={{ color: C.text }}>{text}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          <button onClick={() => window.location.reload()}
            className="px-6 py-2.5 rounded-xl text-sm font-bold transition-all hover:opacity-85"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
            New intake
          </button>
        </motion.div>
      </div>
    )
  }

  // ── Wizard ────────────────────────────────────────────────────────────────
  return (
    <div className="max-w-3xl mx-auto sc-page">
      {/* Sticky progress header */}
      <div className="sticky top-12 z-20 -mx-4 px-4 py-3 mb-6"
        style={{ background: 'rgba(5,8,16,0.92)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', borderBottom: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <ClipboardList size={14} style={{ color: C.gold }} />
            <span className="text-xs font-bold tracking-[0.18em] uppercase" style={{ color: C.gold }}>Client Intake</span>
          </div>
          <span className="text-[10px] tabular-nums" style={{ color: C.textDim }}>{slide + 1} / {total}</span>
        </div>
        <div className="h-[3px] rounded-full overflow-hidden" style={{ background: C.surfaceAlt }}>
          <motion.div className="h-full rounded-full" animate={{ width: `${pct}%` }} transition={{ duration: 0.35, ease: 'easeOut' }}
            style={{ background: C.gold }} />
        </div>
      </div>

      {/* Slide */}
      <AnimatePresence mode="wait">
        <motion.div
          key={slide}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="rounded-2xl p-6 md:p-8"
          style={{ background: C.surface, border: `1px solid ${C.border}` }}
        >
          <p className="text-[10px] font-bold tracking-[0.22em] uppercase mb-1" style={{ color: C.goldDim }}>{current.eyebrow}</p>
          <h1 className="text-xl font-bold tracking-tight mb-6" style={{ color: C.text }}>{current.title}</h1>
          {current.body}
        </motion.div>
      </AnimatePresence>

      {error && <p className="text-xs mt-3" style={{ color: C.red }}>{error}</p>}

      {/* Nav */}
      <div className="flex items-center justify-between mt-5 pb-10">
        <button
          onClick={() => setSlide(s => Math.max(0, s - 1))}
          disabled={slide === 0}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-30"
          style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
        >
          <ChevronLeft size={13} /> Back
        </button>

        {isLast ? (
          <button
            onClick={submit}
            disabled={submitting || !client.name.trim()}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold tracking-wide transition-all disabled:opacity-40 hover:opacity-85"
            style={{ background: C.gold, color: '#050810' }}
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {submitting ? 'Saving…' : 'Complete Intake'}
          </button>
        ) : (
          <button
            onClick={() => setSlide(s => Math.min(total - 1, s + 1))}
            className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all hover:opacity-85"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            Next <ChevronRight size={13} />
          </button>
        )}
      </div>
    </div>
  )
}
