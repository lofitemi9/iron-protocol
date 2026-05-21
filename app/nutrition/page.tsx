'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { format } from 'date-fns'
import { ShoppingBasket, Plus, Check, Clock, ChefHat, RefreshCw, Sparkles, Trash2, ShoppingCart, DollarSign, X } from 'lucide-react'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import ProgressRing from '@/components/ui/ProgressRing'
import Modal from '@/components/ui/Modal'
import { mealTemplates, sundayPrepSteps } from '@/lib/data/meals'
import { Input } from '@/components/ui/Input'
import type { NutritionDay, Meal, MealType } from '@/lib/types'

const PROTEIN_GOAL = 160
const CALORIE_GOAL = 2800
const CARB_GOAL = 300
const FAT_GOAL = 80

const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack', 'smoothie']
const mealTypeOrder: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack', 'smoothie']
const mealTypeEmoji: Record<MealType, string> = { breakfast: '🌅', lunch: '☀️', dinner: '🌙', snack: '🍎', smoothie: '🥤' }

const CUSTOM_KEY = 'manifest-custom-meals'

interface CustomTemplate {
  id: string
  name: string
  type: MealType
  calories: number
  protein: number
  carbs: number
  fat: number
}

function loadCustomTemplates(): CustomTemplate[] {
  try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]') } catch { return [] }
}
function saveCustomTemplates(t: CustomTemplate[]) {
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(t))
}

type ShopCategory = 'groceries' | 'household' | 'health' | 'clothing' | 'electronics' | 'other'
interface ShoppingItem {
  id: string
  name: string
  quantity: string
  estimatedCost: number
  category: ShopCategory
  checked: boolean
}

const SHOP_CATEGORIES: { value: ShopCategory; label: string; emoji: string }[] = [
  { value: 'groceries',    label: 'Groceries',       emoji: '🛒' },
  { value: 'household',    label: 'Household',       emoji: '🏠' },
  { value: 'health',       label: 'Health & Personal', emoji: '💊' },
  { value: 'clothing',     label: 'Clothing',        emoji: '👕' },
  { value: 'electronics',  label: 'Electronics',     emoji: '📱' },
  { value: 'other',        label: 'Other',           emoji: '📦' },
]

export default function NutritionPage() {
  const [today, setToday] = useState<NutritionDay | null>(null)
  const [shopping, setShopping] = useState<ShoppingItem[]>([])
  const [tab, setTab] = useState<'today' | 'meals' | 'shopping' | 'prep'>('today')
  const [mealOpen, setMealOpen] = useState(false)
  const [mealTab, setMealTab] = useState<'templates' | 'custom'>('templates')
  const [addItemOpen, setAddItemOpen] = useState(false)
  const [addItemForm, setAddItemForm] = useState<{ name: string; quantity: string; estimatedCost: string; category: ShopCategory }>({ name: '', quantity: '1', estimatedCost: '', category: 'groceries' })
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [loggingCheckout, setLoggingCheckout] = useState(false)

  // template picker
  const [selectedTemplate, setSelectedTemplate] = useState(mealTemplates[0])

  // custom meal
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>([])
  const [customForm, setCustomForm] = useState({ name: '', type: 'breakfast' as MealType, calories: 0, protein: 0, carbs: 0, fat: 0 })
  const [estimating, setEstimating] = useState(false)
  const [saveAsTemplate, setSaveAsTemplate] = useState(false)

  const currentDate = format(new Date(), 'yyyy-MM-dd')

  useEffect(() => {
    fetch(`/api/nutrition?date=${currentDate}`).then(r => r.json()).then(d => setToday(d))
    fetch('/api/shopping').then(r => r.json()).then(d => { if (Array.isArray(d?.items)) setShopping(d.items as ShoppingItem[]) })
    setCustomTemplates(loadCustomTemplates())
  }, [currentDate])

  const saveShopping = async (items: ShoppingItem[]) => {
    setShopping(items)
    await fetch('/api/shopping', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) })
  }

  const toggleItem = (id: string) => saveShopping(shopping.map(s => s.id === id ? { ...s, checked: !s.checked } : s))

  const addShoppingItem = async () => {
    if (!addItemForm.name.trim()) return
    const newItem: ShoppingItem = {
      id: Date.now().toString(),
      name: addItemForm.name.trim(),
      quantity: addItemForm.quantity || '1',
      estimatedCost: parseFloat(addItemForm.estimatedCost) || 0,
      category: addItemForm.category,
      checked: false,
    }
    await saveShopping([...shopping, newItem])
    setAddItemForm({ name: '', quantity: '1', estimatedCost: '', category: 'groceries' })
    setAddItemOpen(false)
  }

  const deleteShoppingItem = (id: string) => saveShopping(shopping.filter(s => s.id !== id))

  const logCheckout = async () => {
    const checkedItems = shopping.filter(s => s.checked)
    const total = checkedItems.reduce((sum, item) => sum + item.estimatedCost, 0)
    setLoggingCheckout(true)
    try {
      if (total > 0) {
        const desc = checkedItems.slice(0, 3).map(i => i.name).join(', ') + (checkedItems.length > 3 ? ` +${checkedItems.length - 3} more` : '')
        await fetch('/api/finance/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: total, description: `Shopping: ${desc}`, category: 'other', type: 'expense', isImpulse: false, date: currentDate }),
        })
      }
      await saveShopping(shopping.filter(s => !s.checked))
    } finally {
      setLoggingCheckout(false)
      setCheckoutOpen(false)
    }
  }

  const addMeal = async (meal: { name: string; type: MealType; calories: number; protein: number; carbs: number; fat: number }) => {
    const entry: Meal = {
      id: Date.now().toString(),
      name: meal.name,
      calories: meal.calories,
      protein: meal.protein,
      carbs: meal.carbs,
      fat: meal.fat,
      time: format(new Date(), 'HH:mm'),
      type: meal.type,
    }
    const meals = [...(today?.meals || []), entry]
    const totals = meals.reduce((acc, m) => ({ calories: acc.calories + m.calories, protein: acc.protein + m.protein, carbs: acc.carbs + m.carbs, fat: acc.fat + m.fat }), { calories: 0, protein: 0, carbs: 0, fat: 0 })
    const updated = { date: currentDate, ...totals, hydration: today?.hydration || 0, meals }
    const res = await fetch('/api/nutrition', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated) })
    setToday(await res.json())
    setMealOpen(false)
    setCustomForm({ name: '', type: 'breakfast', calories: 0, protein: 0, carbs: 0, fat: 0 })
    setSaveAsTemplate(false)
  }

  const addFromTemplate = () => addMeal({
    name: selectedTemplate.name, type: selectedTemplate.type,
    calories: selectedTemplate.calories, protein: selectedTemplate.protein,
    carbs: selectedTemplate.carbs, fat: selectedTemplate.fat,
  })

  const addCustom = () => {
    if (!customForm.name.trim()) return
    if (saveAsTemplate) {
      const t: CustomTemplate = { id: Date.now().toString(), ...customForm }
      const updated = [...customTemplates, t]
      setCustomTemplates(updated)
      saveCustomTemplates(updated)
    }
    addMeal(customForm)
  }

  const deleteCustomTemplate = (id: string) => {
    const updated = customTemplates.filter(t => t.id !== id)
    setCustomTemplates(updated)
    saveCustomTemplates(updated)
  }

  const estimateMacros = async () => {
    if (!customForm.name.trim()) return
    setEstimating(true)
    try {
      const res = await fetch('/api/nutrition/estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: customForm.name, type: customForm.type }),
      })
      const data = await res.json()
      if (data.calories) {
        setCustomForm(p => ({ ...p, calories: data.calories, protein: data.protein, carbs: data.carbs, fat: data.fat }))
      }
    } finally {
      setEstimating(false)
    }
  }

  const removeMeal = async (mealId: string) => {
    const meals = (today?.meals || []).filter(m => m.id !== mealId)
    const totals = meals.reduce((acc, m) => ({ calories: acc.calories + m.calories, protein: acc.protein + m.protein, carbs: acc.carbs + m.carbs, fat: acc.fat + m.fat }), { calories: 0, protein: 0, carbs: 0, fat: 0 })
    const updated = { date: currentDate, ...totals, hydration: today?.hydration || 0, meals }
    const res = await fetch('/api/nutrition', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updated) })
    setToday(await res.json())
  }

  const meals = (today?.meals || []).slice().sort((a, b) => mealTypeOrder.indexOf(a.type) - mealTypeOrder.indexOf(b.type))
  const checkedTotal = shopping.filter(s => s.checked).reduce((sum, i) => sum + i.estimatedCost, 0)
  const uncheckedTotal = shopping.filter(s => !s.checked).reduce((sum, i) => sum + i.estimatedCost, 0)
  const checkedCount = shopping.filter(s => s.checked).length
  const allTemplates = [...mealTemplates, ...customTemplates.map(t => ({ ...t, prepTime: 0, cost: '', ingredients: [], instructions: '', tags: ['custom'] }))]

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-title text-3xl">Nutrition</h1>
          <p className="text-espresso-muted text-sm mt-1">High protein. Budget-smart. Gym-focused.</p>
        </div>
        {tab === 'today' && <Button onClick={() => { setMealOpen(true); setMealTab('templates') }}><Plus size={15} /> Add Meal</Button>}
        {tab === 'shopping' && <Button onClick={() => setAddItemOpen(true)}><Plus size={15} /> Add Item</Button>}
      </div>

      {/* Macros Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Protein', val: today?.protein || 0, goal: PROTEIN_GOAL, unit: 'g', color: 'var(--color-terracotta)' },
          { label: 'Calories', val: today?.calories || 0, goal: CALORIE_GOAL, unit: 'kcal', color: 'var(--color-espresso-light)' },
          { label: 'Carbs', val: today?.carbs || 0, goal: CARB_GOAL, unit: 'g', color: 'var(--color-gold)' },
          { label: 'Fat', val: today?.fat || 0, goal: FAT_GOAL, unit: 'g', color: 'var(--color-olive)' },
        ].map(({ label, val, goal, unit, color }) => (
          <Card key={label} className="flex flex-col items-center text-center">
            <p className="text-xs uppercase tracking-widest font-semibold mb-2" style={{ color }}>{label}</p>
            <ProgressRing value={val} max={goal} size={64} stroke={5} color={color}>
              <span className="text-xs font-bold text-espresso-light">{Math.round(val)}</span>
            </ProgressRing>
            <p className="text-xs text-espresso-muted mt-2">{Math.round(val)}{unit} / {goal}{unit}</p>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-sand/60 rounded-xl w-fit">
        {(['today', 'meals', 'shopping', 'prep'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium capitalize transition-all ${tab === t ? 'tab-active-amber' : 'text-espresso-muted hover:text-espresso'}`}>
            {t === 'today' ? "Today's Log" : t === 'meals' ? 'Meal Library' : t === 'shopping' ? 'Shopping List' : 'Sunday Prep'}
          </button>
        ))}
      </div>

      {tab === 'today' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
          {meals.map(meal => (
            <Card key={meal.id} className="group">
              <div className="flex items-center gap-3">
                <span className="text-xl flex-shrink-0">{mealTypeEmoji[meal.type]}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-espresso-light">{meal.name}</p>
                  <div className="flex gap-3 mt-1 flex-wrap">
                    <span className="text-xs text-espresso-muted">{meal.calories} kcal</span>
                    <span className="text-xs text-terracotta font-medium">{meal.protein}g protein</span>
                    <span className="text-xs text-espresso-muted">{meal.carbs}g carbs</span>
                    <span className="text-xs text-espresso-muted">{meal.fat}g fat</span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="sand" className="capitalize">{meal.type}</Badge>
                  <button onClick={() => removeMeal(meal.id)} className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-rose p-1 transition-all text-xs">✕</button>
                </div>
              </div>
            </Card>
          ))}
          {meals.length === 0 && (
            <div className="text-center py-12 text-espresso-muted">
              <ChefHat size={36} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">No meals logged yet.</p>
              <p className="text-sm mt-1">Add a meal or use voice — say "had chicken and rice for lunch".</p>
            </div>
          )}
          {today && today.protein < PROTEIN_GOAL * 0.5 && meals.length > 0 && (
            <div className="p-3.5 bg-terracotta/10 border border-terracotta/20 rounded-xl">
              <p className="text-sm font-medium text-espresso-light">Protein reminder</p>
              <p className="text-xs text-espresso-muted mt-0.5">You&apos;re at {Math.round(today.protein)}g. Need {PROTEIN_GOAL - Math.round(today.protein)}g more to hit your goal.</p>
            </div>
          )}
        </motion.div>
      )}

      {tab === 'meals' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          {customTemplates.length > 0 && (
            <div>
              <p className="text-xs uppercase tracking-widest text-gold font-semibold mb-3">Your Saved Meals</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {customTemplates.map(t => (
                  <Card key={t.id} className="group">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium text-espresso-light">{t.name}</p>
                        <div className="flex gap-2 mt-1.5 flex-wrap">
                          <Badge variant="terracotta" className="text-[10px]">🥩 {t.protein}g</Badge>
                          <Badge variant="sand" className="text-[10px]">{t.calories} kcal</Badge>
                          <Badge variant="olive" className="text-[10px] capitalize">{t.type}</Badge>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => { setSelectedTemplate({ ...t, prepTime: 0, cost: '', ingredients: [], instructions: '', tags: ['custom'] }); setMealOpen(true); setMealTab('templates') }}>
                          <Plus size={12} /> Add
                        </Button>
                        <button onClick={() => deleteCustomTemplate(t.id)} className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-rose p-1 transition-all">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          <div>
            <p className="text-xs uppercase tracking-widest text-espresso-muted font-semibold mb-3">Standard Templates</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {mealTemplates.map(meal => (
                <Card key={meal.name} className="group">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="font-medium text-espresso-light">{meal.name}</p>
                      <div className="flex gap-2 mt-1 flex-wrap">
                        <Badge variant="terracotta" className="text-[10px]">🥩 {meal.protein}g</Badge>
                        <Badge variant="sand" className="text-[10px]">{meal.calories} kcal</Badge>
                        <Badge variant="olive" className="text-[10px]">{meal.cost}</Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-espresso-muted">
                      <Clock size={11} />{meal.prepTime}m
                    </div>
                  </div>
                  <p className="text-xs text-espresso-muted mb-3">{meal.instructions}</p>
                  <div className="flex flex-wrap gap-1 mb-3">
                    {meal.tags.map(tag => <span key={tag} className="text-[10px] px-2 py-0.5 bg-sand rounded-full text-espresso-muted capitalize">{tag}</span>)}
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => { setSelectedTemplate(meal); setMealOpen(true); setMealTab('templates') }}>
                    <Plus size={12} /> Add to today
                  </Button>
                </Card>
              ))}
            </div>
          </div>
        </motion.div>
      )}

      {tab === 'shopping' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p className="text-sm font-medium text-espresso-light">
                {checkedCount}/{shopping.length} items
                {uncheckedTotal > 0 && <span className="text-espresso-muted"> · ~${uncheckedTotal.toFixed(2)} remaining</span>}
              </p>
            </div>
            <div className="flex gap-2">
              {checkedCount > 0 && (
                <Button size="sm" onClick={() => setCheckoutOpen(true)}>
                  <DollarSign size={13} /> Checkout {checkedTotal > 0 && `· $${checkedTotal.toFixed(2)}`}
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => setAddItemOpen(true)}>
                <Plus size={13} /> Add Item
              </Button>
              {shopping.length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => saveShopping(shopping.map(s => ({ ...s, checked: false })))}>
                  <RefreshCw size={12} />
                </Button>
              )}
            </div>
          </div>

          {/* Checkout confirmation */}
          {checkoutOpen && (
            <Card className="border border-olive/30 bg-olive/5">
              <p className="text-sm font-medium text-espresso-light mb-1">
                Log {checkedCount} items as expense?
              </p>
              <p className="text-xs text-espresso-muted mb-3">
                {checkedTotal > 0
                  ? `$${checkedTotal.toFixed(2)} will be added to Finance → Expenses`
                  : 'No estimated costs set — logged as $0. Items will be removed from list.'}
              </p>
              <div className="flex gap-2">
                <Button size="sm" onClick={logCheckout} disabled={loggingCheckout} className="flex-1">
                  {loggingCheckout ? 'Logging…' : checkedTotal > 0 ? `Log $${checkedTotal.toFixed(2)}` : 'Clear Items'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCheckoutOpen(false)}>Cancel</Button>
              </div>
            </Card>
          )}

          {/* Empty state */}
          {shopping.length === 0 && (
            <div className="text-center py-12 text-espresso-muted">
              <ShoppingCart size={36} className="mx-auto mb-3 opacity-30" />
              <p className="font-display text-lg">List is empty.</p>
              <p className="text-sm mt-1">Add items manually or say "add milk to shopping list" via voice.</p>
            </div>
          )}

          {/* Items by category */}
          {SHOP_CATEGORIES.map(({ value, label, emoji }) => {
            const items = shopping.filter(s => s.category === value)
            if (!items.length) return null
            return (
              <div key={value}>
                <p className="text-xs uppercase tracking-widest text-espresso-muted font-semibold mb-2">
                  {emoji} {label}
                </p>
                <div className="space-y-2">
                  {items.map(item => (
                    <div key={item.id}
                      className={`flex items-center gap-3 p-3 rounded-xl border transition-all group ${item.checked ? 'opacity-50 border-sand/40 bg-sand/20' : 'card-warm hover:border-terracotta/30'}`}>
                      <button
                        onClick={() => toggleItem(item.id)}
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-all ${item.checked ? 'bg-olive border-olive' : 'border-sand-dark hover:border-terracotta'}`}>
                        {item.checked && <Check size={10} className="text-white" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <span className={`text-sm ${item.checked ? 'line-through text-espresso-muted' : 'text-espresso-light'}`}>{item.name}</span>
                        {item.quantity && item.quantity !== '1' && (
                          <span className="text-xs text-espresso-muted ml-2">× {item.quantity}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {item.estimatedCost > 0 && (
                          <span className="text-xs text-espresso-muted">${item.estimatedCost.toFixed(2)}</span>
                        )}
                        <button
                          onClick={() => deleteShoppingItem(item.id)}
                          className="opacity-0 group-hover:opacity-100 text-espresso-muted hover:text-rose p-1 transition-all">
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </motion.div>
      )}

      {tab === 'prep' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <Card variant="espresso">
            <p className="text-xs uppercase tracking-widest text-gold/70 font-semibold mb-2">The Sunday Reset</p>
            <p className="text-espresso-light text-sm leading-relaxed">2 hours on Sunday morning = a week of high-protein eating on autopilot. Cook once, eat well all week.</p>
          </Card>
          <div className="space-y-3">
            {sundayPrepSteps.map(step => (
              <Card key={step.step} className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-full gradient-terracotta flex items-center justify-center flex-shrink-0">
                  <span className="text-white font-bold text-sm">{step.step}</span>
                </div>
                <div className="flex-1">
                  <p className="font-medium text-espresso-light">{step.action}</p>
                  <p className="text-xs text-espresso-muted mt-0.5">{step.duration}</p>
                </div>
                <span className="text-2xl">{step.icon}</span>
              </Card>
            ))}
          </div>
        </motion.div>
      )}

      {/* Add Shopping Item Modal */}
      <Modal open={addItemOpen} onClose={() => setAddItemOpen(false)} title="Add to Shopping List">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Input label="Item name" placeholder="e.g. Chicken thighs, laundry detergent…" value={addItemForm.name} onChange={e => setAddItemForm(p => ({ ...p, name: e.target.value }))} onKeyDown={e => e.key === 'Enter' && addShoppingItem()} autoFocus />
            </div>
            <Input label="Quantity" placeholder="1, 2kg, 6-pack…" value={addItemForm.quantity} onChange={e => setAddItemForm(p => ({ ...p, quantity: e.target.value }))} />
            <Input label="Est. cost ($)" type="number" placeholder="0.00" value={addItemForm.estimatedCost} onChange={e => setAddItemForm(p => ({ ...p, estimatedCost: e.target.value }))} />
          </div>
          <div>
            <label className="block text-xs font-medium text-espresso-muted mb-2">Category</label>
            <div className="grid grid-cols-3 gap-2">
              {SHOP_CATEGORIES.map(({ value, label, emoji }) => (
                <button key={value} onClick={() => setAddItemForm(p => ({ ...p, category: value }))}
                  className={`py-2 rounded-xl text-xs font-medium transition-all border ${addItemForm.category === value ? 'bg-terracotta text-white border-terracotta' : 'border-sand text-espresso-muted hover:border-terracotta/40'}`}>
                  {emoji} {label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-3">
            <Button onClick={addShoppingItem} disabled={!addItemForm.name.trim()} className="flex-1">Add to List</Button>
            <Button variant="ghost" onClick={() => setAddItemOpen(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      {/* Add Meal Modal */}
      <Modal open={mealOpen} onClose={() => setMealOpen(false)} title="Add Meal">
        {/* Modal tabs */}
        <div className="flex gap-1 p-1 bg-sand/60 rounded-xl w-fit mb-4">
          {(['templates', 'custom'] as const).map(t => (
            <button key={t} onClick={() => setMealTab(t)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${mealTab === t ? 'tab-active-amber' : 'text-espresso-muted hover:text-espresso'}`}>
              {t === 'templates' ? 'From Library' : 'Custom / AI Estimate'}
            </button>
          ))}
        </div>

        {mealTab === 'templates' && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-espresso-muted mb-1.5">Select meal</label>
              <select
                value={selectedTemplate.name}
                onChange={e => setSelectedTemplate(allTemplates.find(m => m.name === e.target.value) || allTemplates[0])}
                className="w-full px-3 py-2.5 text-sm"
              >
                {customTemplates.length > 0 && <optgroup label="Your Saved Meals">
                  {customTemplates.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
                </optgroup>}
                <optgroup label="Standard Templates">
                  {mealTemplates.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
                </optgroup>
              </select>
            </div>
            {selectedTemplate && (
              <Card className="bg-sand/30">
                <p className="font-medium text-espresso-light mb-2">{selectedTemplate.name}</p>
                <div className="grid grid-cols-4 gap-2">
                  <div className="text-center"><p className="font-semibold text-terracotta">{selectedTemplate.protein}g</p><p className="text-xs text-espresso-muted">Protein</p></div>
                  <div className="text-center"><p className="font-semibold text-espresso">{selectedTemplate.calories}</p><p className="text-xs text-espresso-muted">kcal</p></div>
                  <div className="text-center"><p className="font-semibold text-gold">{selectedTemplate.carbs}g</p><p className="text-xs text-espresso-muted">Carbs</p></div>
                  <div className="text-center"><p className="font-semibold text-olive">{selectedTemplate.fat}g</p><p className="text-xs text-espresso-muted">Fat</p></div>
                </div>
              </Card>
            )}
            <div className="flex gap-3">
              <Button onClick={addFromTemplate} className="flex-1">Add to Today</Button>
              <Button variant="ghost" onClick={() => setMealOpen(false)}>Cancel</Button>
            </div>
          </div>
        )}

        {mealTab === 'custom' && (
          <div className="space-y-4">
            <div className="flex gap-3">
              <div className="flex-1">
                <Input
                  label="Meal name"
                  placeholder="e.g. Chicken stir fry with rice"
                  value={customForm.name}
                  onChange={e => setCustomForm(p => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="w-36">
                <label className="block text-xs font-medium text-espresso-muted mb-1.5">Type</label>
                <select value={customForm.type} onChange={e => setCustomForm(p => ({ ...p, type: e.target.value as MealType }))} className="w-full px-3 py-2.5 text-sm">
                  {MEAL_TYPES.map(t => <option key={t} value={t} className="capitalize">{t}</option>)}
                </select>
              </div>
            </div>

            <Button variant="secondary" onClick={estimateMacros} disabled={!customForm.name.trim() || estimating} className="w-full">
              {estimating ? <><span className="animate-pulse-soft">Estimating…</span></> : <><Sparkles size={14} /> Estimate Macros with AI</>}
            </Button>

            <div className="grid grid-cols-2 gap-3">
              <Input label="Calories" type="number" value={customForm.calories || ''} onChange={e => setCustomForm(p => ({ ...p, calories: Number(e.target.value) }))} placeholder="0" />
              <Input label="Protein (g)" type="number" value={customForm.protein || ''} onChange={e => setCustomForm(p => ({ ...p, protein: Number(e.target.value) }))} placeholder="0" />
              <Input label="Carbs (g)" type="number" value={customForm.carbs || ''} onChange={e => setCustomForm(p => ({ ...p, carbs: Number(e.target.value) }))} placeholder="0" />
              <Input label="Fat (g)" type="number" value={customForm.fat || ''} onChange={e => setCustomForm(p => ({ ...p, fat: Number(e.target.value) }))} placeholder="0" />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input type="checkbox" checked={saveAsTemplate} onChange={e => setSaveAsTemplate(e.target.checked)}
                className="w-4 h-4 accent-terracotta" />
              <span className="text-sm text-espresso-muted">Save to my meal library</span>
            </label>

            <div className="flex gap-3">
              <Button onClick={addCustom} disabled={!customForm.name.trim()} className="flex-1">Add to Today</Button>
              <Button variant="ghost" onClick={() => setMealOpen(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
