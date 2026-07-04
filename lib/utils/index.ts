import { format, isToday, parseISO, differenceInDays } from 'date-fns'

// The server runs UTC (Railway), but day boundaries must follow the user's local
// day. The Iron Protocol tenant lives in Toronto; the Shoks Capital tenant in California.
export const TZ_TORONTO = 'America/Toronto'
export const TZ_CALIFORNIA = 'America/Los_Angeles'

/** yyyy-MM-dd for "now" in a specific IANA timezone. Defaults to Toronto. */
export const todayInTZ = (timeZone: string = TZ_TORONTO) =>
  new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())

/** Hour 0–23 of "now" in a specific IANA timezone. Defaults to Toronto. */
export const hourInTZ = (timeZone: string = TZ_TORONTO) =>
  Number(
    new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()),
  )

export const today = () => todayInTZ(TZ_TORONTO)

export const formatDate = (dateStr: string) =>
  format(parseISO(dateStr), 'MMM d, yyyy')

export const formatDateLong = (dateStr: string) =>
  format(parseISO(dateStr), 'EEEE, MMMM d')

export const isDateToday = (dateStr: string) => isToday(parseISO(dateStr))

export const daysBetween = (a: string, b: string) =>
  Math.abs(differenceInDays(parseISO(a), parseISO(b)))

export const greetingByHour = (name: string): string => {
  const h = new Date().getHours()
  if (h < 12) return `Good morning, ${name}`
  if (h < 17) return `Good afternoon, ${name}`
  return `Good evening, ${name}`
}

export const clamp = (val: number, min: number, max: number) =>
  Math.min(Math.max(val, min), max)

export const pct = (val: number, total: number) =>
  total === 0 ? 0 : Math.round((val / total) * 100)

export const formatCurrency = (amount: number, currency = '$') =>
  `${currency}${Math.abs(amount).toFixed(2)}`

export const formatWater = (ml: number) =>
  ml >= 1000 ? `${(ml / 1000).toFixed(1)}L` : `${ml}ml`

export const calculateStreak = (completedDates: string[]): number => {
  if (!completedDates.length) return 0
  const sorted = [...completedDates].sort().reverse()
  let streak = 0
  let current = new Date()
  current.setHours(0, 0, 0, 0)
  for (const d of sorted) {
    const date = parseISO(d)
    date.setHours(0, 0, 0, 0)
    const diff = differenceInDays(current, date)
    if (diff > 1) break
    streak++
    current = date
  }
  return streak
}

export const categoryColors: Record<string, string> = {
  fitness: '#C2714F',
  finance: '#B8962E',
  mental: '#6B7C5C',
  discipline: '#4A3020',
  learning: '#8B9E72',
  social: '#D4896A',
  career: '#A85C3A',
  health: '#6B7C5C',
}

export const monthlyEquivalent = (amount: number, frequency: string): number => {
  switch (frequency) {
    case 'weekly':   return amount * 4.33
    case 'biweekly': return amount * 2
    case 'yearly':   return amount / 12
    default:         return amount
  }
}

export const subscriptionSubcategoryLabels: Record<string, string> = {
  streaming: 'Streaming',
  software: 'Software',
  food: 'Food',
  utilities: 'Utilities',
  health: 'Health',
  fitness: 'Fitness',
  gaming: 'Gaming',
  other: 'Other',
}

export const frequencyLabels: Record<string, string> = {
  weekly: 'Weekly',
  biweekly: 'Bi-weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
}

export const expenseCategoryLabels: Record<string, string> = {
  // Expenses
  food_groceries: 'Groceries',
  food_delivery: 'Food & Dining',
  food: 'Groceries',
  transport: 'Transport',
  entertainment: 'Entertainment',
  fitness: 'Fitness',
  clothing: 'Clothing',
  subscriptions: 'Subscriptions',
  health: 'Health',
  savings: 'Savings',
  rent: 'Rent',
  utilities: 'Utilities',
  education: 'Education',
  miscellaneous: 'Other',
  // Income
  employment: 'Salary',
  freelance: 'Freelance',
  family_support: 'Family Support',
  refund: 'Refund',
  government: 'Government',
  rental: 'Rental Income',
  other_income: 'Other Income',
  // Legacy / catch-all
  other: 'Other',
}
