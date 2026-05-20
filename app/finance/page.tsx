'use client'

import { useEffect, useState, useCallback } from 'react'
import { motion } from 'framer-motion'
import { format } from 'date-fns'
import { Plus, TrendingUp, TrendingDown, AlertTriangle, Target, Trash2, Calculator, RefreshCw, Tag, Pencil, Wand2, Upload, Undo2 } from 'lucide-react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts'
import { subMonths, format as dateFmt } from 'date-fns'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import ProgressBar from '@/components/ui/ProgressBar'
import { Input } from '@/components/ui/Input'
import { formatCurrency, expenseCategoryLabels, pct, monthlyEquivalent, subscriptionSubcategoryLabels, frequencyLabels } from '@/lib/utils'
import { suggestCategory, autoTag } from '@/lib/utils/autoTag'
import type { Transaction, SavingsGoal, TransactionCategory, Subscription, SubscriptionFrequency, SubscriptionSubcategory } from '@/lib/types'
import { AnimaStatCard, AnimaStatGrid } from '@/components/anima/AnimaStatCard'
import { SkeletonCard } from '@/components/ui/Skeleton'

const CATEGORIES: TransactionCategory[] = ['food_groceries','food_delivery','food','transport','entertainment','fitness','clothing','subscriptions','health','savings','rent','utilities','education','miscellaneous']
const PIE_COLORS = ['#C8A048','#6A8AAA','#4A6A5A','#C86070','#5A90B0','#D4B060','#7A8898','#4A6A8A','#8A6828','#9B7EC8','#4AA880','#C8784A','#6A7A9A']

const SUBCATEGORY_COLORS: Record<string, string> = {
  streaming: '#C8A048', software: '#6A8AAA', food: '#4A6A5A',
  utilities: '#7A8898', health: '#C86070', fitness: '#5A90B0',
  gaming: '#9B7EC8', other: '#8A7A6A',
}

const SUB_SUBCATEGORIES: SubscriptionSubcategory[] = ['streaming','software','food','utilities','health','fitness','gaming','other']
const SUB_FREQUENCIES: SubscriptionFrequency[] = ['weekly','biweekly','monthly','yearly']

export default function FinancePage() {
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [goals, setGoals] = useState<SavingsGoal[]>([])
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [tab, setTab] = useState<'overview' | 'transactions' | 'savings' | 'recurring' | 'monthly' | 'calculator'>('overview')
  const [monthlyPeriod, setMonthlyPeriod] = useState<3 | 6 | 12>(6)
  const [txOpen, setTxOpen] = useState(false)
  const [goalOpen, setGoalOpen] = useState(false)
  const [subOpen, setSubOpen] = useState(false)
  const [editSubOpen, setEditSubOpen] = useState(false)
  const [editSubTarget, setEditSubTarget] = useState<Subscription | null>(null)
  const [editSubForm, setEditSubForm] = useState({ name: '', amount: '', frequency: 'monthly' as SubscriptionFrequency, subcategory: 'other' as SubscriptionSubcategory, entryType: 'expense' as 'income' | 'expense', startDate: '', notes: '' })
  const [txForm, setTxForm] = useState({
    amount: '', description: '', category: 'miscellaneous' as TransactionCategory,
    type: 'expense' as 'income' | 'expense', isImpulse: false,
    date: format(new Date(), 'yyyy-MM-dd'), tags: [] as string[],
    categoryAutoSet: false,
  })
  const [goalForm, setGoalForm] = useState({ name: '', targetAmount: '', currentAmount: '', deadline: '', icon: '🎯' })
  const [subForm, setSubForm] = useState({ name: '', amount: '', frequency: 'monthly' as SubscriptionFrequency, subcategory: 'other' as SubscriptionSubcategory, entryType: 'expense' as 'income' | 'expense', startDate: format(new Date(), 'yyyy-MM-dd'), notes: '' })
  const [calcHabit, setCalcHabit] = useState({ name: 'Food Delivery', amount: '', frequency: 'weekly' })
  const [tagInput, setTagInput] = useState('')
  const [editOpen, setEditOpen] = useState(false)
  const [editTx, setEditTx] = useState<Transaction | null>(null)
  const [editTagInput, setEditTagInput] = useState('')
  const [backfilling, setBackfilling] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number } | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const [displayMonth, setDisplayMonth] = useState<string>(format(new Date(), 'yyyy-MM'))
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    Promise.all([
      fetch('/api/finance/transactions').then(r => r.json()),
      fetch('/api/finance/savings').then(r => r.json()),
      fetch('/api/finance/subscriptions').then(r => r.json()),
    ]).then(([tx, sg, subs]) => {
      setTransactions(Array.isArray(tx) ? tx : [])
      setGoals(Array.isArray(sg) ? sg : [])
      setSubscriptions(Array.isArray(subs) ? subs : [])
      // Auto-select most recent month with data when current month is empty
      const confirmed = (Array.isArray(tx) ? tx : []).filter((t: { status: string }) => t.status !== 'pending')
      const months = [...new Set(confirmed.map((t: { date: string }) => t.date.slice(0, 7)))].sort() as string[]
      const cur = format(new Date(), 'yyyy-MM')
      if (months.length > 0 && !months.includes(cur)) setDisplayMonth(months[months.length - 1])
    }).finally(() => setLoading(false))
  }, [])

  // Auto-suggest category and tags as description is typed
  const handleDescriptionChange = useCallback((desc: string) => {
    const suggested = suggestCategory(desc, txForm.type)
    const suggestedTags = autoTag(desc, txForm.type)
    setTxForm(p => ({
      ...p,
      description: desc,
      tags: suggestedTags,
      // Only update category if user hasn't manually changed it
      category: (p.categoryAutoSet || p.category === 'miscellaneous')
        ? ((suggested as TransactionCategory) ?? p.category)
        : p.category,
      categoryAutoSet: !!suggested,
    }))
  }, [])

  const pendingTx = transactions.filter(t => t.status === 'pending')
  const confirmedTx = transactions.filter(t => t.status !== 'pending')
  // Sorted unique months that have confirmed data — used for prev/next navigation
  const availableMonths = [...new Set(confirmedTx.map(t => t.date.slice(0, 7)))].sort() as string[]
  const displayMonthIdx = availableMonths.indexOf(displayMonth)
  // Refunded transactions are shown visually but excluded from totals
  const monthTx = confirmedTx.filter(t => t.date.startsWith(displayMonth) && t.status !== 'refunded')
  const income = monthTx.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expenses = monthTx.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
  const balance = income - expenses
  const impulseTx = monthTx.filter(t => t.isImpulse && t.type === 'expense')
  const impulseTotal = impulseTx.reduce((s, t) => s + t.amount, 0)

  // Spending by category (existing)
  const byCategory = CATEGORIES.map(cat => ({
    name: expenseCategoryLabels[cat],
    value: monthTx.filter(t => t.category === cat && t.type === 'expense').reduce((s, t) => s + t.amount, 0),
  })).filter(d => d.value > 0).sort((a, b) => b.value - a.value)

  // Spending by tags (aggregated across all tags on expense transactions)
  const byTag = (() => {
    const tagMap: Record<string, number> = {}
    monthTx.filter(t => t.type === 'expense').forEach(t => {
      if (t.tags && t.tags.length > 0) {
        t.tags.forEach(tag => { tagMap[tag] = (tagMap[tag] || 0) + t.amount })
      } else {
        // Fallback: use category label as tag
        const label = expenseCategoryLabels[t.category] || t.category
        tagMap[label] = (tagMap[label] || 0) + t.amount
      }
    })
    return Object.entries(tagMap)
      .map(([name, value]) => ({ name, value }))
      .filter(d => d.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 10)
  })()

  const addTransaction = async () => {
    if (!txForm.amount || !txForm.description) return
    const res = await fetch('/api/finance/transactions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: parseFloat(txForm.amount),
        description: txForm.description,
        category: txForm.category,
        type: txForm.type,
        isImpulse: txForm.isImpulse,
        date: txForm.date,
        tags: txForm.tags,
      })
    })
    const tx = await res.json()
    setTransactions(p => [tx, ...p])
    setTxForm({ amount: '', description: '', category: 'miscellaneous', type: 'expense', isImpulse: false, date: format(new Date(), 'yyyy-MM-dd'), tags: [], categoryAutoSet: false })
    setTagInput('')
    setTxOpen(false)
  }

  const addGoal = async () => {
    if (!goalForm.name || !goalForm.targetAmount) return
    const res = await fetch('/api/finance/savings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...goalForm, targetAmount: parseFloat(goalForm.targetAmount), currentAmount: parseFloat(goalForm.currentAmount || '0') })
    })
    const goal = await res.json()
    setGoals(p => [...p, goal])
    setGoalForm({ name: '', targetAmount: '', currentAmount: '', deadline: '', icon: '🎯' })
    setGoalOpen(false)
  }

  const addSubscription = async () => {
    if (!subForm.name || !subForm.amount) return
    const res = await fetch('/api/finance/subscriptions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...subForm, amount: parseFloat(subForm.amount) }),
    })
    const sub = await res.json()
    setSubscriptions(p => [sub, ...p])
    setSubForm({ name: '', amount: '', frequency: 'monthly', subcategory: 'other', entryType: 'expense', startDate: format(new Date(), 'yyyy-MM-dd'), notes: '' })
    setSubOpen(false)
  }

  const openEditSub = (sub: Subscription) => {
    setEditSubTarget(sub)
    setEditSubForm({ name: sub.name, amount: String(sub.amount), frequency: sub.frequency, subcategory: sub.subcategory, entryType: sub.entryType, startDate: sub.startDate, notes: sub.notes ?? '' })
    setEditSubOpen(true)
  }

  const updateSubscription = async () => {
    if (!editSubTarget || !editSubForm.name || !editSubForm.amount) return
    const updated = { id: editSubTarget.id, ...editSubForm, amount: parseFloat(editSubForm.amount) }
    const res = await fetch('/api/finance/subscriptions', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated) })
    const sub = await res.json()
    setSubscriptions(p => p.map(s => s.id === sub.id ? sub : s))
    setEditSubOpen(false)
    setEditSubTarget(null)
  }

  const deleteSub = async (id: string) => {
    setSubscriptions(p => p.filter(s => s.id !== id))
    await fetch(`/api/finance/subscriptions?id=${id}`, { method: 'DELETE' })
  }

  const deleteTx = async (id: string) => {
    setTransactions(p => p.filter(t => t.id !== id))
    await fetch(`/api/finance/transactions?id=${id}`, { method: 'DELETE' })
  }

  const deleteGoal = async (id: string) => {
    setGoals(p => p.filter(g => g.id !== id))
    await fetch(`/api/finance/savings?id=${id}`, { method: 'DELETE' })
  }

  const openEdit = (tx: Transaction) => {
    setEditTx({ ...tx })
    setEditTagInput('')
    setEditOpen(true)
  }

  const saveEdit = async () => {
    if (!editTx) return
    const res = await fetch('/api/finance/transactions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: editTx.id,
        description: editTx.description,
        category: editTx.category,
        tags: editTx.tags,
        amount: editTx.amount,
        type: editTx.type,
        isImpulse: editTx.isImpulse,
        date: editTx.date,
      }),
    })
    const updated = await res.json()
    setTransactions(p => p.map(t => t.id === updated.id ? updated : t))
    setEditOpen(false)
    setEditTx(null)
  }

  const backfillTags = async () => {
    setBackfilling(true)
    await fetch('/api/finance/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ __backfill: true }),
    })
    const tx = await fetch('/api/finance/transactions').then(r => r.json())
    setTransactions(Array.isArray(tx) ? tx : [])
    setBackfilling(false)
  }

  const resetFinance = async () => {
    if (!confirm('Delete all transactions? You can re-upload your statements after.')) return
    setResetting(true)
    setImportResult(null)
    setImportError(null)
    try {
      await fetch('/api/finance/transactions?all=true', { method: 'DELETE' })
      setTransactions([])
    } catch {
      setImportError('Reset failed')
    } finally {
      setResetting(false)
    }
  }

  const handleImportStatement = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (files.length === 0) return
    e.target.value = ''
    setImporting(true)
    setImportResult(null)
    setImportError(null)
    let totalImported = 0
    let totalSkipped = 0
    const parseErrors: string[] = []
    try {
      for (const file of files) {
        const form = new FormData()
        form.append('file', file)
        const res = await fetch('/api/finance/import-statement', { method: 'POST', body: form })
        const data = await res.json()
        if (!res.ok) { setImportError(data.error ?? 'Import failed'); break }
        totalImported += data.imported ?? 0
        totalSkipped += data.skipped ?? 0
        if (Array.isArray(data.errors) && data.errors.length > 0) parseErrors.push(...data.errors)
      }
      setImportResult({ imported: totalImported, skipped: totalSkipped })
      if (parseErrors.length > 0 && totalImported === 0) setImportError(parseErrors[0])
      if (totalImported > 0) {
        const tx = await fetch('/api/finance/transactions').then(r => r.json())
        setTransactions(Array.isArray(tx) ? tx : [])
        // Auto-select most recent month with imported data
        const confirmed = (Array.isArray(tx) ? tx : []).filter((t: { status: string }) => t.status !== 'pending')
        const months = [...new Set(confirmed.map((t: { date: string }) => t.date.slice(0, 7)))].sort() as string[]
        const cur = format(new Date(), 'yyyy-MM')
        if (months.length > 0 && !months.includes(cur)) setDisplayMonth(months[months.length - 1])
      }
    } catch {
      setImportError('Import failed — check file format')
    } finally {
      setImporting(false)
    }
  }

  const confirmTransaction = async (id: string) => {
    await fetch('/api/finance/transactions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: 'confirmed' }),
    })
    setTransactions(p => p.map(t => t.id === id ? { ...t, status: 'confirmed' } : t))
  }

  const confirmAllPending = async () => {
    await Promise.all(pendingTx.map(t => confirmTransaction(t.id)))
  }

  const toggleRefunded = async (id: string, currently: string) => {
    const next = currently === 'refunded' ? 'confirmed' : 'refunded'
    await fetch('/api/finance/transactions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: next }),
    })
    setTransactions(p => p.map(t => t.id === id ? { ...t, status: next } : t))
  }

  const deleteTransaction = async (id: string) => {
    await fetch(`/api/finance/transactions?id=${id}`, { method: 'DELETE' })
    setTransactions(p => p.filter(t => t.id !== id))
  }

  const updateGoalAmount = async (id: string, currentAmount: number) => {
    const goal = await fetch('/api/finance/savings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, currentAmount }) }).then(r => r.json())
    setGoals(p => p.map(g => g.id === id ? goal : g))
  }

  const calcFutureCost = () => {
    const amt = parseFloat(calcHabit.amount) || 0
    const weekly = calcHabit.frequency === 'daily' ? amt * 7 : calcHabit.frequency === 'monthly' ? amt / 4.3 : amt
    return { monthly: weekly * 4.3, yearly: weekly * 52, fiveYear: weekly * 52 * 5 }
  }

  const cost = calcFutureCost()

  const addTagToForm = (tag: string) => {
    const t = tag.trim().toLowerCase().replace(/\s+/g, '_')
    if (!t || txForm.tags.includes(t)) return
    setTxForm(p => ({ ...p, tags: [...p.tags, t] }))
    setTagInput('')
  }

  const removeTagFromForm = (tag: string) => {
    setTxForm(p => ({ ...p, tags: p.tags.filter(t => t !== tag) }))
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <SkeletonCard />
        <div className="grid grid-cols-3 gap-4">
          <SkeletonCard /><SkeletonCard /><SkeletonCard />
        </div>
        <SkeletonCard className="min-h-[320px]" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-title text-3xl">Finance</h1>
          <p className="text-espresso-muted text-sm mt-1">Financial discipline · Recovery in progress</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="flex gap-2">
          <label
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer"
            style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.18)', color: (importing || resetting) ? 'rgba(200,160,72,0.40)' : 'rgba(200,160,72,0.70)' }}
            title="Import one or more bank statement PDFs or CSVs"
          >
            <Upload size={13} />
            {importing ? 'Importing…' : importResult ? (importResult.imported > 0 ? `+${importResult.imported} imported` : importResult.skipped > 0 ? 'Already in history' : 'No data found') : 'Import Statement'}
            <input type="file" accept=".csv,.pdf" multiple className="hidden" onChange={handleImportStatement} disabled={importing || resetting} />
          </label>
          <button
            onClick={resetFinance}
            disabled={resetting || importing}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all"
            style={{ background: 'rgba(200,160,72,0.04)', border: '1px solid rgba(200,160,72,0.12)', color: 'rgba(200,160,72,0.45)' }}
            title="Wipe all transactions to zero"
          >
            <Undo2 size={12} />
            {resetting ? 'Resetting…' : 'Reset Finance'}
          </button>
          <button
            onClick={backfillTags}
            disabled={backfilling}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all"
            style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.18)', color: 'rgba(200,160,72,0.70)' }}
            title="Auto-tag all existing transactions"
          >
            <Wand2 size={13} />
            {backfilling ? 'Tagging…' : 'Auto-tag all'}
          </button>
          <Button variant="secondary" onClick={() => { setSubForm(p => ({ ...p, entryType: 'expense' })); setSubOpen(true) }}><RefreshCw size={15} /> Recurring</Button>
          <Button variant="secondary" onClick={() => setGoalOpen(true)}><Target size={15} /> Savings Goal</Button>
          <Button onClick={() => setTxOpen(true)}><Plus size={15} /> Add Entry</Button>
          </div>
          {importError && (
            <p className="text-[9px] font-mono" style={{ color: 'rgba(200,96,112,0.7)' }}>
              {importError}
            </p>
          )}
          {!importError && importResult && importResult.skipped > 0 && (
            <p className="text-[9px] font-mono" style={{ color: 'rgba(130,160,200,0.35)' }}>
              {importResult.skipped} duplicate{importResult.skipped !== 1 ? 's' : ''} skipped
            </p>
          )}
        </div>
      </div>

      {/* Alert for impulse spending */}
      {impulseTotal > 0 && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-3 p-4 bg-rose/10 border border-rose/25 rounded-xl">
          <AlertTriangle size={18} className="text-rose flex-shrink-0" />
          <div>
            <p className="text-sm font-semibold text-espresso-light">Impulse Spending Alert</p>
            <p className="text-xs text-espresso-muted mt-0.5">You've spent {formatCurrency(impulseTotal)} on impulse purchases this month across {impulseTx.length} transactions. This money could be savings.</p>
          </div>
        </motion.div>
      )}

      {/* Month nav + Summary */}
      <div className="flex items-center gap-3 mb-1">
        <button
          onClick={() => setDisplayMonth(availableMonths[displayMonthIdx - 1])}
          disabled={displayMonthIdx <= 0}
          className="px-2 py-1 rounded-lg text-xs font-semibold transition-all disabled:opacity-20"
          style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.15)', color: 'rgba(200,160,72,0.7)' }}
        >‹</button>
        <span className="text-xs font-mono tracking-widest" style={{ color: 'rgba(200,160,72,0.6)' }}>{displayMonth}</span>
        <button
          onClick={() => setDisplayMonth(availableMonths[displayMonthIdx + 1])}
          disabled={displayMonthIdx >= availableMonths.length - 1}
          className="px-2 py-1 rounded-lg text-xs font-semibold transition-all disabled:opacity-20"
          style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.15)', color: 'rgba(200,160,72,0.7)' }}
        >›</button>
        {availableMonths.length > 0 && displayMonth !== availableMonths[availableMonths.length - 1] && (
          <button onClick={() => setDisplayMonth(availableMonths[availableMonths.length - 1])} className="text-[10px] font-mono ml-1" style={{ color: 'rgba(200,160,72,0.35)' }}>latest</button>
        )}
      </div>
      <AnimaStatGrid cols={3}>
        <AnimaStatCard label="Income" value={formatCurrency(income)} icon={TrendingUp} sublabel={displayMonth} variant="amber" />
        <AnimaStatCard label="Spent" value={formatCurrency(expenses)} icon={TrendingDown} sublabel={displayMonth} />
        <AnimaStatCard
          label="Balance"
          value={formatCurrency(Math.abs(balance))}
          icon={Target}
          sublabel={balance >= 0 ? 'positive month' : 'deficit'}
          variant={balance >= 0 ? 'default' : 'amber'}
        />
      </AnimaStatGrid>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-sand/60 rounded-xl w-fit">
        {(['overview', 'transactions', 'savings', 'recurring', 'monthly', 'calculator'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium capitalize transition-all ${tab === t ? 'tab-active-amber' : 'text-espresso-muted hover:text-espresso'}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Spending by Category */}
            <Card>
              <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-4">Spending by Category</p>
              {byCategory.length > 0 ? (
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie data={byCategory} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} innerRadius={45}>
                      {byCategory.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v: unknown) => formatCurrency(Number(v ?? 0))} contentStyle={{ background: 'rgba(8,12,28,0.96)', border: '1px solid rgba(200,160,72,0.18)', borderRadius: 10, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-40 flex items-center justify-center text-espresso-muted text-sm">No expense data this month.</div>
              )}
              <div className="space-y-1.5 mt-2">
                {byCategory.slice(0, 8).map((cat, i) => (
                  <div key={cat.name} className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    <span className="text-xs text-espresso-muted flex-1">{cat.name}</span>
                    <span className="text-xs font-semibold text-espresso-light">{formatCurrency(cat.value)}</span>
                  </div>
                ))}
              </div>
            </Card>

            {/* Spending by Tags */}
            <Card>
              <div className="flex items-center gap-2 mb-4">
                <Tag size={12} className="text-terracotta" />
                <p className="text-xs uppercase tracking-widest text-terracotta font-semibold">Spending by Tag</p>
              </div>
              {byTag.length > 0 ? (
                <>
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie data={byTag} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} innerRadius={45}>
                        {byTag.map((_, i) => <Cell key={i} fill={PIE_COLORS[(i + 4) % PIE_COLORS.length]} />)}
                      </Pie>
                      <Tooltip formatter={(v: unknown) => formatCurrency(Number(v ?? 0))} contentStyle={{ background: 'rgba(8,12,28,0.96)', border: '1px solid rgba(200,160,72,0.18)', borderRadius: 10, fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="space-y-1.5 mt-2">
                    {byTag.slice(0, 5).map((tag, i) => (
                      <div key={tag.name} className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: PIE_COLORS[(i + 4) % PIE_COLORS.length] }} />
                        <span className="text-xs text-espresso-muted flex-1 capitalize">{tag.name.replace(/_/g, ' ')}</span>
                        <span className="text-xs font-semibold text-espresso-light">{formatCurrency(tag.value)}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="h-40 flex items-center justify-center text-espresso-muted text-sm">No tagged transactions yet — tags auto-assign as you add entries.</div>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="border border-rose/20 bg-rose/5">
              <p className="text-xs uppercase tracking-widest text-rose font-semibold mb-3">Money Leaks</p>
              {['food_delivery', 'entertainment', 'subscriptions'].map(cat => {
                const total = monthTx.filter(t => t.category === cat && t.type === 'expense').reduce((s, t) => s + t.amount, 0)
                return total > 0 ? (
                  <div key={cat} className="flex justify-between items-center py-2 border-b border-rose/10 last:border-0">
                    <span className="text-sm text-espresso-light">{expenseCategoryLabels[cat]}</span>
                    <span className="text-sm font-semibold text-rose">{formatCurrency(total)}</span>
                  </div>
                ) : null
              })}
              {monthTx.filter(t => ['food_delivery','entertainment','subscriptions'].includes(t.category)).length === 0 && (
                <p className="text-xs text-espresso-muted">No leaks detected this month. Keep it up.</p>
              )}
            </Card>
            <Card>
              <p className="text-xs uppercase tracking-widest text-terracotta font-semibold mb-3">Impulse Control</p>
              <div className="flex justify-between items-center">
                <div>
                  <p className="font-display text-2xl text-espresso font-bold">{formatCurrency(impulseTotal)}</p>
                  <p className="text-xs text-espresso-muted">Impulse spent this month</p>
                </div>
                <Badge variant={impulseTotal === 0 ? 'olive' : impulseTotal < 50 ? 'terracotta' : 'rose'}>
                  {impulseTotal === 0 ? 'Clean' : impulseTotal < 50 ? 'Watch' : 'Alert'}
                </Badge>
              </div>
            </Card>
          </div>
        </motion.div>
      )}

      {tab === 'transactions' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">

          {/* Pending review queue */}
          {pendingTx.length > 0 && (
            <div className="rounded-2xl overflow-hidden" style={{ border: '1px solid rgba(200,160,72,0.30)', background: 'rgba(200,160,72,0.04)' }}>
              <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid rgba(200,160,72,0.15)' }}>
                <div className="flex items-center gap-2">
                  <Upload size={13} style={{ color: 'rgba(200,160,72,0.8)' }} />
                  <span className="text-xs font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.8)' }}>
                    Imported — {pendingTx.length} pending review
                  </span>
                </div>
                <button
                  onClick={confirmAllPending}
                  className="text-[10px] font-bold px-2.5 py-1 rounded-lg transition-all"
                  style={{ background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.25)', color: 'rgba(200,160,72,0.9)' }}
                >
                  Confirm all
                </button>
              </div>
              <div className="divide-y" style={{ borderColor: 'rgba(200,160,72,0.08)' }}>
                {pendingTx.map(tx => (
                  <div key={tx.id} className="flex items-center gap-3 px-4 py-3">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${tx.type === 'income' ? 'bg-olive/20' : 'bg-terracotta/10'}`}>
                      {tx.type === 'income' ? <TrendingUp size={12} className="text-olive" /> : <TrendingDown size={12} className="text-terracotta" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-espresso-light truncate">{tx.description}</p>
                      <p className="text-xs text-espresso-muted">{tx.date} · {expenseCategoryLabels[tx.category] || tx.category}</p>
                      {tx.tags && tx.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {tx.tags.map(tag => (
                            <span key={tag} className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full capitalize"
                              style={{ background: 'rgba(200,160,72,0.10)', color: 'rgba(200,160,72,0.70)', border: '1px solid rgba(200,160,72,0.18)' }}>
                              {tag.replace(/_/g, ' ')}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className={`font-semibold text-sm flex-shrink-0 ${tx.type === 'income' ? 'text-olive-dark' : 'text-espresso-light'}`}>
                      {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount)}
                    </span>
                    <button onClick={() => confirmTransaction(tx.id)} title="Confirm"
                      className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-all hover:bg-olive/20"
                      style={{ border: '1px solid rgba(120,160,90,0.3)', color: 'rgba(120,160,90,0.8)' }}>
                      <span className="text-xs font-bold">✓</span>
                    </button>
                    <button onClick={() => deleteTransaction(tx.id)} title="Delete"
                      className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-all hover:bg-rose/20"
                      style={{ border: '1px solid rgba(200,80,80,0.3)', color: 'rgba(200,80,80,0.8)' }}>
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Confirmed transaction log */}
          <div className="space-y-2">
          {confirmedTx.slice(0, 60).map(tx => {
            const isRefunded = tx.status === 'refunded'
            return (
            <div key={tx.id} className={`flex items-start gap-3 p-3.5 card-warm group transition-opacity ${isRefunded ? 'opacity-50' : ''}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${isRefunded ? 'bg-espresso/10' : tx.type === 'income' ? 'bg-olive/20' : tx.isImpulse ? 'bg-rose/20' : 'bg-terracotta/10'}`}>
                {isRefunded
                  ? <Undo2 size={13} className="text-espresso-muted" />
                  : tx.type === 'income' ? <TrendingUp size={14} className="text-olive" /> : <TrendingDown size={14} className={tx.isImpulse ? 'text-rose' : 'text-terracotta'} />
                }
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium truncate ${isRefunded ? 'line-through text-espresso-muted' : 'text-espresso-light'}`}>{tx.description}</p>
                <p className="text-xs text-espresso-muted">{tx.date} · {expenseCategoryLabels[tx.category] || tx.category}</p>
                {tx.tags && tx.tags.length > 0 && !isRefunded && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {tx.tags.map(tag => (
                      <span key={tag} className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full capitalize"
                        style={{ background: 'rgba(200,160,72,0.10)', color: 'rgba(200,160,72,0.70)', border: '1px solid rgba(200,160,72,0.18)' }}>
                        {tag.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {isRefunded
                  ? <span className="text-[9px] font-bold tracking-widest uppercase px-1.5 py-0.5 rounded"
                      style={{ background: 'rgba(90,140,200,0.08)', color: 'rgba(90,140,200,0.55)', border: '1px solid rgba(90,140,200,0.18)' }}>
                      Refunded
                    </span>
                  : tx.isImpulse && <Badge variant="rose" className="text-[10px]">Impulse</Badge>
                }
                <span className={`font-semibold text-sm ${isRefunded ? 'line-through text-espresso-muted' : tx.type === 'income' ? 'text-olive-dark' : tx.isImpulse ? 'text-rose' : 'text-espresso-light'}`}>
                  {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount)}
                </span>
                <button
                  onClick={() => toggleRefunded(tx.id, tx.status || 'confirmed')}
                  title={isRefunded ? 'Undo refund' : 'Mark as refunded'}
                  className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-sky-400 p-1 transition-all"
                >
                  <Undo2 size={12} />
                </button>
                {!isRefunded && <button onClick={() => openEdit(tx)} className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-gold p-1 transition-all">
                  <Pencil size={12} />
                </button>}
                <button onClick={() => deleteTx(tx.id)} className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-rose p-1 transition-all">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            )
          })}
          </div>
          {confirmedTx.length === 0 && pendingTx.length === 0 && (
            <div className="text-center py-12 text-espresso-muted">
              <TrendingUp size={36} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No transactions yet.</p>
            </div>
          )}
        </motion.div>
      )}

      {tab === 'savings' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          {goals.map(goal => {
            const progress = pct(goal.currentAmount, goal.targetAmount)
            return (
              <Card key={goal.id} className="group">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{goal.icon}</span>
                    <div>
                      <p className="font-medium text-espresso-light">{goal.name}</p>
                      <p className="text-xs text-espresso-muted">Deadline: {goal.deadline}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={progress >= 100 ? 'olive' : progress >= 50 ? 'gold' : 'sand'}>{progress}%</Badge>
                    <button onClick={() => deleteGoal(goal.id)} className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-rose p-1"><Trash2 size={13} /></button>
                  </div>
                </div>
                <ProgressBar value={goal.currentAmount} max={goal.targetAmount} color="var(--color-gold)" height={8} />
                <div className="flex justify-between items-center mt-2">
                  <span className="text-xs text-espresso-muted">{formatCurrency(goal.currentAmount)} saved</span>
                  <span className="text-xs font-semibold text-espresso-light">Goal: {formatCurrency(goal.targetAmount)}</span>
                </div>
                <div className="flex gap-2 mt-3">
                  {[10, 25, 50].map(amt => (
                    <button key={amt} onClick={() => updateGoalAmount(goal.id, Math.min(goal.targetAmount, goal.currentAmount + amt))}
                      className="flex-1 text-xs py-1.5 bg-sand hover:bg-sand-dark rounded-lg text-espresso-muted transition-colors">
                      +${amt}
                    </button>
                  ))}
                </div>
              </Card>
            )
          })}
          {goals.length === 0 && (
            <div className="text-center py-12 text-espresso-muted">
              <Target size={36} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No savings goals yet.</p>
              <Button className="mt-4" onClick={() => setGoalOpen(true)}><Plus size={15} /> Create Your First Goal</Button>
            </div>
          )}
        </motion.div>
      )}

      {tab === 'calculator' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <Card>
            <div className="flex items-center gap-2 mb-4">
              <Calculator size={16} className="text-terracotta" />
              <p className="text-xs uppercase tracking-widest text-terracotta font-semibold">Future Cost Calculator</p>
            </div>
            <p className="text-sm text-espresso-muted mb-4">See what your habits really cost over time.</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
              <Input label="Habit Name" placeholder="e.g. Food Delivery" value={calcHabit.name} onChange={e => setCalcHabit(p => ({ ...p, name: e.target.value }))} />
              <Input label="Cost (CA$)" type="number" placeholder="25.00" value={calcHabit.amount} onChange={e => setCalcHabit(p => ({ ...p, amount: e.target.value }))} />
              <div>
                <label className="block text-xs font-medium text-espresso-muted mb-1.5">Frequency</label>
                <select value={calcHabit.frequency} onChange={e => setCalcHabit(p => ({ ...p, frequency: e.target.value }))} className="w-full px-3 py-2.5 text-sm">
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>
            {calcHabit.amount && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-3 gap-3">
                {[
                  { period: '1 Month', val: cost.monthly },
                  { period: '1 Year', val: cost.yearly },
                  { period: '5 Years', val: cost.fiveYear },
                ].map(({ period, val }) => (
                  <div key={period} className="text-center p-4 bg-rose/10 border border-rose/20 rounded-xl">
                    <p className="text-xs text-rose font-medium mb-1">{period}</p>
                    <p className="font-display text-2xl text-espresso font-bold">{formatCurrency(val)}</p>
                  </div>
                ))}
              </motion.div>
            )}
            {calcHabit.amount && parseFloat(calcHabit.amount) > 0 && (
              <p className="text-sm text-espresso-muted mt-4 italic">
                "{calcHabit.name}" costs you {formatCurrency(cost.yearly)} per year. Over 5 years: {formatCurrency(cost.fiveYear)}. Is it worth it?
              </p>
            )}
          </Card>
        </motion.div>
      )}

      {tab === 'recurring' && (() => {
        const expSubs = subscriptions.filter(s => s.entryType !== 'income')
        const incomes = subscriptions.filter(s => s.entryType === 'income')
        const monthlyExpenses = expSubs.reduce((s, sub) => s + monthlyEquivalent(sub.amount, sub.frequency), 0)
        const monthlyIncome = incomes.reduce((s, sub) => s + monthlyEquivalent(sub.amount, sub.frequency), 0)
        const net = monthlyIncome - monthlyExpenses

        const renderGroup = (items: Subscription[], colorFn: (s: Subscription) => string) => {
          const bySubcat = SUB_SUBCATEGORIES
            .map(cat => ({ cat, rows: items.filter(s => s.subcategory === cat) }))
            .filter(g => g.rows.length > 0)
          return bySubcat.map(({ cat, rows }) => {
            const catMonthly = rows.reduce((s, sub) => s + monthlyEquivalent(sub.amount, sub.frequency), 0)
            const color = SUBCATEGORY_COLORS[cat]
            return (
              <div key={cat}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                    <span className="text-xs font-semibold uppercase tracking-widest" style={{ color }}>{subscriptionSubcategoryLabels[cat]}</span>
                  </div>
                  <span className="text-xs text-espresso-muted">{formatCurrency(catMonthly)}/mo</span>
                </div>
                <div className="space-y-2">
                  {rows.map(sub => {
                    const mo = monthlyEquivalent(sub.amount, sub.frequency)
                    const isIncome = sub.entryType === 'income'
                    const color2 = colorFn(sub)
                    return (
                      <div key={sub.id} className="flex items-center gap-3 p-3.5 card-warm group">
                        <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `${color2}18`, border: `1px solid ${color2}30` }}>
                          {isIncome ? <TrendingUp size={13} style={{ color: color2 }} /> : <RefreshCw size={13} style={{ color: color2 }} />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-espresso-light">{sub.name}</p>
                          <p className="text-xs text-espresso-muted">
                            {formatCurrency(sub.amount)} {frequencyLabels[sub.frequency].toLowerCase()}
                            {sub.frequency !== 'monthly' && ` · ${formatCurrency(mo)}/mo`}
                            {sub.startDate && ` · since ${sub.startDate}`}
                            {sub.notes && ` · ${sub.notes}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 flex-shrink-0">
                          <div className="text-right">
                            <p className="text-sm font-semibold" style={{ color: color2 }}>{isIncome ? '+' : '-'}{formatCurrency(mo)}/mo</p>
                            <p className="text-xs text-espresso-muted">{formatCurrency(mo * 12)}/yr</p>
                          </div>
                          <button onClick={() => openEditSub(sub)} className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-espresso p-1 transition-all">
                            <Pencil size={13} />
                          </button>
                          <button onClick={() => deleteSub(sub.id)} className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-rose p-1 transition-all">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })
        }

        return (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
            <div className="grid grid-cols-3 gap-3">
              <div className="card-warm p-4">
                <p className="text-xs uppercase tracking-widest font-semibold mb-1" style={{ color: '#4A6A5A' }}>Recurring In</p>
                <p className="font-brand text-2xl" style={{ color: '#4A6A5A' }}>{formatCurrency(monthlyIncome)}</p>
                <p className="text-xs text-espresso-muted mt-1">{incomes.length} source{incomes.length !== 1 ? 's' : ''}/mo</p>
              </div>
              <div className="card-warm p-4">
                <p className="text-xs uppercase tracking-widest text-espresso-muted font-semibold mb-1">Recurring Out</p>
                <p className="font-brand text-2xl" style={{ color: '#C8A048' }}>{formatCurrency(monthlyExpenses)}</p>
                <p className="text-xs text-espresso-muted mt-1">{expSubs.length} subscription{expSubs.length !== 1 ? 's' : ''}</p>
              </div>
              <div className="card-warm p-4">
                <p className="text-xs uppercase tracking-widest font-semibold mb-1" style={{ color: net >= 0 ? '#4A6A5A' : '#C86070' }}>Net Recurring</p>
                <p className="font-brand text-2xl" style={{ color: net >= 0 ? '#4A6A5A' : '#C86070' }}>{net >= 0 ? '+' : ''}{formatCurrency(net)}</p>
                <p className="text-xs text-espresso-muted mt-1">per month</p>
              </div>
            </div>

            <div>
              <p className="text-xs uppercase tracking-widest font-semibold mb-3" style={{ color: '#4A6A5A' }}>Recurring Income</p>
              {incomes.length === 0 ? (
                <div className="card-warm p-4 text-center text-espresso-muted text-sm">
                  No recurring income entries yet.
                  <button onClick={() => { setSubForm(p => ({ ...p, entryType: 'income' })); setSubOpen(true) }} className="ml-2 underline text-espresso-light">Add one</button>
                </div>
              ) : (
                <div className="space-y-4">{renderGroup(incomes, () => '#4A6A5A')}</div>
              )}
            </div>

            <div>
              <p className="text-xs uppercase tracking-widest text-espresso-muted font-semibold mb-3">Subscriptions</p>
              {expSubs.length === 0 ? (
                <div className="card-warm p-4 text-center text-espresso-muted text-sm">
                  No subscriptions yet.
                  <button onClick={() => { setSubForm(p => ({ ...p, entryType: 'expense' })); setSubOpen(true) }} className="ml-2 underline text-espresso-light">Add one</button>
                </div>
              ) : (
                <div className="space-y-4">{renderGroup(expSubs, (s) => SUBCATEGORY_COLORS[s.subcategory])}</div>
              )}
            </div>
          </motion.div>
        )
      })()}

      {tab === 'monthly' && (() => {
        const months = Array.from({ length: monthlyPeriod }, (_, i) => {
          const d = subMonths(new Date(), (monthlyPeriod - 1) - i)
          const key = dateFmt(d, 'yyyy-MM')
          const label = dateFmt(d, 'MMM yy')
          const inc = confirmedTx.filter(t => t.type === 'income' && t.date.startsWith(key)).reduce((s, t) => s + t.amount, 0)
          const exp = confirmedTx.filter(t => t.type === 'expense' && t.date.startsWith(key)).reduce((s, t) => s + t.amount, 0)
          return { label, income: inc, expenses: exp, net: inc - exp }
        })

        return (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <Card>
              <div className="flex items-center justify-between mb-4">
                <p className="text-xs uppercase tracking-widest font-semibold" style={{ color: 'rgba(130,160,200,0.6)' }}>
                  {monthlyPeriod}-Month Overview
                </p>
                <div className="flex items-center gap-1 p-0.5 rounded-lg" style={{ background: 'rgba(80,120,200,0.08)' }}>
                  {([3, 6, 12] as const).map(p => (
                    <button
                      key={p}
                      onClick={() => setMonthlyPeriod(p)}
                      className="px-2.5 py-1 rounded-md text-[10px] font-bold transition-all"
                      style={{
                        background: monthlyPeriod === p ? 'rgba(200,160,72,0.18)' : 'transparent',
                        color: monthlyPeriod === p ? '#C8A048' : 'rgba(130,160,200,0.5)',
                      }}
                    >
                      {p}M
                    </button>
                  ))}
                </div>
              </div>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={months} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(80,120,200,0.08)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgba(130,160,200,0.6)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'rgba(130,160,200,0.6)' }} axisLine={false} tickLine={false} tickFormatter={v => `$${v}`} />
                  <Tooltip formatter={(v: unknown) => formatCurrency(Number(v ?? 0))} contentStyle={{ background: 'rgba(8,12,28,0.96)', border: '1px solid rgba(200,160,72,0.18)', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="income" name="Income" fill="#4A6A5A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Spent" fill="#C8A048" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <div className="space-y-2">
              {[...months].reverse().map(m => (
                <div key={m.label} className="flex items-center gap-4 p-4 card-warm">
                  <span className="text-sm font-bold w-16 flex-shrink-0" style={{ color: 'rgba(130,160,200,0.7)' }}>{m.label}</span>
                  <div className="flex-1 grid grid-cols-3 gap-2 text-right">
                    <div>
                      <p className="text-xs text-espresso-muted">Income</p>
                      <p className="text-sm font-semibold" style={{ color: '#4A6A5A' }}>{formatCurrency(m.income)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-espresso-muted">Spent</p>
                      <p className="text-sm font-semibold" style={{ color: '#C8A048' }}>{formatCurrency(m.expenses)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-espresso-muted">Net</p>
                      <p className="text-sm font-semibold" style={{ color: m.net >= 0 ? '#4A6A5A' : '#C86070' }}>{m.net >= 0 ? '+' : ''}{formatCurrency(m.net)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )
      })()}

      {/* Add Subscription Modal */}
      <Modal open={subOpen} onClose={() => setSubOpen(false)} title={subForm.entryType === 'income' ? 'Add Recurring Income' : 'Add Subscription'}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['expense', 'income'] as const).map(type => (
              <button key={type} onClick={() => setSubForm(p => ({ ...p, entryType: type, subcategory: type === 'income' ? 'other' : p.subcategory }))}
                className={`py-2.5 rounded-xl text-sm font-medium capitalize transition-all border ${subForm.entryType === type ? type === 'income' ? 'bg-olive text-white border-olive' : 'bg-terracotta text-white border-terracotta' : 'border-sand text-espresso-muted hover:border-sand-dark'}`}>
                {type === 'income' ? 'Recurring Income' : 'Subscription'}
              </button>
            ))}
          </div>
          <Input label={subForm.entryType === 'income' ? 'Income Source' : 'Service Name'} placeholder={subForm.entryType === 'income' ? 'e.g. Salary, Freelance' : 'e.g. Netflix, Spotify'} value={subForm.name} onChange={e => setSubForm(p => ({ ...p, name: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Amount (CA$)" type="number" step="0.01" placeholder="0.00" value={subForm.amount} onChange={e => setSubForm(p => ({ ...p, amount: e.target.value }))} />
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Billing Frequency</label>
              <select value={subForm.frequency} onChange={e => setSubForm(p => ({ ...p, frequency: e.target.value as SubscriptionFrequency }))} className="w-full px-3 py-2.5 text-sm">
                {SUB_FREQUENCIES.map(f => <option key={f} value={f}>{frequencyLabels[f]}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Category</label>
              <select value={subForm.subcategory} onChange={e => setSubForm(p => ({ ...p, subcategory: e.target.value as SubscriptionSubcategory }))} className="w-full px-3 py-2.5 text-sm">
                {SUB_SUBCATEGORIES.map(s => <option key={s} value={s}>{subscriptionSubcategoryLabels[s]}</option>)}
              </select>
            </div>
            <Input label="Billing Start Date" type="date" value={subForm.startDate} onChange={e => setSubForm(p => ({ ...p, startDate: e.target.value }))} />
          </div>
          <Input label="Notes (optional)" placeholder="e.g. Family plan" value={subForm.notes} onChange={e => setSubForm(p => ({ ...p, notes: e.target.value }))} />
          {subForm.amount && (
            <div className="p-3 bg-sand/60 rounded-xl text-xs text-espresso-muted space-y-0.5">
              <p>Monthly equivalent: <span className="font-semibold text-espresso-light">{formatCurrency(monthlyEquivalent(parseFloat(subForm.amount) || 0, subForm.frequency))}/mo</span></p>
              <p>Yearly cost: <span className="font-semibold text-espresso-light">{formatCurrency(monthlyEquivalent(parseFloat(subForm.amount) || 0, subForm.frequency) * 12)}/yr</span></p>
            </div>
          )}
          <div className="flex gap-3">
            <Button onClick={addSubscription} className="flex-1">Save</Button>
            <Button variant="ghost" onClick={() => setSubOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Edit Subscription Modal */}
      <Modal open={editSubOpen} onClose={() => setEditSubOpen(false)} title={editSubForm.entryType === 'income' ? 'Edit Recurring Income' : 'Edit Subscription'}>
        <div className="space-y-4">
          <Input label={editSubForm.entryType === 'income' ? 'Income Source' : 'Service Name'} placeholder={editSubForm.entryType === 'income' ? 'e.g. Salary, Freelance' : 'e.g. Netflix, Spotify'} value={editSubForm.name} onChange={e => setEditSubForm(p => ({ ...p, name: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Amount (CA$)" type="number" step="0.01" placeholder="0.00" value={editSubForm.amount} onChange={e => setEditSubForm(p => ({ ...p, amount: e.target.value }))} />
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Billing Frequency</label>
              <select value={editSubForm.frequency} onChange={e => setEditSubForm(p => ({ ...p, frequency: e.target.value as SubscriptionFrequency }))} className="w-full px-3 py-2.5 text-sm">
                {SUB_FREQUENCIES.map(f => <option key={f} value={f}>{frequencyLabels[f]}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Category</label>
              <select value={editSubForm.subcategory} onChange={e => setEditSubForm(p => ({ ...p, subcategory: e.target.value as SubscriptionSubcategory }))} className="w-full px-3 py-2.5 text-sm">
                {SUB_SUBCATEGORIES.map(s => <option key={s} value={s}>{subscriptionSubcategoryLabels[s]}</option>)}
              </select>
            </div>
            <Input label="Billing Start Date" type="date" value={editSubForm.startDate} onChange={e => setEditSubForm(p => ({ ...p, startDate: e.target.value }))} />
          </div>
          <Input label="Notes (optional)" placeholder="e.g. Family plan" value={editSubForm.notes} onChange={e => setEditSubForm(p => ({ ...p, notes: e.target.value }))} />
          {editSubForm.amount && (
            <div className="p-3 bg-sand/60 rounded-xl text-xs text-espresso-muted space-y-0.5">
              <p>Monthly equivalent: <span className="font-semibold text-espresso-light">{formatCurrency(monthlyEquivalent(parseFloat(editSubForm.amount) || 0, editSubForm.frequency))}/mo</span></p>
              <p>Yearly cost: <span className="font-semibold text-espresso-light">{formatCurrency(monthlyEquivalent(parseFloat(editSubForm.amount) || 0, editSubForm.frequency) * 12)}/yr</span></p>
            </div>
          )}
          <div className="flex gap-3">
            <Button onClick={updateSubscription} className="flex-1">Save Changes</Button>
            <Button variant="ghost" onClick={() => setEditSubOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Add Transaction Modal */}
      <Modal open={txOpen} onClose={() => setTxOpen(false)} title="Add Transaction">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['income', 'expense'] as const).map(type => (
              <button key={type} onClick={() => setTxForm(p => ({ ...p, type }))}
                className={`py-2.5 rounded-xl text-sm font-medium capitalize transition-all border ${txForm.type === type ? type === 'income' ? 'bg-olive text-white border-olive' : 'bg-terracotta text-white border-terracotta' : 'border-sand text-espresso-muted hover:border-sand-dark'}`}>
                {type}
              </button>
            ))}
          </div>
          <Input label="Amount (CA$)" type="number" step="0.01" placeholder="0.00" value={txForm.amount} onChange={e => setTxForm(p => ({ ...p, amount: e.target.value }))} />
          <div>
            <Input
              label="Description"
              placeholder="e.g. Uber Eats, Netflix, Costco…"
              value={txForm.description}
              onChange={e => handleDescriptionChange(e.target.value)}
            />
            {txForm.categoryAutoSet && (
              <p className="text-[10px] mt-1" style={{ color: 'rgba(200,160,72,0.6)' }}>
                Category auto-detected from description
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Category</label>
              <select
                value={txForm.category}
                onChange={e => setTxForm(p => ({ ...p, category: e.target.value as TransactionCategory, categoryAutoSet: false }))}
                className="w-full px-3 py-2.5 text-sm"
              >
                {CATEGORIES.map(c => <option key={c} value={c}>{expenseCategoryLabels[c]}</option>)}
              </select>
            </div>
            <Input label="Date" type="date" value={txForm.date} onChange={e => setTxForm(p => ({ ...p, date: e.target.value }))} />
          </div>

          {/* Tags */}
          <div>
            <label className="block text-xs font-medium text-espresso-muted mb-1.5">Tags (auto-assigned from description)</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {txForm.tags.map(tag => (
                <span key={tag} className="flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-full capitalize cursor-pointer"
                  style={{ background: 'rgba(200,160,72,0.12)', color: 'rgba(200,160,72,0.80)', border: '1px solid rgba(200,160,72,0.22)' }}
                  onClick={() => removeTagFromForm(tag)}>
                  {tag.replace(/_/g, ' ')} ×
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Add custom tag…"
                value={tagInput}
                onChange={e => setTagInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTagToForm(tagInput) } }}
                className="flex-1 px-3 py-2 text-xs rounded-lg"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(200,160,72,0.14)', color: 'rgba(200,220,240,0.8)' }}
              />
              <button onClick={() => addTagToForm(tagInput)}
                className="px-3 py-2 text-xs rounded-lg"
                style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.22)', color: '#C8A048' }}>
                Add
              </button>
            </div>
          </div>

          {txForm.type === 'expense' && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={txForm.isImpulse} onChange={e => setTxForm(p => ({ ...p, isImpulse: e.target.checked }))} className="w-4 h-4 accent-terracotta" />
              <span className="text-sm text-espresso-muted">Mark as impulse purchase</span>
            </label>
          )}
          <div className="flex gap-3">
            <Button onClick={addTransaction} className="flex-1">Save</Button>
            <Button variant="ghost" onClick={() => setTxOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Edit Transaction Modal */}
      {editTx && (
        <Modal open={editOpen} onClose={() => { setEditOpen(false); setEditTx(null) }} title="Edit Transaction">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['income', 'expense'] as const).map(type => (
                <button key={type} onClick={() => setEditTx(p => p ? { ...p, type } : p)}
                  className={`py-2.5 rounded-xl text-sm font-medium capitalize transition-all border ${editTx.type === type ? type === 'income' ? 'bg-olive text-white border-olive' : 'bg-terracotta text-white border-terracotta' : 'border-sand text-espresso-muted hover:border-sand-dark'}`}>
                  {type}
                </button>
              ))}
            </div>
            <Input
              label="Amount (CA$)"
              type="number" step="0.01"
              value={String(editTx.amount)}
              onChange={e => setEditTx(p => p ? { ...p, amount: parseFloat(e.target.value) || 0 } : p)}
            />
            <div>
              <Input
                label="Description"
                value={editTx.description}
                onChange={e => {
                  const desc = e.target.value
                  const suggested = suggestCategory(desc, editTx.type)
                  const tags = autoTag(desc, editTx.type)
                  setEditTx(p => p ? { ...p, description: desc, tags: tags.length > 0 ? tags : p.tags, category: (suggested as TransactionCategory) ?? p.category } : p)
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-espresso-muted mb-1.5">Category</label>
                <select
                  value={editTx.category}
                  onChange={e => setEditTx(p => p ? { ...p, category: e.target.value as TransactionCategory } : p)}
                  className="w-full px-3 py-2.5 text-sm"
                >
                  {CATEGORIES.map(c => <option key={c} value={c}>{expenseCategoryLabels[c]}</option>)}
                </select>
              </div>
              <Input
                label="Date"
                type="date"
                value={editTx.date}
                onChange={e => setEditTx(p => p ? { ...p, date: e.target.value } : p)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Tags</label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {editTx.tags.map(tag => (
                  <span key={tag} className="flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-full capitalize cursor-pointer"
                    style={{ background: 'rgba(200,160,72,0.12)', color: 'rgba(200,160,72,0.80)', border: '1px solid rgba(200,160,72,0.22)' }}
                    onClick={() => setEditTx(p => p ? { ...p, tags: p.tags.filter(t => t !== tag) } : p)}>
                    {tag.replace(/_/g, ' ')} ×
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Add tag…"
                  value={editTagInput}
                  onChange={e => setEditTagInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      const t = editTagInput.trim().toLowerCase().replace(/\s+/g, '_')
                      if (t && !editTx.tags.includes(t)) setEditTx(p => p ? { ...p, tags: [...p.tags, t] } : p)
                      setEditTagInput('')
                    }
                  }}
                  className="flex-1 px-3 py-2 text-xs rounded-lg"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(200,160,72,0.14)', color: 'rgba(200,220,240,0.8)' }}
                />
                <button
                  onClick={() => {
                    const t = editTagInput.trim().toLowerCase().replace(/\s+/g, '_')
                    if (t && !editTx.tags.includes(t)) setEditTx(p => p ? { ...p, tags: [...p.tags, t] } : p)
                    setEditTagInput('')
                  }}
                  className="px-3 py-2 text-xs rounded-lg"
                  style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.22)', color: '#C8A048' }}>
                  Add
                </button>
              </div>
            </div>
            {editTx.type === 'expense' && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={editTx.isImpulse} onChange={e => setEditTx(p => p ? { ...p, isImpulse: e.target.checked } : p)} className="w-4 h-4 accent-terracotta" />
                <span className="text-sm text-espresso-muted">Mark as impulse purchase</span>
              </label>
            )}
            <div className="flex gap-3">
              <Button onClick={saveEdit} className="flex-1">Save Changes</Button>
              <Button variant="ghost" onClick={() => { setEditOpen(false); setEditTx(null) }}>Cancel</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Savings Goal Modal */}
      <Modal open={goalOpen} onClose={() => setGoalOpen(false)} title="New Savings Goal">
        <div className="space-y-4">
          <Input label="Goal Name" placeholder="e.g. Emergency Fund" value={goalForm.name} onChange={e => setGoalForm(p => ({ ...p, name: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Target Amount (CA$)" type="number" placeholder="1000" value={goalForm.targetAmount} onChange={e => setGoalForm(p => ({ ...p, targetAmount: e.target.value }))} />
            <Input label="Already Saved (CA$)" type="number" placeholder="0" value={goalForm.currentAmount} onChange={e => setGoalForm(p => ({ ...p, currentAmount: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Deadline" type="date" value={goalForm.deadline} onChange={e => setGoalForm(p => ({ ...p, deadline: e.target.value }))} />
            <Input label="Icon (emoji)" placeholder="🎯" value={goalForm.icon} onChange={e => setGoalForm(p => ({ ...p, icon: e.target.value }))} />
          </div>
          <div className="flex gap-3">
            <Button onClick={addGoal} className="flex-1">Create Goal</Button>
            <Button variant="ghost" onClick={() => setGoalOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
