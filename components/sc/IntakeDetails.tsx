'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { ClipboardList, Pencil, Loader2, Check, ChevronDown, ChevronRight, FileText } from 'lucide-react'
import { SC as C } from '@/lib/sc-theme'
import AutoTextarea from '@/components/ui/AutoTextarea'

/**
 * Read + edit surface for the latest client intake (ScIntake.sections) inside
 * the client profile drawer. Field groups are config-driven so the read grid
 * and the edit form stay in sync. The financial snapshot is derived data —
 * always read-only; the server recomputes it on every PATCH.
 */

type Field = { path: string; label: string; kind: 'text' | 'money' | 'area' }
type Group = { key: string; label: string; fields: Field[] }

const GROUPS: Group[] = [
  {
    key: 'client', label: 'Client information',
    fields: [
      { path: 'client.name', label: 'Name', kind: 'text' },
      { path: 'client.email', label: 'Email', kind: 'text' },
      { path: 'client.phone', label: 'Phone', kind: 'text' },
      { path: 'client.location', label: 'Region', kind: 'text' },
      { path: 'client.city', label: 'City', kind: 'text' },
      { path: 'client.age', label: 'Age', kind: 'text' },
      { path: 'client.lifeStage', label: 'Life stage', kind: 'text' },
      { path: 'client.advisor', label: 'Advisor', kind: 'text' },
    ],
  },
  {
    key: 'income', label: 'Income',
    fields: [
      { path: 'income.primaryMonthly', label: 'Primary (monthly)', kind: 'money' },
      { path: 'income.additional', label: 'Additional (monthly)', kind: 'money' },
      { path: 'income.sources', label: 'Sources', kind: 'text' },
      { path: 'income.frequency', label: 'Pay frequency', kind: 'text' },
      { path: 'income.stability', label: 'Stability', kind: 'text' },
      { path: 'income.expectedChanges', label: 'Expected changes', kind: 'area' },
    ],
  },
  {
    key: 'housing', label: 'Housing & utilities',
    fields: [
      { path: 'housing.type', label: 'Housing type', kind: 'text' },
      { path: 'housing.rentMortgage', label: 'Rent / mortgage', kind: 'money' },
      { path: 'housing.insurance', label: 'Insurance', kind: 'money' },
      { path: 'housing.utilities', label: 'Utilities', kind: 'money' },
      { path: 'housing.internet', label: 'Internet', kind: 'money' },
      { path: 'housing.phone', label: 'Phone', kind: 'money' },
      { path: 'housing.upcomingChanges', label: 'Upcoming changes', kind: 'area' },
    ],
  },
  {
    key: 'transport', label: 'Transportation',
    fields: [
      { path: 'transport.primary', label: 'Primary transport', kind: 'text' },
      { path: 'transport.carPayment', label: 'Car payment', kind: 'money' },
      { path: 'transport.insurance', label: 'Insurance', kind: 'money' },
      { path: 'transport.gasTransit', label: 'Gas / transit', kind: 'money' },
      { path: 'transport.maintenance', label: 'Maintenance', kind: 'money' },
      { path: 'transport.vehicleStatus', label: 'Vehicle status', kind: 'text' },
    ],
  },
  {
    key: 'living', label: 'Food, subscriptions & personal',
    fields: [
      { path: 'food.groceries', label: 'Groceries', kind: 'money' },
      { path: 'food.eatingOut', label: 'Eating out', kind: 'money' },
      { path: 'subscriptions.monthlyTotal', label: 'Subscriptions (monthly)', kind: 'money' },
      { path: 'subscriptions.list', label: 'Subscription list', kind: 'area' },
      { path: 'personal.beauty', label: 'Beauty', kind: 'money' },
      { path: 'personal.clothing', label: 'Clothing', kind: 'money' },
      { path: 'personal.healthInsurance', label: 'Health insurance', kind: 'money' },
      { path: 'personal.medical', label: 'Medical', kind: 'money' },
      { path: 'personal.therapy', label: 'Therapy', kind: 'money' },
      { path: 'personal.travelMonthly', label: 'Travel (monthly avg)', kind: 'money' },
      { path: 'personal.majorTrips', label: 'Major trips planned', kind: 'text' },
    ],
  },
  {
    key: 'family', label: 'Family support & giving',
    fields: [
      { path: 'family.support', label: 'Family support', kind: 'money' },
      { path: 'family.giving', label: 'Giving', kind: 'money' },
      { path: 'family.frequency', label: 'Frequency', kind: 'text' },
      { path: 'family.flexibility', label: 'Flexibility', kind: 'text' },
    ],
  },
  {
    key: 'cash', label: 'Cash & savings',
    fields: [
      { path: 'cash.checking', label: 'Checking', kind: 'money' },
      { path: 'cash.savings', label: 'Savings', kind: 'money' },
      { path: 'cash.hysa', label: 'High-yield savings', kind: 'money' },
      { path: 'cash.purpose', label: 'Purpose', kind: 'text' },
    ],
  },
  {
    key: 'goals', label: 'Goals & priorities',
    fields: [
      { path: 'goalsDetail.priorities', label: 'Priorities', kind: 'area' },
      { path: 'goalsDetail.shortTerm', label: 'Short term', kind: 'area' },
      { path: 'goalsDetail.midTerm', label: 'Mid term', kind: 'area' },
      { path: 'goalsDetail.longTerm', label: 'Long term', kind: 'area' },
    ],
  },
  {
    key: 'risk', label: 'Risk & style',
    fields: [
      { path: 'riskDetail.tolerance', label: 'Risk tolerance', kind: 'text' },
      { path: 'riskDetail.decisionStyle', label: 'Decision style', kind: 'text' },
      { path: 'riskDetail.constraints', label: 'Constraints', kind: 'area' },
    ],
  },
  {
    key: 'assessment', label: 'Advisor assessment',
    fields: [
      { path: 'advisorAssessment.impression', label: 'Impression', kind: 'area' },
      { path: 'advisorAssessment.redFlags', label: 'Red flags', kind: 'area' },
      { path: 'advisorAssessment.blindSpots', label: 'Blind spots', kind: 'area' },
      { path: 'advisorAssessment.opportunities', label: 'Opportunities', kind: 'area' },
      { path: 'advisorAssessment.readiness', label: 'Readiness', kind: 'text' },
      { path: 'advisorAssessment.nextAction', label: 'Next action', kind: 'text' },
    ],
  },
]

const SNAPSHOT_FIELDS: { key: string; label: string }[] = [
  { key: 'monthlyIncome', label: 'Monthly income' },
  { key: 'monthlyExpenses', label: 'Monthly expenses' },
  { key: 'disposable', label: 'Disposable' },
  { key: 'totalAssets', label: 'Total assets' },
  { key: 'totalLiabilities', label: 'Total liabilities' },
  { key: 'netWorth', label: 'Net worth' },
]

const REGION_SYMBOL: Record<string, string> = { US: '$', Canada: '$', UK: '£' }

type AnyObj = Record<string, unknown>

function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj
  for (const key of path.split('.')) {
    if (!cur || typeof cur !== 'object') return undefined
    cur = (cur as AnyObj)[key]
  }
  return cur
}

function setPath(obj: AnyObj, path: string, value: unknown): AnyObj {
  const keys = path.split('.')
  const next: AnyObj = { ...obj }
  let cur = next
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i]!
    const child = cur[k]
    cur[k] = child && typeof child === 'object' && !Array.isArray(child) ? { ...(child as AnyObj) } : {}
    cur = cur[k] as AnyObj
  }
  cur[keys[keys.length - 1]!] = value
  return next
}

function str(v: unknown): string {
  if (v === null || v === undefined) return ''
  return String(v)
}

type DebtRow = { name?: string; balance?: string; rate?: string; payment?: string }
type Intake = { id: string; sections: AnyObj; advisorNotes: string | null; updatedAt: string }

export default function IntakeDetails({ contactId, forceEdit = false }: { contactId: string; forceEdit?: boolean }) {
  const [intake, setIntake] = useState<Intake | null>(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<AnyObj>({})
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({ client: true, income: true })

  useEffect(() => {
    let alive = true
    setLoading(true)
    fetch(`/api/sc/intake/${contactId}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive) setIntake(d?.intake ?? null) })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [contactId])

  const startEdit = useCallback(() => {
    if (!intake) return
    setDraft(JSON.parse(JSON.stringify(intake.sections ?? {})))
    setEditing(true)
  }, [intake])

  // The drawer's pencil can push the intake into edit mode too
  useEffect(() => {
    if (forceEdit && intake && !editing) startEdit()
  }, [forceEdit, intake, editing, startEdit])

  const save = async () => {
    if (!intake) return
    setSaving(true)
    const res = await fetch(`/api/sc/intake/${contactId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sections: draft }),
    })
    setSaving(false)
    if (res.ok) {
      const d = await res.json() as { intake: Intake }
      setIntake(d.intake)
      setEditing(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-3" style={{ color: C.textDim }}>
        <Loader2 size={12} className="animate-spin" />
        <span className="text-xs">Loading intake…</span>
      </div>
    )
  }

  if (!intake) {
    return (
      <div>
        <p className="text-[10px] font-bold tracking-[0.15em] uppercase mb-2 flex items-center gap-1.5" style={{ color: C.goldDim }}>
          <ClipboardList size={10} /> Intake Details
        </p>
        <p className="text-xs" style={{ color: C.textDim }}>
          No intake on file —{' '}
          <Link href={`/sc/intake?contactId=${contactId}`} className="underline underline-offset-2 hover:opacity-80" style={{ color: C.gold }}>
            add an intake for them
          </Link>{' '}
          to capture their full financial picture.
        </p>
      </div>
    )
  }

  const sections = editing ? draft : (intake.sections ?? {})
  const symbol = REGION_SYMBOL[str(getPath(sections, 'client.location'))] ?? '$'

  const money = (v: unknown): string => {
    const s = str(v).trim()
    if (!s) return '—'
    const n = parseFloat(s)
    return Number.isFinite(n) ? `${symbol}${n.toLocaleString('en-US')}` : s
  }

  const snapshot = (getPath(sections, 'snapshot') ?? {}) as AnyObj
  const accounts = (getPath(sections, 'investments.accounts') ?? {}) as Record<string, { balance?: string; contribution?: string }>
  const accountNames = Object.keys(accounts).filter(k => str(accounts[k]?.balance).trim() || editing)
  const cards = (getPath(sections, 'debts.cards') ?? []) as DebtRow[]
  const loans = (getPath(sections, 'debts.loans') ?? []) as DebtRow[]

  const inputCls = 'w-full bg-transparent outline-none text-xs rounded-lg px-2.5 py-1.5'
  const inputStyle = { background: 'rgba(0,0,0,0.25)', border: `1px solid ${C.border}`, color: C.text } as const

  const setDebt = (kind: 'cards' | 'loans', i: number, key: keyof DebtRow, value: string) => {
    const rows = [...((getPath(draft, `debts.${kind}`) ?? []) as DebtRow[])]
    rows[i] = { ...rows[i], [key]: value }
    setDraft(d => setPath(d, `debts.${kind}`, rows))
  }

  const debtTable = (label: string, kind: 'cards' | 'loans', rows: DebtRow[]) => {
    const visible = rows.filter(r => str(r.name).trim() || str(r.balance).trim())
    if (!editing && visible.length === 0) return null
    return (
      <div className="mt-2">
        <p className="text-[9px] font-bold tracking-[0.12em] uppercase mb-1" style={{ color: C.textDim }}>{label}</p>
        <div className="space-y-1">
          {(editing ? rows : visible).map((r, i) => (
            editing ? (
              <div key={i} className="grid grid-cols-[2fr_1fr_1fr_1fr] gap-1.5">
                <input value={str(r.name)} placeholder="Name" onChange={e => setDebt(kind, i, 'name', e.target.value)} className={inputCls} style={inputStyle} />
                <input value={str(r.balance)} placeholder="Balance" onChange={e => setDebt(kind, i, 'balance', e.target.value)} className={inputCls} style={inputStyle} />
                <input value={str(r.rate)} placeholder="Rate %" onChange={e => setDebt(kind, i, 'rate', e.target.value)} className={inputCls} style={inputStyle} />
                <input value={str(r.payment)} placeholder="Payment" onChange={e => setDebt(kind, i, 'payment', e.target.value)} className={inputCls} style={inputStyle} />
              </div>
            ) : (
              <div key={i} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate" style={{ color: C.text }}>{str(r.name) || 'Unnamed'}</span>
                <span className="tabular-nums shrink-0" style={{ color: C.textDim }}>
                  {money(r.balance)}{str(r.rate).trim() ? ` · ${str(r.rate)}%` : ''}{str(r.payment).trim() ? ` · ${money(r.payment)}/mo` : ''}
                </span>
              </div>
            )
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl p-3 space-y-3" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold tracking-[0.15em] uppercase flex items-center gap-1.5" style={{ color: C.goldDim }}>
          <ClipboardList size={10} /> Intake Details
        </p>
        {editing ? (
          <div className="flex items-center gap-1.5">
            <button onClick={() => setEditing(false)} className="px-2.5 py-1 rounded-lg text-[10px] font-semibold" style={{ color: C.textDim }}>
              Cancel
            </button>
            <button onClick={save} disabled={saving}
              className="flex items-center gap-1 px-3 py-1 rounded-lg text-[10px] font-bold disabled:opacity-40"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
              {saving ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />} Save intake
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <Link href={`/sc/clients/${contactId}/snapshot`}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold transition-all hover:opacity-80"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
              title="Open the branded client financial snapshot (export to PDF)">
              <FileText size={11} /> Snapshot
            </Link>
            <button onClick={startEdit} className="p-1.5 rounded-lg transition-all hover:opacity-70"
              style={{ border: `1px solid ${C.border}` }} title="Edit intake details">
              <Pencil size={11} style={{ color: C.textDim }} />
            </button>
          </div>
        )}
      </div>

      {/* Snapshot — derived, always read-only */}
      <div className="grid grid-cols-3 gap-1.5">
        {SNAPSHOT_FIELDS.map(f => {
          const v = snapshot[f.key]
          const n = typeof v === 'number' ? v : parseFloat(str(v))
          const negative = Number.isFinite(n) && n < 0 && (f.key === 'disposable' || f.key === 'netWorth')
          return (
            <div key={f.key} className="rounded-lg px-2 py-1.5" style={{ background: 'rgba(0,0,0,0.2)', border: `1px solid ${C.borderDim}` }}>
              <p className="text-[8px] font-bold tracking-[0.1em] uppercase" style={{ color: C.textDim }}>{f.label}</p>
              <p className="text-[11px] font-bold tabular-nums" style={{ color: negative ? C.red : C.text }}>
                {Number.isFinite(n) ? `${symbol}${Math.round(n).toLocaleString('en-US')}` : '—'}
              </p>
            </div>
          )
        })}
      </div>
      {editing && (
        <p className="text-[9px]" style={{ color: C.textDim }}>Snapshot recomputes automatically when you save.</p>
      )}

      {/* Field groups */}
      <div className="space-y-1">
        {GROUPS.map(g => {
          const isOpen = editing || !!open[g.key]
          const filled = g.fields.filter(f => str(getPath(sections, f.path)).trim())
          if (!editing && filled.length === 0 && g.key !== 'client') return null
          return (
            <div key={g.key} className="rounded-lg overflow-hidden" style={{ border: `1px solid ${C.borderDim}` }}>
              <button
                onClick={() => !editing && setOpen(o => ({ ...o, [g.key]: !o[g.key] }))}
                className="w-full flex items-center justify-between px-2.5 py-2 text-left"
                style={{ background: 'rgba(0,0,0,0.15)' }}
              >
                <span className="text-[10px] font-bold tracking-[0.1em] uppercase" style={{ color: C.goldDim }}>{g.label}</span>
                {!editing && (isOpen
                  ? <ChevronDown size={11} style={{ color: C.textDim }} />
                  : <ChevronRight size={11} style={{ color: C.textDim }} />)}
              </button>
              {isOpen && (
                <div className="px-2.5 py-2 space-y-1.5">
                  {g.fields.map(f => {
                    const raw = getPath(sections, f.path)
                    if (editing) {
                      return (
                        <div key={f.path}>
                          <label className="text-[9px] font-bold tracking-[0.1em] uppercase block mb-0.5" style={{ color: C.textDim }}>{f.label}</label>
                          {f.kind === 'area' ? (
                            <AutoTextarea value={str(raw)} minRows={2}
                              onChange={e => setDraft(d => setPath(d, f.path, e.target.value))}
                              className={inputCls} style={inputStyle} />
                          ) : (
                            <input value={str(raw)}
                              onChange={e => setDraft(d => setPath(d, f.path, e.target.value))}
                              className={inputCls} style={inputStyle} />
                          )}
                        </div>
                      )
                    }
                    const display = f.kind === 'money' ? money(raw) : (str(raw).trim() || null)
                    if (!display || display === '—') return null
                    return (
                      <div key={f.path} className="flex items-start justify-between gap-3">
                        <span className="text-[10px] shrink-0 pt-px" style={{ color: C.textDim }}>{f.label}</span>
                        <span className="text-xs text-right" style={{ color: C.text }}>{display}</span>
                      </div>
                    )
                  })}

                  {/* Investments + debts live under the cash group */}
                  {g.key === 'cash' && (
                    <>
                      {(accountNames.length > 0 || editing) && (
                        <div className="mt-2">
                          <p className="text-[9px] font-bold tracking-[0.12em] uppercase mb-1" style={{ color: C.textDim }}>Investment accounts</p>
                          <div className="space-y-1">
                            {accountNames.map(name => (
                              editing ? (
                                <div key={name} className="grid grid-cols-[1.5fr_1fr_1fr] gap-1.5 items-center">
                                  <span className="text-[10px] truncate" style={{ color: C.textDim }}>{name}</span>
                                  <input value={str(accounts[name]?.balance)} placeholder="Balance"
                                    onChange={e => setDraft(d => setPath(d, `investments.accounts.${name}.balance`, e.target.value))}
                                    className={inputCls} style={inputStyle} />
                                  <input value={str(accounts[name]?.contribution)} placeholder="Monthly"
                                    onChange={e => setDraft(d => setPath(d, `investments.accounts.${name}.contribution`, e.target.value))}
                                    className={inputCls} style={inputStyle} />
                                </div>
                              ) : (
                                <div key={name} className="flex items-center justify-between gap-2 text-xs">
                                  <span className="truncate" style={{ color: C.text }}>{name}</span>
                                  <span className="tabular-nums shrink-0" style={{ color: C.textDim }}>
                                    {money(accounts[name]?.balance)}{str(accounts[name]?.contribution).trim() ? ` · ${money(accounts[name]?.contribution)}/mo` : ''}
                                  </span>
                                </div>
                              )
                            ))}
                          </div>
                        </div>
                      )}
                      {debtTable('Credit cards', 'cards', cards)}
                      {debtTable('Loans', 'loans', loans)}
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
