'use client'

import { useState, useCallback, useEffect } from 'react'
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ReferenceLine,
} from 'recharts'
import {
  Calculator, TrendingUp, DollarSign, PieChart as PieIcon, Shield, ChevronDown,
  Info, ArrowRight, AlertCircle, ArrowRightLeft, Loader2,
} from 'lucide-react'
import { SC as C, useScChartColors } from '@/lib/sc-theme'

// ── Types ─────────────────────────────────────────────────────────────────────

type ToolTab = 'retirement' | 'tax' | 'capgains' | 'ss' | 'fx'

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmt(n: number, d = 0) {
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}
function fmtUSD(n: number, d = 0) {
  return '$' + fmt(n, d)
}
function fmtPct(n: number, d = 1) {
  return n.toFixed(d) + '%'
}

// ── 2025 US Tax Brackets ──────────────────────────────────────────────────────

const FED_BRACKETS_SINGLE = [
  { min: 0,       max: 11925,  rate: 0.10 },
  { min: 11925,   max: 48475,  rate: 0.12 },
  { min: 48475,   max: 103350, rate: 0.22 },
  { min: 103350,  max: 197300, rate: 0.24 },
  { min: 197300,  max: 250525, rate: 0.32 },
  { min: 250525,  max: 626350, rate: 0.35 },
  { min: 626350,  max: Infinity, rate: 0.37 },
]
const FED_BRACKETS_MFJ = [
  { min: 0,       max: 23850,  rate: 0.10 },
  { min: 23850,   max: 96950,  rate: 0.12 },
  { min: 96950,   max: 206700, rate: 0.22 },
  { min: 206700,  max: 394600, rate: 0.24 },
  { min: 394600,  max: 501050, rate: 0.32 },
  { min: 501050,  max: 751600, rate: 0.35 },
  { min: 751600,  max: Infinity, rate: 0.37 },
]
const FED_BRACKETS_HOH = [
  { min: 0,       max: 17000,  rate: 0.10 },
  { min: 17000,   max: 64850,  rate: 0.12 },
  { min: 64850,   max: 103350, rate: 0.22 },
  { min: 103350,  max: 197300, rate: 0.24 },
  { min: 197300,  max: 250500, rate: 0.32 },
  { min: 250500,  max: 626350, rate: 0.35 },
  { min: 626350,  max: Infinity, rate: 0.37 },
]

// California 2025 brackets (single; MFJ doubles income thresholds)
const CA_BRACKETS_SINGLE = [
  { min: 0,       max: 10756,  rate: 0.010 },
  { min: 10756,   max: 25499,  rate: 0.020 },
  { min: 25499,   max: 40245,  rate: 0.040 },
  { min: 40245,   max: 55866,  rate: 0.060 },
  { min: 55866,   max: 70606,  rate: 0.080 },
  { min: 70606,   max: 360659, rate: 0.093 },
  { min: 360659,  max: 432787, rate: 0.103 },
  { min: 432787,  max: 721314, rate: 0.113 },
  { min: 721314,  max: 1000000,rate: 0.123 },
  { min: 1000000, max: Infinity,rate: 0.133 },
]

const STANDARD_DEDUCTION = { single: 15000, mfj: 30000, hoh: 22500 }

function calcFedTax(taxableIncome: number, status: 'single' | 'mfj' | 'hoh'): number {
  const brackets = status === 'single' ? FED_BRACKETS_SINGLE : status === 'mfj' ? FED_BRACKETS_MFJ : FED_BRACKETS_HOH
  let tax = 0
  for (const b of brackets) {
    if (taxableIncome <= b.min) break
    const inBracket = Math.min(taxableIncome, b.max) - b.min
    tax += inBracket * b.rate
  }
  return tax
}

function getMarginalFedRate(taxableIncome: number, status: 'single' | 'mfj' | 'hoh'): number {
  const brackets = status === 'single' ? FED_BRACKETS_SINGLE : status === 'mfj' ? FED_BRACKETS_MFJ : FED_BRACKETS_HOH
  for (let i = brackets.length - 1; i >= 0; i--) {
    if (taxableIncome >= (brackets[i]?.min ?? 0)) return (brackets[i]?.rate ?? 0) * 100
  }
  return 10
}

function calcCaTax(taxableIncome: number, status: 'single' | 'mfj' | 'hoh'): number {
  const mult = status === 'mfj' ? 2 : 1
  let tax = 0
  for (const b of CA_BRACKETS_SINGLE) {
    const bMin = b.min * mult
    const bMax = b.max === Infinity ? Infinity : b.max * mult
    if (taxableIncome <= bMin) break
    const inBracket = Math.min(taxableIncome, bMax) - bMin
    tax += inBracket * b.rate
  }
  // Mental Health Services Tax: 1% on income > $1M
  if (taxableIncome > 1_000_000) tax += (taxableIncome - 1_000_000) * 0.01
  return tax
}

function calcFica(grossIncome: number, status: 'single' | 'mfj' | 'hoh'): { ss: number; medicare: number; additionalMedicare: number } {
  const selfEmployed = false
  const ssMult = selfEmployed ? 2 : 1
  const ssCap = 176100 // 2025 SS wage base
  const ss = Math.min(grossIncome, ssCap) * 0.062 * ssMult
  const medicare = grossIncome * 0.0145 * ssMult
  const addlThreshold = status === 'mfj' ? 250000 : 200000
  const additionalMedicare = grossIncome > addlThreshold ? (grossIncome - addlThreshold) * 0.009 : 0
  return { ss, medicare, additionalMedicare }
}

// ── UK 2025/26 Tax Rules ──────────────────────────────────────────────────────

const UK_PA = 12570           // personal allowance
const UK_BASIC_BAND = 37700   // width of basic-rate band (taxable income)
const UK_ADDL_THRESHOLD = 125140
const UK_NI_LOWER = 12570
const UK_NI_UPPER = 50270
const UK_CGT_EXEMPT = 3000    // annual exempt amount

function ukPersonalAllowance(adjustedNetIncome: number): number {
  // Tapered £1 for every £2 of income above £100,000
  if (adjustedNetIncome <= 100000) return UK_PA
  return Math.max(0, UK_PA - (adjustedNetIncome - 100000) / 2)
}

function calcUkIncomeTax(taxable: number): { tax: number; basic: number; higher: number; additional: number } {
  const basic      = Math.min(taxable, UK_BASIC_BAND) * 0.20
  const higher     = Math.max(0, Math.min(taxable, UK_ADDL_THRESHOLD) - UK_BASIC_BAND) * 0.40
  const additional = Math.max(0, taxable - UK_ADDL_THRESHOLD) * 0.45
  return { tax: basic + higher + additional, basic, higher, additional }
}

function calcUkNI(gross: number): number {
  // Class 1 employee NICs, annualized: 8% main rate + 2% above upper earnings limit
  const main  = Math.max(0, Math.min(gross, UK_NI_UPPER) - UK_NI_LOWER) * 0.08
  const upper = Math.max(0, gross - UK_NI_UPPER) * 0.02
  return main + upper
}

// ── Canada 2025 Tax Rules (federal + Ontario) ─────────────────────────────────

// Lowest federal rate is the 14.5% blended 2025 rate (15% cut to 14% on July 1, 2025)
const CAN_FED_BRACKETS = [
  { min: 0,       max: 57375,  rate: 0.145 },
  { min: 57375,   max: 114750, rate: 0.205 },
  { min: 114750,  max: 177882, rate: 0.26 },
  { min: 177882,  max: 253414, rate: 0.29 },
  { min: 253414,  max: Infinity, rate: 0.33 },
]
const ON_BRACKETS = [
  { min: 0,       max: 52886,  rate: 0.0505 },
  { min: 52886,   max: 105775, rate: 0.0915 },
  { min: 105775,  max: 150000, rate: 0.1116 },
  { min: 150000,  max: 220000, rate: 0.1216 },
  { min: 220000,  max: Infinity, rate: 0.1316 },
]
const CAN_BPA_MAX = 16129  // basic personal amount, clawed back for high earners
const CAN_BPA_MIN = 14538
const ON_BPA = 12747

function bracketTax(taxable: number, brackets: { min: number; max: number; rate: number }[]): number {
  let tax = 0
  for (const b of brackets) {
    if (taxable <= b.min) break
    tax += (Math.min(taxable, b.max) - b.min) * b.rate
  }
  return tax
}

function canFedBpa(netIncome: number): number {
  if (netIncome <= 177882) return CAN_BPA_MAX
  if (netIncome >= 253414) return CAN_BPA_MIN
  const t = (netIncome - 177882) / (253414 - 177882)
  return CAN_BPA_MAX - t * (CAN_BPA_MAX - CAN_BPA_MIN)
}

function calcCanFedTax(taxable: number): number {
  // BPA is a non-refundable credit at the lowest rate, not a deduction
  return Math.max(0, bracketTax(taxable, CAN_FED_BRACKETS) - canFedBpa(taxable) * 0.145)
}

function calcCanOnTax(taxable: number): number {
  const base = Math.max(0, bracketTax(taxable, ON_BRACKETS) - ON_BPA * 0.0505)
  // Ontario surtax: 20% of provincial tax above $5,710 plus 36% above $7,307
  const surtax = Math.max(0, base - 5710) * 0.20 + Math.max(0, base - 7307) * 0.36
  return base + surtax
}

function calcCanPayroll(gross: number): { cpp: number; ei: number } {
  const cpp = Math.max(0, Math.min(gross, 71300) - 3500) * 0.0595
    + Math.max(0, Math.min(gross, 81200) - 71300) * 0.04   // CPP2
  const ei = Math.min(gross, 65700) * 0.0164
  return { cpp, ei }
}

// Numeric marginal rate — handles taper/surtax/credit kinks without bracket lookups
function numericMarginal(totalTaxAt: (income: number) => number, income: number): number {
  const delta = 100
  return Math.max(0, (totalTaxAt(income + delta) - totalTaxAt(income)) / delta) * 100
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function InputField({ label, value, onChange, prefix, suffix, min, max, step, hint }: {
  label: string; value: number | string; onChange: (v: number) => void
  prefix?: string; suffix?: string; min?: number; max?: number; step?: number; hint?: string
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold" style={{ color: C.textDim }}>{label}</label>
      <div className="relative">
        {prefix && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium" style={{ color: C.gold }}>{prefix}</span>}
        <input
          type="number"
          value={value}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          min={min}
          max={max}
          step={step ?? 1}
          className="w-full rounded-xl py-2.5 text-sm outline-none tabular-nums"
          style={{
            background: C.surfaceAlt,
            border: `1px solid ${C.border}`,
            color: C.text,
            paddingLeft: prefix ? '2rem' : '0.75rem',
            paddingRight: suffix ? '2.5rem' : '0.75rem',
          }}
        />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: C.textDim }}>{suffix}</span>}
      </div>
      {hint && <p className="text-[10px]" style={{ color: C.textDim }}>{hint}</p>}
    </div>
  )
}

function SelectField({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold" style={{ color: C.textDim }}>{label}</label>
      <div className="relative">
        <select
          value={value}
          onChange={e => onChange(e.target.value)}
          className="w-full rounded-xl px-3 py-2.5 text-sm outline-none appearance-none"
          style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text }}
        >
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: C.textDim }} />
      </div>
    </div>
  )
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

function SectionCard({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl p-5 space-y-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
      {title && <h3 className="text-[10px] uppercase tracking-widest font-bold" style={{ color: C.goldDim }}>{title}</h3>}
      {children}
    </div>
  )
}

// Shared US / UK / Canada selector. NOTE (governance): non-US calculator UI is
// client-requested for serving international clients — SC AI prompts remain US-only.
type ToolRegion = 'us' | 'uk' | 'ca'
const REGION_LABELS: Record<ToolRegion, string> = { us: 'US', uk: 'UK', ca: 'Canada' }

function RegionPills({ region, onChange }: { region: ToolRegion; onChange: (r: ToolRegion) => void }) {
  return (
    <div className="flex gap-2">
      {(['us', 'uk', 'ca'] as ToolRegion[]).map(r => (
        <button
          key={r}
          onClick={() => onChange(r)}
          className="px-4 py-2 rounded-xl text-xs font-bold tracking-wide transition-all"
          style={{
            background: region === r ? C.goldFaint : C.surface,
            border: `1px solid ${region === r ? C.border : 'rgba(201,168,76,0.07)'}`,
            color: region === r ? C.gold : C.textDim,
          }}
        >
          {REGION_LABELS[r]}
        </button>
      ))}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// RETIREMENT PROJECTOR
// ═══════════════════════════════════════════════════════════════════════════════

// Region-specific retirement account config. The growth math is region-agnostic;
// account types, contribution limits, and advisor notes vary.
// NOTE (governance): TFSA/RRSP here is client-requested calculator UI for serving
// non-US clients — the SC AI prompts remain US-only.
type RetireRegion = 'us' | 'uk' | 'ca'
const RETIRE_REGIONS: Record<RetireRegion, {
  label: string; symbol: string
  accounts: { value: string; label: string }[]
  limit: (account: string, age: number) => { amount: number; note: string }
  notes: string[]
}> = {
  us: {
    label: 'US', symbol: '$',
    accounts: [
      { value: '401k', label: '401(k) / 403(b)' },
      { value: 'roth', label: 'Roth IRA' },
      { value: 'ira',  label: 'Traditional IRA' },
    ],
    limit: (account, age) => account === '401k'
      ? { amount: age >= 50 ? 31000 : 23500, note: '2025 limit' }
      : { amount: age >= 50 ? 8000 : 7000, note: '2025 limit' },
    notes: [
      'CA has no state income tax exemption for 401(k) distributions — distributions taxed as ordinary income at CA rates (up to 13.3%)',
      'Roth IRA distributions are federal AND CA state tax-free — strong option for CA clients expecting high retirement income',
      'Consider Roth conversions in lower-income years to avoid higher marginal CA brackets in retirement',
      'Catch-up contributions: clients 50+ get +$7,500/yr on 401(k) and +$1,000/yr on IRAs',
      'SECURE 2.0 Act: RMDs now start at age 73 (not 70½) — affects all qualified retirement accounts',
    ],
  },
  uk: {
    label: 'UK', symbol: '£',
    accounts: [
      { value: 'pension', label: 'Workplace Pension' },
      { value: 'isa',     label: 'Stocks & Shares ISA' },
      { value: 'sipp',    label: 'SIPP' },
    ],
    limit: (account) => account === 'isa'
      ? { amount: 20000, note: 'ISA allowance 2025/26' }
      : { amount: 60000, note: 'pension annual allowance' },
    notes: [
      'Workplace pensions: auto-enrolment minimum is 8% of qualifying earnings (3% employer + 5% employee)',
      'ISA growth and withdrawals are entirely tax-free — no UK tax on gains or income inside the wrapper',
      'Pension contributions get tax relief at the client\'s marginal rate; higher-rate taxpayers reclaim via self-assessment',
      'State Pension age is rising to 67 by 2028 — factor into income gap planning',
      '25% of a pension pot can usually be taken as a tax-free lump sum from age 55 (57 from 2028)',
    ],
  },
  ca: {
    label: 'Canada', symbol: '$',
    accounts: [
      { value: 'rrsp', label: 'RRSP' },
      { value: 'tfsa', label: 'TFSA' },
    ],
    limit: (account) => account === 'tfsa'
      ? { amount: 7000, note: '2025 TFSA limit' }
      : { amount: 32490, note: '2025 RRSP max (18% of income)' },
    notes: [
      'RRSP contributions are tax-deductible; withdrawals taxed as income — best when retirement bracket is lower than today\'s',
      'TFSA growth and withdrawals are completely tax-free, and withdrawal room is restored the following year',
      'Unused RRSP and TFSA room carries forward indefinitely',
      'RRSP converts to a RRIF by the end of the year the client turns 71, with mandatory minimum withdrawals',
      'CPP can start anytime from 60 to 70 — each month deferred past 65 increases the benefit by 0.7%',
    ],
  },
}

function RetirementTool() {
  const K = useScChartColors()  // resolved values for SVG/recharts (var() does not resolve in attrs)
  const [region, setRegion]           = useState<RetireRegion>('us')
  const [currentAge, setCurrentAge]   = useState(35)
  const [retireAge, setRetireAge]     = useState(65)
  const [currentBal, setCurrentBal]   = useState(150000)
  const [monthlyContrib, setMonthlyContrib] = useState(1500)
  const [employerMatch, setEmployerMatch]   = useState(3)      // % of salary matched
  const [salary, setSalary]           = useState(120000)
  const [returnRate, setReturnRate]   = useState(7)
  const [inflationRate, setInflationRate] = useState(3)
  const [accountType, setAccountType] = useState('401k')

  const regionCfg = RETIRE_REGIONS[region]
  const money = (n: number) => `${regionCfg.symbol}${Math.round(n).toLocaleString('en-US')}`
  const switchRegion = (r: RetireRegion) => {
    setRegion(r)
    setAccountType(RETIRE_REGIONS[r].accounts[0]!.value)
  }

  const yearsToRetire = Math.max(0, retireAge - currentAge)
  const monthlyRate   = returnRate / 100 / 12

  const contribLimit = regionCfg.limit(accountType, currentAge)

  // Project year-by-year balances (3 scenarios)
  const project = useCallback((extraContribPct: number) => {
    const points: { age: number; base: number; withMatch: number; withMatchGrowth: number }[] = []
    let base       = currentBal
    let withMatch  = currentBal
    const annualEmployerMatch = (salary * employerMatch / 100)
    const annualContrib = monthlyContrib * 12

    for (let y = 0; y <= yearsToRetire; y++) {
      points.push({ age: currentAge + y, base, withMatch, withMatchGrowth: withMatch })
      base      = base      * (1 + returnRate / 100) + annualContrib
      withMatch = withMatch * (1 + returnRate / 100) + annualContrib + annualEmployerMatch
    }
    return points
  }, [currentAge, currentBal, monthlyContrib, returnRate, salary, employerMatch, yearsToRetire])

  const projection = project(0)
  const finalBal   = projection[projection.length - 1]?.withMatch ?? 0
  const finalBase  = projection[projection.length - 1]?.base ?? 0
  const totalContrib = monthlyContrib * 12 * yearsToRetire + currentBal
  const totalGrowth  = finalBal - totalContrib - (salary * employerMatch / 100) * yearsToRetire
  const realBal = finalBal / Math.pow(1 + inflationRate / 100, yearsToRetire)

  // 4% rule safe withdrawal
  const annualWithdrawal = finalBal * 0.04
  const monthlyIncome    = annualWithdrawal / 12

  // Check if on track (contrib limit check)
  const annualContrib = monthlyContrib * 12
  const atLimit = annualContrib >= contribLimit.amount

  return (
    <div className="space-y-5">
      <RegionPills region={region} onChange={switchRegion} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Inputs */}
        <SectionCard title="Your Profile">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <InputField label="Current Age" value={currentAge} onChange={setCurrentAge} min={18} max={80} />
              <InputField label="Retirement Age" value={retireAge} onChange={setRetireAge} min={50} max={90} />
            </div>
            <SelectField
              label="Account Type"
              value={accountType}
              onChange={v => setAccountType(v)}
              options={regionCfg.accounts}
            />
            <InputField label="Current Balance" value={currentBal} onChange={setCurrentBal} prefix={regionCfg.symbol} step={1000} hint="Total existing retirement savings" />
            <InputField label="Monthly Contribution" value={monthlyContrib} onChange={setMonthlyContrib} prefix={regionCfg.symbol} step={100}
              hint={`${contribLimit.note}: ${money(contribLimit.amount)}/yr${atLimit ? ' ✓ Maxed out' : ''}`}
            />
          </div>
        </SectionCard>

        <SectionCard title="Employer & Returns">
          <div className="space-y-3">
            <InputField label="Annual Salary" value={salary} onChange={setSalary} prefix={regionCfg.symbol} step={5000} />
            <InputField label="Employer Match" value={employerMatch} onChange={setEmployerMatch} suffix="% of salary" min={0} max={10} step={0.5}
              hint={`= ${money(salary * employerMatch / 100)}/yr free money`}
            />
            <InputField label="Expected Annual Return" value={returnRate} onChange={setReturnRate} suffix="%" min={1} max={15} step={0.5}
              hint="S&P 500 historical avg ~10%, diversified portfolio ~7%" />
            <InputField label="Inflation Rate" value={inflationRate} onChange={setInflationRate} suffix="%" min={1} max={8} step={0.1} hint="Historical avg ~3%" />
          </div>
        </SectionCard>

        {/* Results */}
        <SectionCard title="Projected Outcome">
          <div className="space-y-3">
            <StatBox label={`Balance at ${retireAge} (w/ match)`} value={money(finalBal)} accent={C.green} />
            <StatBox label="Inflation-Adjusted Value" value={money(realBal)} sub={`in today's money`} />
            <StatBox label="Monthly Income (4% Rule)" value={money(monthlyIncome)} sub="Safe withdrawal estimate" accent={C.gold} />
            <StatBox label="Without Employer Match" value={money(finalBase)} sub="Contribution-only baseline" />
          </div>
        </SectionCard>
      </div>

      {/* Chart */}
      <SectionCard title="Growth Projection">
        <div style={{ height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={projection} margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="retirementGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={K.gold}  stopOpacity={0.2} />
                  <stop offset="95%" stopColor={K.gold}  stopOpacity={0}   />
                </linearGradient>
                <linearGradient id="baseGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={K.blue}  stopOpacity={0.1} />
                  <stop offset="95%" stopColor={K.blue}  stopOpacity={0}   />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
              <XAxis dataKey="age" tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false}
                tickFormatter={v => `Age ${v}`} interval={Math.max(1, Math.floor(yearsToRetire / 6))} />
              <YAxis tickFormatter={v => `${regionCfg.symbol}${fmt(v as number / 1000, 0)}K`} tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} width={60} />
              <Tooltip
                formatter={(v: unknown, name: unknown) => [money(v as number), name === 'withMatch' ? 'With Employer Match' : 'Without Match']}
                labelFormatter={v => `Age ${v}`}
                contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }}
                labelStyle={{ color: C.textDim, fontSize: '10px' }}
                itemStyle={{ color: C.text }}
              />
              <Legend formatter={v => v === 'withMatch' ? 'With Employer Match' : 'Without Match'}
                wrapperStyle={{ fontSize: '11px', color: C.textDim }} />
              <Area type="monotone" dataKey="withMatch" stroke={K.gold}  strokeWidth={1.5} fill="url(#retirementGrad)" dot={false} name="withMatch" />
              <Area type="monotone" dataKey="base"      stroke={K.blue}  strokeWidth={1.5} fill="url(#baseGrad)"       dot={false} name="base" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center text-[10px]" style={{ color: C.textDim }}>
          <div>Years to retire: <span style={{ color: C.text, fontWeight: 700 }}>{yearsToRetire}</span></div>
          <div>Total contributions: <span style={{ color: C.text, fontWeight: 700 }}>{money(totalContrib)}</span></div>
          <div>Investment growth: <span style={{ color: C.green, fontWeight: 700 }}>{money(Math.max(0, totalGrowth))}</span></div>
        </div>
      </SectionCard>

      {/* Pro tips */}
      <SectionCard title={`Advisor Notes — ${region === 'us' ? 'California' : regionCfg.label}`}>
        <div className="space-y-2 text-xs" style={{ color: C.textDim }}>
          {regionCfg.notes.map((tip, i) => (
            <div key={i} className="flex gap-2">
              <span className="flex-shrink-0 mt-0.5" style={{ color: C.gold }}>›</span>
              <span>{tip}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// INCOME TAX CALCULATOR — US (Federal + CA) / UK / CANADA (Federal + ON)
// ═══════════════════════════════════════════════════════════════════════════════

function TaxTool() {
  const [region, setRegion] = useState<ToolRegion>('us')
  return (
    <div className="space-y-5">
      <RegionPills region={region} onChange={setRegion} />
      {region === 'us' && <TaxToolUS />}
      {region === 'uk' && <TaxToolUK />}
      {region === 'ca' && <TaxToolCanada />}
    </div>
  )
}

function TaxToolUS() {
  const K = useScChartColors()  // resolved values for SVG/recharts (var() does not resolve in attrs)
  const [gross, setGross]       = useState(200000)
  const [status, setStatus]     = useState<'single' | 'mfj' | 'hoh'>('single')
  const [contrib401k, setContrib401k] = useState(23500)
  const [hsaContrib, setHsaContrib]   = useState(4300)
  const [otherPreTax, setOtherPreTax] = useState(0)
  const [itemizedDed, setItemizedDed] = useState(0)

  const stdDed       = STANDARD_DEDUCTION[status]
  const preTaxDed    = contrib401k + hsaContrib + otherPreTax
  const agiAfterPre  = Math.max(0, gross - preTaxDed)
  const deduction    = Math.max(stdDed, itemizedDed)
  const fedTaxable   = Math.max(0, agiAfterPre - deduction)
  const caTaxable    = Math.max(0, agiAfterPre - (itemizedDed > 0 ? itemizedDed : stdDed))

  const fedTax          = calcFedTax(fedTaxable, status)
  const caTax           = calcCaTax(caTaxable, status)
  const fica            = calcFica(gross, status)
  const totalFica       = fica.ss + fica.medicare + fica.additionalMedicare
  const totalTax        = fedTax + caTax + totalFica
  const takeHome        = gross - totalTax - preTaxDed
  const effectiveFedRate = (fedTax / gross) * 100
  const effectiveTotalRate = (totalTax / gross) * 100
  const marginalFed     = getMarginalFedRate(fedTaxable, status)

  const breakdownData = [
    { name: 'Federal Income Tax', value: fedTax, color: K.red },
    { name: 'CA State Tax',       value: caTax,  color: '#F97316' },
    { name: 'Social Security',    value: fica.ss, color: K.amber },
    { name: 'Medicare',           value: fica.medicare + fica.additionalMedicare, color: '#8B5CF6' },
  ]

  const barData = [
    { category: 'Gross Income',       amount: gross },
    { category: 'Take-Home',          amount: takeHome },
    { category: 'Federal Tax',        amount: fedTax },
    { category: 'CA State Tax',       amount: caTax },
    { category: 'FICA',               amount: totalFica },
    { category: 'Pre-Tax Savings',    amount: preTaxDed },
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Inputs */}
        <SectionCard title="Income & Filing">
          <div className="space-y-3">
            <SelectField
              label="Filing Status"
              value={status}
              onChange={v => setStatus(v as 'single' | 'mfj' | 'hoh')}
              options={[
                { value: 'single', label: 'Single' },
                { value: 'mfj',    label: 'Married Filing Jointly' },
                { value: 'hoh',    label: 'Head of Household' },
              ]}
            />
            <InputField label="Gross Annual Income" value={gross} onChange={setGross} prefix="$" step={5000} />
            <InputField label="401(k) / 403(b) Contribution" value={contrib401k} onChange={setContrib401k} prefix="$" step={500}
              hint={`2025 limit: $23,500 (under 50) / $31,000 (50+)`} />
            <InputField label="HSA Contribution" value={hsaContrib} onChange={setHsaContrib} prefix="$" step={100}
              hint="2025: $4,300 (self) / $8,550 (family)" />
            <InputField label="Other Pre-Tax Deductions" value={otherPreTax} onChange={setOtherPreTax} prefix="$" step={500}
              hint="FSA, transit benefits, etc." />
            <InputField label="Itemized Deductions" value={itemizedDed} onChange={setItemizedDed} prefix="$" step={1000}
              hint={`Standard deduction: ${fmtUSD(stdDed)} — use whichever is higher`} />
          </div>
        </SectionCard>

        {/* Results */}
        <SectionCard title="Tax Breakdown — 2025">
          <div className="space-y-2">
            {[
              { label: 'Gross Income',              val: fmtUSD(gross),      color: C.text },
              { label: 'Pre-Tax Reductions',        val: `– ${fmtUSD(preTaxDed)}`, color: C.green },
              { label: 'Adjusted Gross Income',     val: fmtUSD(agiAfterPre), color: C.text },
              { label: 'Deductions Used',           val: `– ${fmtUSD(deduction)}`, color: C.green },
              { label: 'Fed Taxable Income',        val: fmtUSD(fedTaxable),  color: C.text },
              null,
              { label: 'Federal Income Tax',        val: fmtUSD(fedTax),     color: C.red },
              { label: 'CA State Income Tax',       val: fmtUSD(caTax),      color: '#F97316' },
              { label: 'Social Security (6.2%)',    val: fmtUSD(fica.ss),    color: C.amber },
              { label: 'Medicare (1.45%)',          val: fmtUSD(fica.medicare), color: '#8B5CF6' },
              fica.additionalMedicare > 0
                ? { label: 'Add\'l Medicare (0.9%)', val: fmtUSD(fica.additionalMedicare), color: '#8B5CF6' }
                : null,
              null,
              { label: 'Total Tax Burden',         val: fmtUSD(totalTax),   color: C.red },
              { label: 'Net Take-Home',            val: fmtUSD(takeHome),   color: C.green },
            ].filter(Boolean).map((row, i) =>
              row === null
                ? <div key={i} className="h-px my-1" style={{ background: C.borderDim }} />
                : (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span style={{ color: C.textDim }}>{(row as { label: string }).label}</span>
                    <span className="font-semibold tabular-nums" style={{ color: (row as { color: string }).color }}>
                      {(row as { val: string }).val}
                    </span>
                  </div>
                )
            )}
          </div>
        </SectionCard>

        {/* Rate summary */}
        <SectionCard title="Effective Rates">
          <div className="space-y-3">
            <StatBox label="Effective Federal Rate" value={fmtPct(effectiveFedRate)} />
            <StatBox label="Marginal Federal Rate"  value={fmtPct(marginalFed)}     accent={C.amber} />
            <StatBox label="CA Marginal Rate (est.)" value={fmtPct(gross > 360659 ? 9.3 : 8.0)} accent="#F97316" />
            <StatBox label="Total Effective Rate"   value={fmtPct(effectiveTotalRate)} accent={C.red} />
            <StatBox label="Annual Take-Home"       value={fmtUSD(takeHome)}         accent={C.green} />
            <StatBox label="Monthly Take-Home"      value={fmtUSD(takeHome / 12)}    sub="after all taxes" />
          </div>
        </SectionCard>
      </div>

      {/* Chart */}
      <SectionCard title="Visual Breakdown">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <p className="text-[10px] uppercase tracking-widest font-bold mb-3" style={{ color: C.goldDim }}>Tax Components</p>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={breakdownData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} innerRadius={50}>
                    {breakdownData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(v: unknown) => fmtUSD(v as number)}
                    contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '10px', color: C.textDim }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest font-bold mb-3" style={{ color: C.goldDim }}>Income Allocation</p>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} layout="vertical" margin={{ left: 0, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" horizontal={false} />
                  <XAxis type="number" tickFormatter={v => `$${fmt(v as number / 1000, 0)}K`} tick={{ fontSize: 9, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="category" tick={{ fontSize: 9, fill: 'rgba(148,163,184,0.55)' }} axisLine={false} tickLine={false} width={90} />
                  <Tooltip formatter={(v: unknown) => fmtUSD(v as number)}
                    contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                  <Bar dataKey="amount" fill={K.goldFaint} stroke={K.gold} strokeWidth={0.5} radius={[0, 4, 4, 0]}>
                    {barData.map((d, i) => (
                      <Cell key={i} fill={
                        d.category === 'Take-Home'     ? K.green
                        : d.category === 'Gross Income' ? K.gold
                        : d.category === 'Pre-Tax Savings' ? K.blue
                        : d.category.includes('Tax')   ? K.red
                        : K.amber
                      } />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="CA Tax Planning Tips">
        <div className="space-y-2 text-xs" style={{ color: C.textDim }}>
          {[
            'California has no 0% capital gains rate — ALL capital gains are taxed as ordinary income at CA rates',
            'Max 401(k) contributions reduce your California AGI dollar-for-dollar — primary CA tax reduction strategy',
            'Roth IRA contributions: no CA deduction now, but CA-tax-free withdrawals in retirement',
            `Mental Health Services Tax: 1% surcharge on all income above $1M — effective top CA rate is 13.3%`,
            'Mortgage interest deduction is available in CA but capped differently than federal — consult CPA for itemizing',
            'Backdoor Roth IRA: no income limits for Roth conversions — valuable for high-income CA earners',
          ].map((tip, i) => (
            <div key={i} className="flex gap-2">
              <span className="flex-shrink-0 mt-0.5" style={{ color: C.gold }}>›</span>
              <span>{tip}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

function TaxToolUK() {
  const K = useScChartColors()  // resolved values for SVG/recharts (var() does not resolve in attrs)
  const [gross, setGross]       = useState(120000)
  const [pension, setPension]   = useState(8000)
  const [otherDed, setOtherDed] = useState(0)

  const adjNet     = Math.max(0, gross - pension - otherDed)
  const pa         = ukPersonalAllowance(adjNet)
  const taxable    = Math.max(0, adjNet - pa)
  const it         = calcUkIncomeTax(taxable)
  const ni         = calcUkNI(gross)
  const totalTax   = it.tax + ni
  const takeHome   = gross - totalTax - pension - otherDed
  const effRate    = gross > 0 ? (totalTax / gross) * 100 : 0
  const marginal   = numericMarginal(g => {
    const an = Math.max(0, g - pension - otherDed)
    const tx = Math.max(0, an - ukPersonalAllowance(an))
    return calcUkIncomeTax(tx).tax + calcUkNI(g)
  }, gross)
  const fmtGBP = (n: number) => '£' + fmt(n)

  const breakdownData = [
    { name: 'Basic Rate (20%)',      value: it.basic,      color: K.amber },
    { name: 'Higher Rate (40%)',     value: it.higher,     color: K.red },
    { name: 'Additional Rate (45%)', value: it.additional, color: '#F97316' },
    { name: 'National Insurance',    value: ni,            color: '#8B5CF6' },
  ].filter(d => d.value > 0)

  const barData = [
    { category: 'Gross Income',    amount: gross },
    { category: 'Take-Home',       amount: takeHome },
    { category: 'Income Tax',      amount: it.tax },
    { category: 'National Ins.',   amount: ni },
    { category: 'Pension',         amount: pension },
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <SectionCard title="Income & Deductions">
          <div className="space-y-3">
            <InputField label="Gross Annual Income" value={gross} onChange={setGross} prefix="£" step={5000} />
            <InputField label="Pension Contribution" value={pension} onChange={setPension} prefix="£" step={500}
              hint="Annual allowance: £60,000 — contributions reduce taxable income" />
            <InputField label="Other Deductions" value={otherDed} onChange={setOtherDed} prefix="£" step={500}
              hint="Gift Aid, salary sacrifice benefits, etc." />
            <div className="rounded-xl p-3" style={{ background: pa < UK_PA ? 'rgba(239,68,68,0.06)' : 'rgba(34,197,94,0.06)', border: `1px solid ${pa < UK_PA ? 'rgba(239,68,68,0.15)' : 'rgba(34,197,94,0.15)'}` }}>
              <p className="text-xs font-bold" style={{ color: pa < UK_PA ? C.red : C.green }}>
                Personal Allowance: {fmtGBP(pa)}
              </p>
              <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>
                {pa === 0 ? 'Fully tapered away — income above £125,140'
                  : pa < UK_PA ? 'Tapered: £1 lost per £2 of income above £100,000 — effective 60% marginal zone'
                  : 'Full allowance — tax-free on first £12,570'}
              </p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Tax Breakdown — 2025/26">
          <div className="space-y-2">
            {[
              { label: 'Gross Income',          val: fmtGBP(gross),    color: C.text },
              { label: 'Pension + Deductions',  val: `– ${fmtGBP(pension + otherDed)}`, color: C.green },
              { label: 'Personal Allowance',    val: `– ${fmtGBP(pa)}`, color: C.green },
              { label: 'Taxable Income',        val: fmtGBP(taxable),  color: C.text },
              null,
              { label: 'Basic Rate (20%)',      val: fmtGBP(it.basic), color: C.amber },
              it.higher > 0     ? { label: 'Higher Rate (40%)',      val: fmtGBP(it.higher),     color: C.red } : null,
              it.additional > 0 ? { label: 'Additional Rate (45%)',  val: fmtGBP(it.additional), color: '#F97316' } : null,
              { label: 'National Insurance',    val: fmtGBP(ni),       color: '#8B5CF6' },
              null,
              { label: 'Total Tax Burden',      val: fmtGBP(totalTax), color: C.red },
              { label: 'Net Take-Home',         val: fmtGBP(takeHome), color: C.green },
            ].filter(Boolean).map((row, i) =>
              row === null
                ? <div key={i} className="h-px my-1" style={{ background: C.borderDim }} />
                : (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span style={{ color: C.textDim }}>{(row as { label: string }).label}</span>
                    <span className="font-semibold tabular-nums" style={{ color: (row as { color: string }).color }}>
                      {(row as { val: string }).val}
                    </span>
                  </div>
                )
            )}
          </div>
        </SectionCard>

        <SectionCard title="Effective Rates">
          <div className="space-y-3">
            <StatBox label="Effective Total Rate" value={fmtPct(effRate)} accent={C.red} />
            <StatBox label="Marginal Rate (incl. NI)" value={fmtPct(marginal)} accent={C.amber}
              sub={adjNet > 100000 && adjNet < 125140 ? '60% trap: allowance taper zone' : undefined} />
            <StatBox label="Annual Take-Home"  value={fmtGBP(takeHome)} accent={C.green} />
            <StatBox label="Monthly Take-Home" value={fmtGBP(takeHome / 12)} sub="after tax and NI" />
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Visual Breakdown">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <p className="text-[10px] uppercase tracking-widest font-bold mb-3" style={{ color: C.goldDim }}>Tax Components</p>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={breakdownData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} innerRadius={50}>
                    {breakdownData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(v: unknown) => fmtGBP(v as number)}
                    contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '10px', color: C.textDim }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest font-bold mb-3" style={{ color: C.goldDim }}>Income Allocation</p>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} layout="vertical" margin={{ left: 0, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" horizontal={false} />
                  <XAxis type="number" tickFormatter={v => `£${fmt(v as number / 1000, 0)}K`} tick={{ fontSize: 9, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="category" tick={{ fontSize: 9, fill: 'rgba(148,163,184,0.55)' }} axisLine={false} tickLine={false} width={90} />
                  <Tooltip formatter={(v: unknown) => fmtGBP(v as number)}
                    contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                  <Bar dataKey="amount" fill={K.goldFaint} stroke={K.gold} strokeWidth={0.5} radius={[0, 4, 4, 0]}>
                    {barData.map((d, i) => (
                      <Cell key={i} fill={
                        d.category === 'Take-Home'     ? K.green
                        : d.category === 'Gross Income' ? K.gold
                        : d.category === 'Pension'      ? K.blue
                        : K.red
                      } />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="UK Tax Planning Tips">
        <div className="space-y-2 text-xs" style={{ color: C.textDim }}>
          {[
            'The £100K–£125,140 zone carries a 60% effective marginal rate (allowance taper) — pension contributions are the standard escape',
            'Pension contributions get relief at the marginal rate; higher and additional-rate payers reclaim the extra via self-assessment',
            'ISA allowance (£20,000/yr) shelters growth and income entirely — no UK tax inside the wrapper',
            'Salary sacrifice for pension also saves the 8% employee NI on the sacrificed amount',
            'Dividend allowance is only £500 — company directors should model salary/dividend split carefully',
            'Scottish taxpayers face different bands and rates — this calculator uses England, Wales & NI rates',
          ].map((tip, i) => (
            <div key={i} className="flex gap-2">
              <span className="flex-shrink-0 mt-0.5" style={{ color: C.gold }}>›</span>
              <span>{tip}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

function TaxToolCanada() {
  const K = useScChartColors()  // resolved values for SVG/recharts (var() does not resolve in attrs)
  const [gross, setGross]       = useState(150000)
  const [rrsp, setRrsp]         = useState(15000)
  const [otherDed, setOtherDed] = useState(0)

  const taxable   = Math.max(0, gross - rrsp - otherDed)
  const fedTax    = calcCanFedTax(taxable)
  const onTax     = calcCanOnTax(taxable)
  const payroll   = calcCanPayroll(gross)
  const totalTax  = fedTax + onTax + payroll.cpp + payroll.ei
  const takeHome  = gross - totalTax - rrsp - otherDed
  const effRate   = gross > 0 ? (totalTax / gross) * 100 : 0
  const marginal  = numericMarginal(g => {
    const tx = Math.max(0, g - rrsp - otherDed)
    return calcCanFedTax(tx) + calcCanOnTax(tx)
  }, gross)
  const rrspLimit = Math.min(gross * 0.18, 32490)
  const fmtCAD = (n: number) => '$' + fmt(n)

  const breakdownData = [
    { name: 'Federal Tax', value: fedTax,     color: K.red },
    { name: 'Ontario Tax', value: onTax,      color: '#F97316' },
    { name: 'CPP',         value: payroll.cpp, color: K.amber },
    { name: 'EI',          value: payroll.ei,  color: '#8B5CF6' },
  ].filter(d => d.value > 0)

  const barData = [
    { category: 'Gross Income', amount: gross },
    { category: 'Take-Home',    amount: takeHome },
    { category: 'Federal Tax',  amount: fedTax },
    { category: 'Ontario Tax',  amount: onTax },
    { category: 'CPP + EI',     amount: payroll.cpp + payroll.ei },
    { category: 'RRSP',         amount: rrsp },
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <SectionCard title="Income & Deductions">
          <div className="space-y-3">
            <InputField label="Gross Annual Income" value={gross} onChange={setGross} prefix="$" step={5000} />
            <InputField label="RRSP Contribution" value={rrsp} onChange={setRrsp} prefix="$" step={500}
              hint={`2025 room: 18% of income, max $32,490 (yours: ${fmtCAD(rrspLimit)})`} />
            <InputField label="Other Deductions" value={otherDed} onChange={setOtherDed} prefix="$" step={500}
              hint="Union dues, childcare, FHSA contributions, etc." />
            <div className="rounded-xl p-3" style={{ background: 'rgba(201,168,76,0.06)', border: `1px solid ${C.border}` }}>
              <p className="text-xs font-bold" style={{ color: C.gold }}>Province: Ontario</p>
              <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>
                Provincial tax uses Ontario brackets and surtax — other provinces differ
              </p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Tax Breakdown — 2025">
          <div className="space-y-2">
            {[
              { label: 'Gross Income',          val: fmtCAD(gross),   color: C.text },
              { label: 'RRSP + Deductions',     val: `– ${fmtCAD(rrsp + otherDed)}`, color: C.green },
              { label: 'Taxable Income',        val: fmtCAD(taxable), color: C.text },
              null,
              { label: 'Federal Tax (after BPA)', val: fmtCAD(fedTax), color: C.red },
              { label: 'Ontario Tax + Surtax',  val: fmtCAD(onTax),   color: '#F97316' },
              { label: 'CPP (5.95% + CPP2)',    val: fmtCAD(payroll.cpp), color: C.amber },
              { label: 'EI (1.64%)',            val: fmtCAD(payroll.ei),  color: '#8B5CF6' },
              null,
              { label: 'Total Tax Burden',      val: fmtCAD(totalTax), color: C.red },
              { label: 'Net Take-Home',         val: fmtCAD(takeHome), color: C.green },
            ].filter(Boolean).map((row, i) =>
              row === null
                ? <div key={i} className="h-px my-1" style={{ background: C.borderDim }} />
                : (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span style={{ color: C.textDim }}>{(row as { label: string }).label}</span>
                    <span className="font-semibold tabular-nums" style={{ color: (row as { color: string }).color }}>
                      {(row as { val: string }).val}
                    </span>
                  </div>
                )
            )}
          </div>
        </SectionCard>

        <SectionCard title="Effective Rates">
          <div className="space-y-3">
            <StatBox label="Effective Total Rate" value={fmtPct(effRate)} accent={C.red} />
            <StatBox label="Marginal Rate (Fed + ON)" value={fmtPct(marginal)} accent={C.amber} />
            <StatBox label="Annual Take-Home"  value={fmtCAD(takeHome)} accent={C.green} />
            <StatBox label="Monthly Take-Home" value={fmtCAD(takeHome / 12)} sub="after all taxes" />
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Visual Breakdown">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <p className="text-[10px] uppercase tracking-widest font-bold mb-3" style={{ color: C.goldDim }}>Tax Components</p>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={breakdownData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} innerRadius={50}>
                    {breakdownData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(v: unknown) => fmtCAD(v as number)}
                    contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                  <Legend wrapperStyle={{ fontSize: '10px', color: C.textDim }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest font-bold mb-3" style={{ color: C.goldDim }}>Income Allocation</p>
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} layout="vertical" margin={{ left: 0, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" horizontal={false} />
                  <XAxis type="number" tickFormatter={v => `$${fmt(v as number / 1000, 0)}K`} tick={{ fontSize: 9, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="category" tick={{ fontSize: 9, fill: 'rgba(148,163,184,0.55)' }} axisLine={false} tickLine={false} width={90} />
                  <Tooltip formatter={(v: unknown) => fmtCAD(v as number)}
                    contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                  <Bar dataKey="amount" fill={K.goldFaint} stroke={K.gold} strokeWidth={0.5} radius={[0, 4, 4, 0]}>
                    {barData.map((d, i) => (
                      <Cell key={i} fill={
                        d.category === 'Take-Home'     ? K.green
                        : d.category === 'Gross Income' ? K.gold
                        : d.category === 'RRSP'         ? K.blue
                        : d.category.includes('Tax')   ? K.red
                        : K.amber
                      } />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Canada Tax Planning Tips">
        <div className="space-y-2 text-xs" style={{ color: C.textDim }}>
          {[
            'RRSP contributions reduce taxable income dollar-for-dollar — the primary above-the-line deduction for employees',
            'TFSA contributions are NOT deductible, but all growth and withdrawals are tax-free ($7,000 room for 2025)',
            'FHSA combines both: deductible going in AND tax-free coming out for a first home (up to $8,000/yr)',
            'The Ontario surtax (20% + 36%) kicks in well before the top bracket — high earners face it from roughly $86K of income',
            'Lowest federal rate for 2025 is 14.5% — a blended rate after the July 1, 2025 cut from 15% to 14%',
            'Capital gains and eligible dividends get preferential treatment — see the Capital Gains tab for the 50% inclusion rate',
          ].map((tip, i) => (
            <div key={i} className="flex gap-2">
              <span className="flex-shrink-0 mt-0.5" style={{ color: C.gold }}>›</span>
              <span>{tip}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// CAPITAL GAINS CALCULATOR — US / UK / CANADA
// ═══════════════════════════════════════════════════════════════════════════════

function CapGainsTool() {
  const [region, setRegion] = useState<ToolRegion>('us')
  return (
    <div className="space-y-5">
      <RegionPills region={region} onChange={setRegion} />
      {region === 'us' && <CapGainsUS />}
      {region === 'uk' && <CapGainsUK />}
      {region === 'ca' && <CapGainsCanada />}
    </div>
  )
}

function CapGainsUS() {
  const K = useScChartColors()  // resolved values for SVG/recharts (var() does not resolve in attrs)
  const [purchasePrice, setPurchasePrice] = useState(50000)
  const [salePrice, setSalePrice]         = useState(120000)
  const [holdingYears, setHoldingYears]   = useState(3)
  const [income, setIncome]               = useState(200000)
  const [filingStatus, setFilingStatus]   = useState<'single' | 'mfj' | 'hoh'>('single')
  const [costBasis, setCostBasis]         = useState(0)  // additional basis adjustments

  const gain        = salePrice - purchasePrice - costBasis
  const isLongTerm  = holdingYears >= 1
  const isShortTerm = !isLongTerm

  // Federal LT capital gains rates (2025)
  const ltCgRates = {
    single: [
      { max: 48350,  rate: 0 },
      { max: 533400, rate: 0.15 },
      { max: Infinity, rate: 0.20 },
    ],
    mfj: [
      { max: 96700,  rate: 0 },
      { max: 600050, rate: 0.15 },
      { max: Infinity, rate: 0.20 },
    ],
    hoh: [
      { max: 64750,  rate: 0 },
      { max: 566700, rate: 0.15 },
      { max: Infinity, rate: 0.20 },
    ],
  }

  const totalIncomeWithGain = income + gain
  const brackets = ltCgRates[filingStatus]
  let fedRate = 0
  for (const b of brackets) {
    if (totalIncomeWithGain > b.max) continue
    fedRate = b.rate
    break
  }
  if (fedRate === 0 && totalIncomeWithGain > (brackets[brackets.length - 1]?.max ?? 0)) fedRate = 0.20

  // Short-term gains taxed as ordinary income
  const fedTaxIfST   = calcFedTax(income + gain, filingStatus) - calcFedTax(income, filingStatus)
  const fedTaxIfLT   = isLongTerm ? gain * fedRate : fedTaxIfST
  const fedTax       = isLongTerm ? fedTaxIfLT : fedTaxIfST

  // California: ALL capital gains (short and long term) taxed as ordinary income
  const caTax        = calcCaTax(income + gain, filingStatus) - calcCaTax(income, filingStatus)

  // NIIT (Net Investment Income Tax) 3.8% for high earners
  const niitThreshold = filingStatus === 'mfj' ? 250000 : 200000
  const niit = income >= niitThreshold ? gain * 0.038 : 0

  const totalFederal = fedTax + niit
  const totalTax     = totalFederal + caTax
  const netProceeds  = gain - totalTax
  const totalRate    = gain > 0 ? (totalTax / gain) * 100 : 0

  const chartData = [
    { name: 'Net Proceeds',   value: Math.max(0, netProceeds), color: K.green },
    { name: 'Federal Tax',    value: Math.max(0, fedTax),      color: K.red },
    { name: 'CA State Tax',   value: Math.max(0, caTax),       color: '#F97316' },
    { name: 'NIIT (3.8%)',    value: Math.max(0, niit),        color: '#8B5CF6' },
  ].filter(d => d.value > 0)

  const stVsLtData = [
    {
      scenario: 'Short-Term\n(< 1 year)',
      fedTax: calcFedTax(income + gain, filingStatus) - calcFedTax(income, filingStatus),
      caTax,
      niit: income >= niitThreshold ? gain * 0.038 : 0,
    },
    {
      scenario: 'Long-Term\n(≥ 1 year)',
      fedTax: gain * fedRate,
      caTax,
      niit: income >= niitThreshold ? gain * 0.038 : 0,
    },
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Inputs */}
        <SectionCard title="Investment Details">
          <div className="space-y-3">
            <InputField label="Purchase Price (Cost Basis)" value={purchasePrice} onChange={setPurchasePrice} prefix="$" step={1000} />
            <InputField label="Sale Price" value={salePrice} onChange={setSalePrice} prefix="$" step={1000} />
            <InputField label="Additional Basis Adjustments" value={costBasis} onChange={setCostBasis} prefix="$" step={100}
              hint="Reinvested dividends, capital improvements, etc." />
            <InputField label="Holding Period" value={holdingYears} onChange={setHoldingYears} suffix="years" min={0} max={50} step={0.5} />
            <div className="rounded-xl p-3" style={{ background: isLongTerm ? 'rgba(34,197,94,0.06)' : 'rgba(239,68,68,0.06)', border: `1px solid ${isLongTerm ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)'}` }}>
              <p className="text-xs font-bold" style={{ color: isLongTerm ? C.green : C.red }}>
                {isLongTerm ? '✓ Long-Term Gain' : '⚠ Short-Term Gain'}
              </p>
              <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>
                {isLongTerm ? 'Qualifies for preferential federal rates' : 'Taxed as ordinary income — consider holding past 1 year'}
              </p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Your Tax Situation">
          <div className="space-y-3">
            <SelectField
              label="Filing Status"
              value={filingStatus}
              onChange={v => setFilingStatus(v as 'single' | 'mfj' | 'hoh')}
              options={[
                { value: 'single', label: 'Single' },
                { value: 'mfj',    label: 'Married Filing Jointly' },
                { value: 'hoh',    label: 'Head of Household' },
              ]}
            />
            <InputField label="Other Ordinary Income" value={income} onChange={setIncome} prefix="$" step={5000}
              hint="W-2, business income, etc. (affects LT capital gains bracket)" />
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Capital Gain / Loss</span>
                <span className="font-bold tabular-nums" style={{ color: gain >= 0 ? C.green : C.red }}>{gain >= 0 ? '+' : ''}{fmtUSD(gain)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Fed LT Rate (if held)</span>
                <span className="font-bold" style={{ color: C.text }}>{fmtPct(fedRate * 100)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>CA Rate (all gains)</span>
                <span className="font-bold" style={{ color: '#F97316' }}>Ordinary (up to 13.3%)</span>
              </div>
              {niit > 0 && (
                <div className="flex justify-between text-xs">
                  <span style={{ color: C.textDim }}>NIIT (3.8%)</span>
                  <span className="font-bold" style={{ color: '#8B5CF6' }}>Applies</span>
                </div>
              )}
            </div>
          </div>
        </SectionCard>

        {/* Results */}
        <SectionCard title={`Tax Due — ${isLongTerm ? 'Long-Term' : 'Short-Term'}`}>
          <div className="space-y-2">
            <StatBox label="Total Capital Gain" value={fmtUSD(gain)} accent={gain >= 0 ? C.green : C.red} />
            <StatBox label="Federal Tax" value={fmtUSD(fedTax)} accent={C.red} />
            <StatBox label="CA State Tax" value={fmtUSD(caTax)} accent="#F97316" />
            {niit > 0 && <StatBox label="NIIT (3.8%)" value={fmtUSD(niit)} accent="#8B5CF6" />}
            <StatBox label="Total Tax" value={fmtUSD(totalTax)} sub={`${fmtPct(totalRate)} effective rate`} accent={C.red} />
            <StatBox label="Net After-Tax Proceeds" value={fmtUSD(netProceeds)} accent={C.green} />
          </div>
        </SectionCard>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <SectionCard title="Proceeds Breakdown">
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={chartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} innerRadius={50}>
                  {chartData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(v: unknown) => fmtUSD(v as number)}
                  contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '10px', color: C.textDim }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="Short-Term vs Long-Term Comparison">
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stVsLtData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
                <XAxis dataKey="scenario" tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={v => `$${fmt(v as number / 1000, 0)}K`} tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} width={55} />
                <Tooltip formatter={(v: unknown, name: unknown) => [fmtUSD(v as number), name as string]}
                  contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '10px', color: C.textDim }} />
                <Bar dataKey="fedTax" name="Federal Tax" fill={K.red}     stackId="a" />
                <Bar dataKey="caTax"  name="CA State Tax" fill="#F97316"  stackId="a" />
                <Bar dataKey="niit"   name="NIIT"         fill="#8B5CF6"  stackId="a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10px] text-center" style={{ color: C.textDim }}>
            CA taxes both ST and LT gains as ordinary income — federal LT rates make the difference
          </p>
        </SectionCard>
      </div>

      <SectionCard title="California Capital Gains — Key Facts">
        <div className="space-y-2 text-xs" style={{ color: C.textDim }}>
          {[
            'California is one of only 3 states that taxes capital gains the same as ordinary income — no preferential rate',
            'High-income CA earners can face a combined federal + state + NIIT rate of 23.8% + 13.3% = 37.1% on LT gains',
            'Tax-loss harvesting is highly effective in CA — losses offset both federal and CA ordinary income',
            'Opportunity Zone investments: CA does NOT conform to federal OZ tax incentives — limited CA benefit',
            'Installment sales: spread gain recognition over multiple years to manage CA brackets',
            'Primary residence exclusion: $250K single / $500K MFJ — APPLIES in California',
          ].map((tip, i) => (
            <div key={i} className="flex gap-2">
              <span className="flex-shrink-0 mt-0.5" style={{ color: C.gold }}>›</span>
              <span>{tip}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

function CapGainsUK() {
  const K = useScChartColors()  // resolved values for SVG/recharts (var() does not resolve in attrs)
  const [purchasePrice, setPurchasePrice] = useState(50000)
  const [salePrice, setSalePrice]         = useState(120000)
  const [costBasis, setCostBasis]         = useState(0)
  const [income, setIncome]               = useState(80000)

  const gain        = salePrice - purchasePrice - costBasis
  const exemptUsed  = Math.min(Math.max(0, gain), UK_CGT_EXEMPT)
  const taxableGain = Math.max(0, gain - UK_CGT_EXEMPT)

  // Gains stack on top of taxable income: 18% within the basic band, 24% above
  const pa             = ukPersonalAllowance(income)
  const taxableIncome  = Math.max(0, income - pa)
  const basicRemaining = Math.max(0, UK_BASIC_BAND - taxableIncome)
  const at18           = Math.min(taxableGain, basicRemaining)
  const at24           = taxableGain - at18
  const tax            = at18 * 0.18 + at24 * 0.24
  const netProceeds    = gain - tax
  const effRate        = gain > 0 ? (tax / gain) * 100 : 0
  const fmtGBP = (n: number) => '£' + fmt(n)

  const chartData = [
    { name: 'Net Proceeds',  value: Math.max(0, netProceeds), color: K.green },
    { name: 'CGT at 18%',    value: at18 * 0.18,              color: K.amber },
    { name: 'CGT at 24%',    value: at24 * 0.24,              color: K.red },
  ].filter(d => d.value > 0)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <SectionCard title="Investment Details">
          <div className="space-y-3">
            <InputField label="Purchase Price (Cost Basis)" value={purchasePrice} onChange={setPurchasePrice} prefix="£" step={1000} />
            <InputField label="Sale Price" value={salePrice} onChange={setSalePrice} prefix="£" step={1000} />
            <InputField label="Additional Basis Adjustments" value={costBasis} onChange={setCostBasis} prefix="£" step={100}
              hint="Acquisition costs, improvement costs, selling fees" />
            <div className="rounded-xl p-3" style={{ background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.15)' }}>
              <p className="text-xs font-bold" style={{ color: C.green }}>Annual Exempt Amount: {fmtGBP(UK_CGT_EXEMPT)}</p>
              <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>
                First £3,000 of gains each tax year is CGT-free — no holding-period distinction in the UK
              </p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Your Tax Situation">
          <div className="space-y-3">
            <InputField label="Taxable Income (Salary etc.)" value={income} onChange={setIncome} prefix="£" step={5000}
              hint="Determines how much of the gain falls in the 18% basic band" />
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Capital Gain / Loss</span>
                <span className="font-bold tabular-nums" style={{ color: gain >= 0 ? C.green : C.red }}>{gain >= 0 ? '+' : ''}{fmtGBP(gain)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Exempt Amount Used</span>
                <span className="font-bold tabular-nums" style={{ color: C.green }}>{fmtGBP(exemptUsed)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Taxed at 18%</span>
                <span className="font-bold tabular-nums" style={{ color: C.amber }}>{fmtGBP(at18)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Taxed at 24%</span>
                <span className="font-bold tabular-nums" style={{ color: C.red }}>{fmtGBP(at24)}</span>
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Tax Due — 2025/26">
          <div className="space-y-2">
            <StatBox label="Total Capital Gain" value={fmtGBP(gain)} accent={gain >= 0 ? C.green : C.red} />
            <StatBox label="Taxable After Exemption" value={fmtGBP(taxableGain)} />
            <StatBox label="Capital Gains Tax" value={fmtGBP(tax)} sub={`${fmtPct(effRate)} effective rate`} accent={C.red} />
            <StatBox label="Net After-Tax Proceeds" value={fmtGBP(netProceeds)} accent={C.green} />
          </div>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <SectionCard title="Proceeds Breakdown">
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={chartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} innerRadius={50}>
                  {chartData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(v: unknown) => fmtGBP(v as number)}
                  contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '10px', color: C.textDim }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="UK Capital Gains — Key Facts">
          <div className="space-y-2 text-xs" style={{ color: C.textDim }}>
            {[
              'CGT rates are 18% (basic-rate band) and 24% (above) for all assets since October 2024',
              'No long-term vs short-term distinction — holding period does not change the rate',
              'Assets held inside an ISA or pension are entirely exempt from CGT',
              'Private Residence Relief: your main home is normally fully exempt',
              '"Bed and ISA": sell and rebuy inside an ISA to shelter future gains — the 30-day rule blocks plain rebuying',
              'Spousal transfers are CGT-free — couples can use both £3,000 exempt amounts and lower bands',
            ].map((tip, i) => (
              <div key={i} className="flex gap-2">
                <span className="flex-shrink-0 mt-0.5" style={{ color: C.gold }}>›</span>
                <span>{tip}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

function CapGainsCanada() {
  const K = useScChartColors()  // resolved values for SVG/recharts (var() does not resolve in attrs)
  const [purchasePrice, setPurchasePrice] = useState(50000)
  const [salePrice, setSalePrice]         = useState(120000)
  const [costBasis, setCostBasis]         = useState(0)
  const [income, setIncome]               = useState(120000)

  const gain        = salePrice - purchasePrice - costBasis
  const taxableGain = Math.max(0, gain) * 0.5   // 50% inclusion rate
  const totalTaxAt  = (inc: number) => calcCanFedTax(inc) + calcCanOnTax(inc)
  const tax         = Math.max(0, totalTaxAt(income + taxableGain) - totalTaxAt(income))
  const netProceeds = gain - tax
  const effRate     = gain > 0 ? (tax / gain) * 100 : 0
  const marginalOnGain = gain > 0 ? (tax / taxableGain) * 100 : 0
  const fmtCAD = (n: number) => '$' + fmt(n)

  const chartData = [
    { name: 'Net Proceeds',     value: Math.max(0, netProceeds), color: K.green },
    { name: 'Tax (Fed + ON)',   value: Math.max(0, tax),         color: K.red },
  ].filter(d => d.value > 0)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <SectionCard title="Investment Details">
          <div className="space-y-3">
            <InputField label="Purchase Price (Adjusted Cost Base)" value={purchasePrice} onChange={setPurchasePrice} prefix="$" step={1000} />
            <InputField label="Sale Price" value={salePrice} onChange={setSalePrice} prefix="$" step={1000} />
            <InputField label="Additional Basis Adjustments" value={costBasis} onChange={setCostBasis} prefix="$" step={100}
              hint="Commissions, reinvested distributions, improvement costs" />
            <div className="rounded-xl p-3" style={{ background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.15)' }}>
              <p className="text-xs font-bold" style={{ color: C.green }}>50% Inclusion Rate</p>
              <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>
                Only half the gain is added to taxable income — the proposed 2/3 increase was cancelled
              </p>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Your Tax Situation">
          <div className="space-y-3">
            <InputField label="Other Taxable Income" value={income} onChange={setIncome} prefix="$" step={5000}
              hint="Determines the marginal rate applied to the included half" />
            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Capital Gain / Loss</span>
                <span className="font-bold tabular-nums" style={{ color: gain >= 0 ? C.green : C.red }}>{gain >= 0 ? '+' : ''}{fmtCAD(gain)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Taxable Portion (50%)</span>
                <span className="font-bold tabular-nums" style={{ color: C.amber }}>{fmtCAD(taxableGain)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: C.textDim }}>Marginal Rate on Included Half</span>
                <span className="font-bold tabular-nums" style={{ color: C.text }}>{fmtPct(marginalOnGain)}</span>
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Tax Due — 2025">
          <div className="space-y-2">
            <StatBox label="Total Capital Gain" value={fmtCAD(gain)} accent={gain >= 0 ? C.green : C.red} />
            <StatBox label="Taxable Portion" value={fmtCAD(taxableGain)} sub="50% inclusion" />
            <StatBox label="Tax (Federal + Ontario)" value={fmtCAD(tax)} sub={`${fmtPct(effRate)} of the full gain`} accent={C.red} />
            <StatBox label="Net After-Tax Proceeds" value={fmtCAD(netProceeds)} accent={C.green} />
          </div>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <SectionCard title="Proceeds Breakdown">
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={chartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} innerRadius={50}>
                  {chartData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(v: unknown) => fmtCAD(v as number)}
                  contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '10px', color: C.textDim }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="Canada Capital Gains — Key Facts">
          <div className="space-y-2 text-xs" style={{ color: C.textDim }}>
            {[
              'Only 50% of a capital gain is taxable — the effective top rate in Ontario is roughly 26.8% of the full gain',
              'No long-term vs short-term distinction — holding period does not change the rate',
              'Principal residence exemption: gains on a designated principal residence are fully tax-free',
              'Gains inside a TFSA, RRSP, or FHSA are not taxed (RRSP withdrawals are taxed as income later)',
              'Superficial loss rule: losses are denied if you rebuy the same security within 30 days',
              'Capital losses offset capital gains only, but carry back 3 years and forward indefinitely',
            ].map((tip, i) => (
              <div key={i} className="flex gap-2">
                <span className="flex-shrink-0 mt-0.5" style={{ color: C.gold }}>›</span>
                <span>{tip}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// SOCIAL SECURITY OPTIMIZER
// ═══════════════════════════════════════════════════════════════════════════════

function SocialSecurityTool() {
  const K = useScChartColors()  // resolved values for SVG/recharts (var() does not resolve in attrs)
  const [currentAge, setCurrentAge] = useState(60)
  const [fra, setFra]               = useState(67)     // Full Retirement Age
  const [fraMonthlyBenefit, setFraMonthlyBenefit] = useState(2800)
  const [lifeExpectancy, setLifeExpectancy]         = useState(85)
  const [otherIncome, setOtherIncome]               = useState(50000)
  const [married, setMarried]                       = useState(false)
  const [spouseBenefit, setSpouseBenefit]           = useState(1800)

  // SS benefit calculation rules
  function calcBenefit(claimAge: number): number {
    const monthsFromFra = (claimAge - fra) * 12
    if (monthsFromFra < 0) {
      // Early claiming: 5/9% per month for first 36 months, 5/12% beyond
      const early = Math.abs(monthsFromFra)
      const firstPart = Math.min(36, early)
      const secondPart = Math.max(0, early - 36)
      const reduction = (firstPart * 5/9 + secondPart * 5/12) / 100
      return fraMonthlyBenefit * (1 - reduction)
    } else {
      // Delayed credits: 8% per year (2/3% per month) up to age 70
      const delayMonths = Math.min(monthsFromFra, (70 - fra) * 12)
      return fraMonthlyBenefit * (1 + delayMonths * (2/3) / 100)
    }
  }

  const CLAIM_AGES = [62, 63, 64, 65, 66, 67, 68, 69, 70]

  const breakEvenData = CLAIM_AGES.map(claimAge => {
    const monthly = calcBenefit(claimAge)
    let totalLifetime = 0
    const yearsCollecting = Math.max(0, lifeExpectancy - claimAge)
    totalLifetime = monthly * 12 * yearsCollecting
    return {
      age: claimAge,
      monthlyBenefit: Math.round(monthly),
      totalLifetime: Math.round(totalLifetime),
      totalContrib: 0,
      label: claimAge === fra ? `${claimAge} (FRA)` : `${claimAge}`,
    }
  })

  const bestAge = breakEvenData.reduce((best, d) => d.totalLifetime > best.totalLifetime ? d : best, breakEvenData[0]!)
  const worstAge = breakEvenData.reduce((worst, d) => d.totalLifetime < worst.totalLifetime ? d : worst, breakEvenData[0]!)

  // SS taxation: if combined income > threshold, SS is taxable
  const combinedIncome = otherIncome + fraMonthlyBenefit * 12 * 0.5
  const ssThreshold = married ? 44000 : 34000
  const ssTaxable = combinedIncome > ssThreshold
    ? Math.min(fraMonthlyBenefit * 12 * 0.85, (combinedIncome - ssThreshold) * 0.85)
    : combinedIncome > (married ? 32000 : 25000)
    ? Math.min(fraMonthlyBenefit * 12 * 0.50, (combinedIncome - (married ? 32000 : 25000)) * 0.50)
    : 0

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Inputs */}
        <SectionCard title="Your SS Profile">
          <div className="space-y-3">
            <InputField label="Current Age" value={currentAge} onChange={setCurrentAge} min={50} max={69} />
            <SelectField
              label="Full Retirement Age (FRA)"
              value={fra.toString()}
              onChange={v => setFra(parseInt(v))}
              options={[
                { value: '66', label: '66 (born 1943–1954)' },
                { value: '67', label: '67 (born 1960+)' },
              ]}
            />
            <InputField label="Monthly Benefit at FRA" value={fraMonthlyBenefit} onChange={setFraMonthlyBenefit} prefix="$" step={50}
              hint="From your SSA.gov My Social Security statement" />
            <InputField label="Life Expectancy" value={lifeExpectancy} onChange={setLifeExpectancy} min={65} max={100}
              suffix="yrs" hint="US male avg: 76 | female: 81 | plan conservatively at 90+" />
            <InputField label="Other Retirement Income" value={otherIncome} onChange={setOtherIncome} prefix="$" step={5000}
              hint="401k distributions, pension, wages — affects SS taxation" />
          </div>
        </SectionCard>

        {/* Optimal age recommendation */}
        <SectionCard title="Break-Even Analysis">
          <div className="space-y-3">
            <div className="rounded-xl p-4" style={{ background: 'rgba(201,168,76,0.06)', border: `1px solid ${C.border}` }}>
              <p className="text-[10px] uppercase tracking-widest font-bold mb-2" style={{ color: C.goldDim }}>Optimal Claim Age</p>
              <p className="text-3xl font-bold" style={{ color: C.gold }}>Age {bestAge.age}</p>
              <p className="text-xs mt-1" style={{ color: C.textDim }}>
                Max lifetime benefit: {fmtUSD(bestAge.totalLifetime)} over {lifeExpectancy - bestAge.age} years
              </p>
            </div>
            {CLAIM_AGES.filter(a => [62, fra, 70].includes(a)).map(a => {
              const d = breakEvenData.find(b => b.age === a)!
              return (
                <div key={a} className="flex items-center justify-between text-xs">
                  <span style={{ color: a === bestAge.age ? C.gold : C.textDim }}>
                    Age {a}{a === fra ? ' (FRA)' : a === 62 ? ' (earliest)' : ' (max)'}
                  </span>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums" style={{ color: C.text }}>{fmtUSD(d.monthlyBenefit)}/mo</p>
                    <p style={{ color: C.textDim }}>{fmtUSD(d.totalLifetime)} lifetime</p>
                  </div>
                </div>
              )
            })}
            {ssTaxable > 0 && (
              <div className="rounded-xl p-3 mt-2" style={{ background: 'rgba(239,68,68,0.06)', border: `1px solid rgba(239,68,68,0.15)` }}>
                <p className="text-[10px] font-bold" style={{ color: C.red }}>⚠ SS Benefits Are Taxable</p>
                <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>
                  ~{fmtUSD(ssTaxable)}/yr of SS benefits subject to federal tax (up to 85% of benefits can be taxable)
                </p>
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Monthly Benefit by Claim Age">
          <div className="space-y-2">
            {breakEvenData.map(d => {
              const pct = (d.monthlyBenefit / breakEvenData[breakEvenData.length - 1]!.monthlyBenefit) * 100
              const isFra = d.age === fra
              return (
                <div key={d.age} className="space-y-0.5">
                  <div className="flex justify-between text-xs">
                    <span style={{ color: isFra ? C.gold : C.textDim }}>Age {d.age}{isFra ? ' ★' : ''}</span>
                    <span className="tabular-nums font-medium" style={{ color: C.text }}>{fmtUSD(d.monthlyBenefit)}/mo</span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: C.surfaceAlt }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: isFra ? C.gold : C.blue }} />
                  </div>
                </div>
              )
            })}
          </div>
        </SectionCard>
      </div>

      {/* Lifetime value chart */}
      <SectionCard title="Total Lifetime Benefits by Claim Age">
        <div style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={breakEvenData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={v => `$${fmt(v as number / 1000, 0)}K`} tick={{ fontSize: 10, fill: 'rgba(148,163,184,0.5)' }} axisLine={false} tickLine={false} width={65} />
              <Tooltip formatter={(v: unknown) => fmtUSD(v as number)}
                contentStyle={{ background: 'rgba(6,9,20,0.97)', border: `1px solid ${C.border}`, borderRadius: '12px', fontSize: '12px' }} />
              <Bar dataKey="totalLifetime" name="Total Lifetime Benefit" radius={[4, 4, 0, 0]}>
                {breakEvenData.map((d, i) => (
                  <Cell key={i} fill={d.age === bestAge.age ? K.gold : d.age === fra ? K.blue : K.goldFaint} />
                ))}
              </Bar>
              <ReferenceLine y={breakEvenData.find(d => d.age === fra)!.totalLifetime} stroke={K.blue} strokeDasharray="4 2" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-[10px] text-center mt-2" style={{ color: C.textDim }}>
          Assuming life expectancy of {lifeExpectancy} years · Blue line = FRA baseline · Gold bar = optimal claim age
        </p>
      </SectionCard>

      <SectionCard title="SS Advisor Notes — California">
        <div className="space-y-2 text-xs" style={{ color: C.textDim }}>
          {[
            'California does NOT tax Social Security benefits — unlike 13 other states, CA exempts all SS income from state tax',
            'Federal SS taxation: up to 85% of benefits taxable if combined income > $34K (single) / $44K (MFJ)',
            'Coordination with 401(k) RMDs: distributions at 73 increase combined income, potentially triggering more SS taxation',
            'Spousal benefit: non-working spouse can claim up to 50% of working spouse FRA benefit',
            'Divorced clients: may claim ex-spouse benefit if married 10+ years and currently unmarried',
            'COLA (Cost of Living Adjustment): SS benefits indexed to inflation — factor into long-term projections',
          ].map((tip, i) => (
            <div key={i} className="flex gap-2">
              <span className="flex-shrink-0 mt-0.5" style={{ color: C.gold }}>›</span>
              <span>{tip}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// FOREIGN EXCHANGE CALCULATOR
// ═══════════════════════════════════════════════════════════════════════════════

const FX_CURRENCIES = ['USD', 'CAD', 'GBP', 'EUR', 'JPY', 'AUD', 'CHF', 'MXN'] as const

function FxTool() {
  const [base, setBase] = useState<'USD' | 'CAD' | 'GBP' | 'EUR'>('USD')
  const [target, setTarget] = useState('CAD')
  const [amount, setAmount] = useState(1000)
  const [rates, setRates] = useState<Record<string, number> | null>(null)
  const [rateDate, setRateDate] = useState('')
  const [stale, setStale] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setLoading(true)
    setError('')
    fetch(`/api/sc/fx?base=${base}`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => {
        setRates(d.rates ?? null)
        setRateDate(d.date ?? '')
        setStale(!!d.stale)
        if (d.rates && !d.rates[target] && target !== base) {
          const first = FX_CURRENCIES.find(c => c !== base && d.rates[c])
          if (first) setTarget(first)
        }
      })
      .catch(() => setError('Exchange rates are temporarily unavailable.'))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base])

  const rate = target === base ? 1 : rates?.[target] ?? null
  const converted = rate != null ? amount * rate : null
  const visible = FX_CURRENCIES.filter(c => c !== base && rates?.[c] != null)

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SectionCard title="Convert">
          <div className="space-y-3">
            <InputField label="Amount" value={amount} onChange={setAmount} prefix={base === 'GBP' ? '£' : base === 'EUR' ? '€' : '$'} step={100} min={0} />
            <SelectField label="From" value={base} onChange={v => setBase(v as typeof base)}
              options={(['USD', 'CAD', 'GBP', 'EUR'] as const).map(c => ({ value: c, label: c }))} />
            <SelectField label="To" value={target} onChange={setTarget}
              options={FX_CURRENCIES.filter(c => c !== base).map(c => ({ value: c, label: c }))} />
          </div>
        </SectionCard>

        <SectionCard title="Result">
          {loading ? (
            <div className="flex items-center gap-2 py-8 justify-center" style={{ color: C.textDim }}>
              <Loader2 size={14} className="animate-spin" /> <span className="text-xs">Loading rates…</span>
            </div>
          ) : error ? (
            <p className="text-sm py-8 text-center" style={{ color: C.red }}>{error}</p>
          ) : (
            <div className="space-y-3">
              <div className="text-center py-4">
                <p className="text-3xl font-bold tabular-nums" style={{ color: C.gold }}>
                  {converted != null ? converted.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'} <span className="text-base">{target}</span>
                </p>
                <p className="text-xs mt-2" style={{ color: C.textDim }}>
                  1 {base} = {rate != null ? rate.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '—'} {target}
                </p>
              </div>
              <p className="text-[10px] text-center" style={{ color: C.textDim }}>
                ECB reference rates · {rateDate}{stale ? ' (cached)' : ''} · informational only
              </p>
            </div>
          )}
        </SectionCard>
      </div>

      {!loading && !error && rates && (
        <SectionCard title={`Rate Table — 1 ${base}`}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {visible.map(c => (
              <div key={c} className="rounded-xl p-3 text-center" style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${C.border}` }}>
                <p className="text-[10px] font-bold tracking-widest uppercase" style={{ color: C.goldDim }}>{c}</p>
                <p className="text-sm font-bold tabular-nums mt-1" style={{ color: C.text }}>
                  {rates[c]!.toLocaleString('en-US', { maximumFractionDigits: 4 })}
                </p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════════

const TABS: { id: ToolTab; label: string; icon: React.ReactNode; desc: string }[] = [
  { id: 'retirement', label: 'Retirement',    icon: <TrendingUp size={14} />,  desc: 'Retirement growth projector — US / UK / Canada accounts' },
  { id: 'tax',        label: 'Tax Calculator',icon: <DollarSign size={14} />,  desc: 'Income tax estimator — US (Fed + CA) / UK / Canada (Fed + ON)' },
  { id: 'capgains',   label: 'Capital Gains', icon: <PieIcon size={14} />,     desc: 'Capital gains estimator — US / UK / Canada' },
  { id: 'ss',         label: 'Social Security', icon: <Shield size={14} />,    desc: 'SS optimization by claim age (US only)' },
  { id: 'fx',         label: 'FX Converter',  icon: <ArrowRightLeft size={14} />, desc: 'Live foreign exchange — ECB reference rates' },
]

export default function ToolsPage() {
  const [activeTab, setActiveTab] = useState<ToolTab>('retirement')

  return (
    <div className="min-h-screen p-4 md:p-6 space-y-5 sc-page">

      {/* Header */}
      <div className="flex items-center gap-3">
        <Calculator size={20} style={{ color: C.gold }} />
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: C.text }}>Financial Tools</h1>
          <p className="text-xs mt-0.5" style={{ color: C.textDim }}>Professional calculators — US · UK · Canada editions, 2025 tax rules</p>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex flex-wrap gap-2">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all"
            style={{
              background: activeTab === t.id ? C.goldFaint : C.surface,
              border: `1px solid ${activeTab === t.id ? C.border : 'rgba(201,168,76,0.07)'}`,
              color: activeTab === t.id ? C.gold : C.textDim,
            }}
          >
            <span style={{ color: activeTab === t.id ? C.gold : C.textDim }}>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      {/* Active tab description */}
      <p className="text-xs" style={{ color: C.textDim }}>
        {TABS.find(t => t.id === activeTab)?.desc}
      </p>

      {/* Tool panels */}
      {activeTab === 'retirement' && <RetirementTool />}
      {activeTab === 'tax'        && <TaxTool />}
      {activeTab === 'capgains'   && <CapGainsTool />}
      {activeTab === 'ss'         && <SocialSecurityTool />}
      {activeTab === 'fx'         && <FxTool />}

      {/* Disclaimer */}
      <div className="flex gap-2 rounded-xl p-3" style={{ background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.12)' }}>
        <AlertCircle size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'rgba(239,68,68,0.6)' }} />
        <p className="text-[10px]" style={{ color: 'rgba(148,163,184,0.5)' }}>
          Estimates only — not tax or legal advice. Tax law changes frequently. Always verify calculations with a CPA, chartered accountant, or tax attorney before client-facing use. US/Canada use 2025 brackets; UK uses 2025/26. Canada figures use Ontario provincial rates.
        </p>
      </div>
    </div>
  )
}
