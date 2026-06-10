'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  TrendingUp, Download, Plus, Trash2, Loader2, Pencil, X, Check,
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'
import { SC as C, useScChartColors } from '@/lib/sc-theme'

type LedgerEntry = {
  id: string
  date: string
  description: string
  amount: number
  type: 'income' | 'expense'
  category: string | null
}

type Summary = {
  year: number
  months: { month: string; income: number; expense: number; net: number }[]
  categories: {
    income: { category: string; total: number }[]
    expense: { category: string; total: number }[]
  }
  ytd: { income: number; expense: number; net: number }
}

const LEDGER_CATEGORIES = ['Advisory fees', 'Setup fees', 'Software', 'Marketing', 'Licensing', 'Office', 'Travel', 'Other']
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function fmt(n: number, d = 0) {
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}
function fmtUSD(n: number, d = 0) {
  return (n < 0 ? '−$' : '$') + fmt(Math.abs(n), d)
}

function StatBox({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: string }) {
  return (
    <div className="rounded-xl p-4 space-y-1" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
      <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: C.goldDim }}>{label}</p>
      <p className="text-xl font-bold tabular-nums" style={{ color: accent ?? C.text }}>{value}</p>
      {sub && <p className="text-[10px]" style={{ color: C.textDim }}>{sub}</p>}
    </div>
  )
}

function SectionCard({ title, action, children }: { title?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl p-5 space-y-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3">
          {title && <h3 className="text-[10px] uppercase tracking-widest font-bold" style={{ color: C.goldDim }}>{title}</h3>}
          {action}
        </div>
      )}
      {children}
    </div>
  )
}

function CategoryBars({ rows, color }: { rows: { category: string; total: number }[]; color: string }) {
  if (rows.length === 0) {
    return <p className="text-xs py-3 text-center" style={{ color: C.textDim }}>No entries yet this year.</p>
  }
  const max = rows[0]!.total || 1
  return (
    <div className="space-y-2.5">
      {rows.slice(0, 6).map(r => (
        <div key={r.category}>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs" style={{ color: C.text }}>{r.category}</span>
            <span className="text-xs font-bold tabular-nums" style={{ color: C.textDim }}>{fmtUSD(r.total)}</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: C.surfaceAlt }}>
            <div className="h-full rounded-full" style={{ width: `${Math.max(3, (r.total / max) * 100)}%`, background: color, opacity: 0.75 }} />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function BusinessFinancePage() {
  const K = useScChartColors() // resolved values for SVG/recharts (var() does not resolve in attrs)
  const today = new Date().toISOString().split('T')[0]!
  const thisMonth = today.slice(0, 7)

  const [month, setMonth] = useState(thisMonth)
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [monthSummary, setMonthSummary] = useState({ income: 0, expense: 0, net: 0 })
  const [summary, setSummary] = useState<Summary | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ date: today, description: '', amount: '', type: 'income' as 'income' | 'expense', category: 'Advisory fees' })

  const [editId, setEditId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState({ date: '', description: '', amount: '', type: 'income' as 'income' | 'expense', category: '' })

  const year = month.slice(0, 4)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [m, y] = await Promise.all([
        fetch(`/api/sc/ledger?month=${month}`).then(r => r.json()),
        fetch(`/api/sc/ledger/summary?year=${year}`).then(r => r.json()),
      ])
      setEntries(m.entries ?? [])
      setMonthSummary(m.summary ?? { income: 0, expense: 0, net: 0 })
      if (y.months) setSummary(y)
    } finally {
      setLoading(false)
    }
  }, [month, year])

  useEffect(() => { load() }, [load])

  const add = async () => {
    const amt = parseFloat(form.amount)
    if (!form.description.trim() || !Number.isFinite(amt) || amt <= 0) return
    setSaving(true)
    const res = await fetch('/api/sc/ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: form.date, description: form.description.trim(), amount: amt, type: form.type, category: form.category }),
    })
    setSaving(false)
    if (res.ok) {
      setForm(f => ({ ...f, description: '', amount: '' }))
      load()
    }
  }

  const remove = async (id: string) => {
    setEntries(prev => prev.filter(e => e.id !== id))
    await fetch('/api/sc/ledger', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    load()
  }

  const startEdit = (e: LedgerEntry) => {
    setEditId(e.id)
    setEditForm({ date: e.date, description: e.description, amount: String(e.amount), type: e.type, category: e.category ?? 'Other' })
  }

  const saveEdit = async () => {
    if (!editId) return
    const amt = parseFloat(editForm.amount)
    if (!editForm.description.trim() || !Number.isFinite(amt) || amt <= 0) return
    setSaving(true)
    const res = await fetch('/api/sc/ledger', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: editId, date: editForm.date, description: editForm.description.trim(), amount: amt, type: editForm.type, category: editForm.category }),
    })
    setSaving(false)
    if (res.ok) {
      setEditId(null)
      load()
    }
  }

  const exportCsv = () => {
    const rows = [['Date', 'Description', 'Category', 'Type', 'Amount'],
      ...entries.map(e => [e.date, `"${e.description.replace(/"/g, '""')}"`, e.category ?? '', e.type, e.amount.toFixed(2)])]
    const blob = new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `shoks-capital-ledger-${month}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const monthLabel = new Date(month + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const chartData = (summary?.months ?? []).map(m => ({
    ...m,
    label: MONTH_SHORT[parseInt(m.month.slice(5), 10) - 1],
  }))

  const inputStyle = { background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text } as const

  return (
    <div className="min-h-screen p-4 md:p-6 space-y-5 sc-page">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <TrendingUp size={20} style={{ color: C.gold }} />
          <div>
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: C.text }}>Business Finance</h1>
            <p className="text-xs mt-0.5" style={{ color: C.textDim }}>Business P&L — revenue, expenses, and trends</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month" value={month} onChange={e => setMonth(e.target.value)}
            className="rounded-xl px-3 py-2 text-sm outline-none"
            style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.text, colorScheme: 'dark' }}
          />
          <button onClick={exportCsv} disabled={entries.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-40"
            style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.textDim }}>
            <Download size={12} /> Export CSV
          </button>
        </div>
      </div>

      {/* Stat row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatBox label={`Income — ${monthLabel}`} value={fmtUSD(monthSummary.income)} accent={C.green} />
        <StatBox label={`Expenses — ${monthLabel}`} value={fmtUSD(monthSummary.expense)} accent={C.red} />
        <StatBox label={`Net — ${monthLabel}`} value={fmtUSD(monthSummary.net)} accent={monthSummary.net >= 0 ? C.gold : C.red} />
        <StatBox
          label={`Net — ${year} YTD`}
          value={fmtUSD(summary?.ytd.net ?? 0)}
          accent={(summary?.ytd.net ?? 0) >= 0 ? C.gold : C.red}
          sub={summary ? `${fmtUSD(summary.ytd.income)} in · ${fmtUSD(summary.ytd.expense)} out` : undefined}
        />
      </div>

      {/* Monthly trend */}
      <SectionCard title={`Income vs Expenses — ${year}`}>
        <div style={{ height: 240 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={v => `$${fmt((v as number) / 1000, 0)}K`} tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} width={55} />
              <Tooltip
                formatter={(v: unknown, name: unknown) => [fmtUSD(v as number), name as string]}
                contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }}
              />
              <Legend wrapperStyle={{ fontSize: '10px', color: C.textDim }} />
              <Bar dataKey="income" name="Income" fill={K.green} radius={[3, 3, 0, 0]} />
              <Bar dataKey="expense" name="Expenses" fill={K.red} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

      {/* Categories + Add entry */}
      <div className="grid lg:grid-cols-3 gap-5">
        <SectionCard title={`Revenue by Category — ${year}`}>
          <CategoryBars rows={summary?.categories.income ?? []} color={K.green} />
        </SectionCard>
        <SectionCard title={`Expenses by Category — ${year}`}>
          <CategoryBars rows={summary?.categories.expense ?? []} color={K.red} />
        </SectionCard>

        <SectionCard title="Add Entry">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold tracking-[0.12em] uppercase block mb-1" style={{ color: C.goldDim }}>Date</label>
                <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                  className="w-full rounded-lg px-2.5 py-2 text-xs outline-none" style={{ ...inputStyle, colorScheme: 'dark' }} />
              </div>
              <div>
                <label className="text-[10px] font-bold tracking-[0.12em] uppercase block mb-1" style={{ color: C.goldDim }}>Amount</label>
                <input type="number" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                  placeholder="79.00" min={0} step={0.01}
                  className="w-full rounded-lg px-2.5 py-2 text-xs outline-none" style={inputStyle} />
              </div>
            </div>
            <div>
              <label className="text-[10px] font-bold tracking-[0.12em] uppercase block mb-1" style={{ color: C.goldDim }}>Description</label>
              <input type="text" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                onKeyDown={e => e.key === 'Enter' && add()}
                placeholder="e.g. Monthly advisory fee"
                className="w-full rounded-lg px-2.5 py-2 text-xs outline-none" style={inputStyle} />
            </div>
            <div className="flex gap-1.5">
              <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as 'income' | 'expense' }))}
                className="rounded-lg px-2 py-2 text-xs outline-none appearance-none"
                style={{ ...inputStyle, color: form.type === 'income' ? C.green : C.red, colorScheme: 'dark' }}>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </select>
              <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                className="flex-1 rounded-lg px-2 py-2 text-xs outline-none appearance-none"
                style={{ ...inputStyle, colorScheme: 'dark' }}>
                {LEDGER_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <button onClick={add} disabled={saving || !form.description.trim() || !form.amount}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all disabled:opacity-40"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
              {saving && !editId ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Add
            </button>
          </div>
        </SectionCard>
      </div>

      {/* Entries */}
      <SectionCard title={`Entries — ${monthLabel}`}>
        {loading ? (
          <div className="flex items-center justify-center py-8 gap-2" style={{ color: C.textDim }}>
            <Loader2 size={14} className="animate-spin" /> <span className="text-xs">Loading…</span>
          </div>
        ) : entries.length === 0 ? (
          <p className="text-xs text-center py-8" style={{ color: C.textDim }}>No entries this month yet.</p>
        ) : (
          <div className="divide-y" style={{ borderColor: C.borderDim }}>
            {entries.map(e => editId === e.id ? (
              <div key={e.id} className="grid grid-cols-2 md:grid-cols-6 gap-2 py-2.5 items-center">
                <input type="date" value={editForm.date} onChange={ev => setEditForm(f => ({ ...f, date: ev.target.value }))}
                  className="rounded-lg px-2 py-1.5 text-xs outline-none" style={{ ...inputStyle, colorScheme: 'dark' }} />
                <input type="text" value={editForm.description} onChange={ev => setEditForm(f => ({ ...f, description: ev.target.value }))}
                  className="col-span-2 rounded-lg px-2 py-1.5 text-xs outline-none md:col-span-2" style={inputStyle} />
                <input type="number" value={editForm.amount} min={0} step={0.01} onChange={ev => setEditForm(f => ({ ...f, amount: ev.target.value }))}
                  className="rounded-lg px-2 py-1.5 text-xs outline-none" style={inputStyle} />
                <div className="flex gap-1.5">
                  <select value={editForm.type} onChange={ev => setEditForm(f => ({ ...f, type: ev.target.value as 'income' | 'expense' }))}
                    className="rounded-lg px-1.5 py-1.5 text-xs outline-none appearance-none"
                    style={{ ...inputStyle, color: editForm.type === 'income' ? C.green : C.red, colorScheme: 'dark' }}>
                    <option value="income">In</option>
                    <option value="expense">Out</option>
                  </select>
                  <select value={editForm.category} onChange={ev => setEditForm(f => ({ ...f, category: ev.target.value }))}
                    className="flex-1 rounded-lg px-1.5 py-1.5 text-xs outline-none appearance-none"
                    style={{ ...inputStyle, colorScheme: 'dark' }}>
                    {LEDGER_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <button onClick={saveEdit} disabled={saving}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold disabled:opacity-40"
                    style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
                    {saving ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />} Save
                  </button>
                  <button onClick={() => setEditId(null)} className="p-1.5 rounded-lg" style={{ color: C.textDim }}>
                    <X size={12} />
                  </button>
                </div>
              </div>
            ) : (
              <div key={e.id} className="flex items-center gap-3 py-2.5 group">
                <span className="text-[10px] tabular-nums w-20 flex-shrink-0" style={{ color: C.textDim }}>{e.date.slice(5)}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs truncate" style={{ color: C.text }}>{e.description}</p>
                  {e.category && <p className="text-[10px]" style={{ color: C.textDim }}>{e.category}</p>}
                </div>
                <span className="text-xs font-bold tabular-nums" style={{ color: e.type === 'income' ? C.green : C.red }}>
                  {e.type === 'income' ? '+' : '−'}{fmtUSD(e.amount)}
                </span>
                <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => startEdit(e)} className="p-1" title="Edit entry">
                    <Pencil size={12} style={{ color: C.textDim }} />
                  </button>
                  <button onClick={() => remove(e.id)} className="p-1" title="Delete entry">
                    <Trash2 size={12} style={{ color: C.textDim }} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  )
}
