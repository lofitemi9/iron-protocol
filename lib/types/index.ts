// ─── User ──────────────────────────────────────────────────────────────────
export interface AppUser {
  id: string
  name: string
  level: number
  disciplineScore: number
  streak: number
  longestStreak: number
  joinDate: string
}

// ─── Habit ─────────────────────────────────────────────────────────────────
export type HabitCategory = 'fitness' | 'mental' | 'discipline' | 'health' | 'finance' | 'learning' | 'social' | 'entrepreneurship'

export interface Habit {
  id: string
  userId: string
  name: string
  icon: string
  category: HabitCategory
  completedDates: string[]
  streak: number
  targetDaysPerWeek: number
  order: number
}

// ─── Task ──────────────────────────────────────────────────────────────────
export type TaskCategory = 'fitness' | 'finance' | 'mental' | 'discipline' | 'learning' | 'social' | 'career' | 'health' | 'entrepreneurship'
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical'
export type TaskType = 'daily' | 'weekly' | 'monthly' | 'mission'

export interface Task {
  id: string
  userId: string
  title: string
  description?: string | null
  category: TaskCategory
  priority: TaskPriority
  completed: boolean
  date: string
  type: TaskType
  recurring: boolean
  tags: string[]
  estimatedMinutes?: number | null
  completedAt?: string | null
  calendarEventId?: string | null
  businessId?: string | null
  goalId?: string | null
  createdAt: string
}

// ─── Fitness ───────────────────────────────────────────────────────────────
export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'arms' | 'legs' | 'core' | 'cardio' | 'full_body'
export type WorkoutMood = 'brutal' | 'great' | 'good' | 'okay' | 'tough'

export interface ExerciseSet {
  reps: number
  weight: number
  completed: boolean
}

export interface Exercise {
  id: string
  name: string
  muscleGroup: MuscleGroup
  sets: ExerciseSet[]
}

export interface WorkoutLog {
  id: string
  userId: string
  date: string
  name: string
  duration: number
  notes?: string | null
  mood: WorkoutMood
  exercises: Exercise[]
}

export interface BodyStat {
  id: string
  userId: string
  date: string
  weight: number
  bodyFat?: number | null
  notes?: string | null
}

// ─── Nutrition ─────────────────────────────────────────────────────────────
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'smoothie'

export interface Meal {
  id: string
  name: string
  calories: number
  protein: number
  carbs: number
  fat: number
  time: string
  type: MealType
}

export interface NutritionDay {
  id: string
  userId: string
  date: string
  calories: number
  protein: number
  carbs: number
  fat: number
  hydration: number
  meals: Meal[]
}

export interface ShoppingItem {
  id: string
  name: string
  category: string
  checked: boolean
  estimatedCost: number
  protein?: number
  notes?: string
}

// ─── Finance ───────────────────────────────────────────────────────────────
export type ExpenseCategory =
  | 'food_groceries' | 'food_delivery' | 'food' | 'transport' | 'entertainment'
  | 'fitness' | 'clothing' | 'subscriptions' | 'health' | 'savings'
  | 'rent' | 'utilities' | 'education' | 'miscellaneous'

export type IncomeCategory =
  | 'employment' | 'freelance' | 'family_support' | 'refund'
  | 'government' | 'rental' | 'other_income'

export type TransactionCategory = ExpenseCategory | IncomeCategory | 'other'

export interface Transaction {
  id: string
  userId: string
  date: string
  amount: number
  description: string
  category: TransactionCategory
  type: 'income' | 'expense'
  isImpulse: boolean
  merchant?: string | null
  tags: string[]
  gmailMessageId?: string | null
  status?: string
  createdAt: string
}

export type SubscriptionFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly'
export type SubscriptionSubcategory = 'streaming' | 'software' | 'food' | 'utilities' | 'health' | 'fitness' | 'gaming' | 'other'

export interface Subscription {
  id: string
  userId: string
  name: string
  amount: number
  frequency: SubscriptionFrequency
  subcategory: SubscriptionSubcategory
  entryType: 'income' | 'expense'
  startDate: string
  isActive: boolean
  notes?: string | null
  createdAt: string
}

export interface SavingsGoal {
  id: string
  userId: string
  name: string
  targetAmount: number
  currentAmount: number
  deadline: string
  icon: string
}

// ─── Journal ───────────────────────────────────────────────────────────────
export interface JournalEntry {
  id: string
  userId: string
  date: string
  gratitude: string[]
  todaysFocus: string
  brainDump: string
  futureVision: string
  mood: number
  reflection: string
  wins: string[]
  challenges: string
  tomorrowIntention: string
  createdAt: string
  updatedAt: string
}

// ─── Dopamine / Urge ───────────────────────────────────────────────────────
export type UrgeAction = 'resisted' | 'delayed' | 'relapsed'

export interface UrgeLog {
  id: string
  userId: string
  date: string
  time: string
  trigger: string
  intensity: number
  actionTaken: UrgeAction
  notes?: string | null
  createdAt: string
}

// ─── Daily Log ─────────────────────────────────────────────────────────────
export interface DailyLog {
  id: string
  userId: string
  date: string
  mood: number
  energy: number
  sleepHours: number
  sleepQuality: number
  hydrationGlasses: number
  proteinGrams: number
  caloriesTotal: number
  focusMinutes: number
  morningRoutineDone: boolean
  eveningRoutineDone: boolean
  dayRating: number
}

// ─── Coach ─────────────────────────────────────────────────────────────────
export interface CoachMessage {
  id: string
  userId: string
  role: 'user' | 'coach'
  content: string
  createdAt: string
}

// ─── Routine ───────────────────────────────────────────────────────────────
export type RoutineType = 'morning' | 'evening'

export interface RoutineItem {
  id: string
  userId: string
  title: string
  duration: number
  type: RoutineType
  icon: string
  order: number
}
