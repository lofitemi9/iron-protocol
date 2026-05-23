import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { MARCO_SYSTEM_PROMPT, ALFRED_FEATURES_LOG, FOUNDER_CONTEXT, buildContextMessage } from '@/lib/data/coachPrompt'
import { checkMonthlyLimit, incrementUsage } from '@/lib/rate-limit'
import { resolveSituation } from '@/lib/anima/situation-classifier'
import { format, startOfWeek, parseISO } from 'date-fns'
import { getGroqChat, GROQ_CHAT_MODEL } from '@/lib/ai/provider'
import { buildInjectedMemoryContext, isAnimaMemoryEnabled } from '@/lib/anima/memory-context'

const CHAT_CHANNEL = 'chat'

export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()

    const rateCheck = await checkMonthlyLimit(userId, 'text')
    if (!rateCheck.allowed) {
      return NextResponse.json({ error: rateCheck.reason }, { status: 429 })
    }

    const body = await req.json()
    const { message, localDate } = body
    const today = localDate || format(new Date(), 'yyyy-MM-dd')

    const situation = await resolveSituation({
      userMessage: message,
      activeWorkflowType: null,
      hasPitchHint: false,
      hasFocusVenture: false,
    })

    await prisma.coachMessage.create({
      data: { userId, role: 'user', content: message, channel: CHAT_CHANNEL },
    })

    if (situation === 'class_transcript') {
      const text = 'Starting class mode, sir. Use the blue CLASS pill on the mic to stop when the lecture ends.'
      await prisma.coachMessage.create({
        data: { userId, role: 'coach', content: text, channel: CHAT_CHANNEL },
      })
      return NextResponse.json({ response: text, startClassMode: true })
    }

    // Gather rich context in parallel
    const [user, dailyLog, habits, tasks, nutrition, workouts, journal, recentTx, savingsGoals, activeSubs, stickyNotes, miroToken, userConfigRow] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId } }),
      prisma.dailyLog.findUnique({ where: { userId_date: { userId, date: today } } }),
      prisma.habit.findMany({ where: { userId } }),
      prisma.task.findMany({
        where: { userId, OR: [{ date: today }, { date: { lt: today }, completed: false }] },
        orderBy: { date: 'asc' },
      }),
      prisma.nutritionDay.findUnique({ where: { userId_date: { userId, date: today } } }),
      prisma.workoutLog.findMany({ where: { userId }, orderBy: { date: 'desc' }, take: 5 }),
      prisma.journalEntry.findFirst({ where: { userId, date: today } }),
      prisma.transaction.findMany({ where: { userId }, orderBy: { date: 'desc' }, take: 90 }),
      prisma.savingsGoal.findMany({ where: { userId } }),
      prisma.subscription.findMany({ where: { userId, isActive: true } }),
      prisma.stickyNote.findMany({ where: { userId }, orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }] }),
      prisma.miroToken.findUnique({ where: { id: 'miro_token_primary' } }),
      prisma.userConfig.findUnique({ where: { userId }, select: { aiName: true } }),
    ])

    const moEq = (amount: number, freq: string) => {
      if (freq === 'weekly') return amount * 4.33
      if (freq === 'biweekly') return amount * 2
      if (freq === 'yearly') return amount / 12
      return amount
    }

    const completedHabits = habits.filter((h: { completedDates: string[] }) => h.completedDates.includes(today))
    const pendingHabits = habits.filter((h: { completedDates: string[] }) => !h.completedDates.includes(today))

    type TxRow = { isImpulse: boolean; type: string; amount: number; date: string; category: string; description: string }
    const txRows = recentTx as TxRow[]

    const impulseSpend = txRows
      .filter(t => t.isImpulse && t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0)

    const monthStart = today.slice(0, 7) // yyyy-MM of the user's local today
    const weekStartStr = format(startOfWeek(parseISO(today), { weekStartsOn: 1 }), 'yyyy-MM-dd')
    const thisWeekExpenses = txRows
      .filter(t => t.type === 'expense' && t.date >= weekStartStr)
      .reduce((s, t) => s + t.amount, 0)
    const thisMonthIncome = txRows
      .filter(t => t.type === 'income' && t.date.startsWith(monthStart))
      .reduce((s, t) => s + t.amount, 0)
    const thisMonthExpenses = txRows
      .filter(t => t.type === 'expense' && t.date.startsWith(monthStart))
      .reduce((s, t) => s + t.amount, 0)

    type SubRow = { name: string; amount: number; frequency: string; subcategory: string; entryType: string }
    const subscriptions = (activeSubs as SubRow[])
      .filter(s => s.entryType !== 'income')
      .map(s => ({ name: s.name, monthlyAmount: moEq(s.amount, s.frequency) }))

    type MealRow = { name: string }
    const mealNames = ((nutrition?.meals as MealRow[]) || []).map((m) => m.name)

    type WorkoutRow = { name: string; date: string; duration: number }
    const recentWorkoutData = (workouts as WorkoutRow[]).slice(0, 3).map(w => ({
      name: w.name,
      date: w.date,
      duration: w.duration,
    }))

    type TaskRow = { title: string; completed: boolean; priority: string; date: string }
    const todayTasks = (tasks as TaskRow[]).map(t => ({
      title: t.title,
      completed: t.completed,
      priority: t.priority,
      overdue: t.date < today,
    }))

    const ctx = buildContextMessage({
      userName: user?.name || 'Temi',
      streak: user?.streak || 0,
      disciplineScore: user?.disciplineScore || 0,
      level: user?.level || 1,
      currentDate: today,
      todayMood: dailyLog?.mood ?? undefined,
      todayEnergy: dailyLog?.energy ?? undefined,
      todaySleep: dailyLog?.sleepHours ?? undefined,
      todaySleepQuality: dailyLog?.sleepQuality ?? undefined,
      todayHydration: dailyLog?.hydrationGlasses ?? undefined,
      todayProtein: dailyLog?.proteinGrams ?? undefined,
      todayCalories: dailyLog?.caloriesTotal ?? undefined,
      habitsCompletedToday: completedHabits.length,
      totalHabits: habits.length,
      completedHabitNames: completedHabits.map((h: { name: string }) => h.name),
      pendingHabitNames: pendingHabits.map((h: { name: string }) => h.name),
      todayTasks,
      todayMeals: mealNames,
      recentWorkouts: recentWorkoutData,
      recentImpulseSpend: impulseSpend,
      thisWeekExpenses,
      thisMonthIncome,
      thisMonthExpenses,
      subscriptions,
      savingsGoals: (savingsGoals as { name: string; currentAmount: number; targetAmount: number; deadline: string }[]).map(g => ({
        name: g.name,
        current: g.currentAmount,
        target: g.targetAmount,
        deadline: g.deadline,
      })),
      journalFocus: (journal?.todaysFocus as string | null) ?? undefined,
      journalMood: (journal?.mood as number | null) ?? undefined,
      stickyNotes: (stickyNotes as { content: string; color: string; isPinned: boolean }[]).map(n => ({
        content: n.content,
        color: n.color,
        isPinned: n.isPinned,
      })),
      miroConnected: !!(miroToken as { accessToken?: string } | null)?.accessToken,
      miroBoardName: (miroToken as { boardName?: string } | null)?.boardName || undefined,
    })

    // Recent conversation history (last 20 exchanges) — chat channel only
    const history = await prisma.coachMessage.findMany({
      where: { userId, channel: CHAT_CHANNEL },
      orderBy: { createdAt: 'desc' },
      take: 21,
    })
    const historyMessages = history.reverse().slice(0, -1).map((m: { role: string; content: string }) => ({
      role: (m.role === 'coach' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: m.content,
    }))

    let memoryContext = ''
    if (isAnimaMemoryEnabled()) {
      try {
        memoryContext = await buildInjectedMemoryContext(userId)
      } catch { /* proceed without */ }
    }

    const aiName = userConfigRow?.aiName ?? 'Anima'
    const userName = user?.name ?? ''
    const personaPrompt = MARCO_SYSTEM_PROMPT
      .replace(/\bAnima\b/g, aiName)
      .replace(/\bTemi\b/g, userName || 'the user')

    const groq = getGroqChat()
    const stream = await groq.chat.completions.create({
      model: GROQ_CHAT_MODEL,
      max_tokens: 1024,
      messages: [
        { role: 'system', content: `${personaPrompt}\n\n${FOUNDER_CONTEXT}${memoryContext}\n\n${ctx}` },
        ...historyMessages,
        { role: 'user', content: message },
      ],
      stream: true,
      stream_options: { include_usage: true },
      temperature: 0.6,
      top_p: 0.95,
    })

    let fullResponse = ''
    let inputTokens = 0
    let outputTokens = 0
    const encoder = new TextEncoder()

    const readable = new ReadableStream({
      async start(controller) {
        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content
          if (delta) {
            fullResponse += delta
            controller.enqueue(encoder.encode(delta))
          }
          if (chunk.usage) {
            inputTokens = chunk.usage.prompt_tokens ?? 0
            outputTokens = chunk.usage.completion_tokens ?? 0
          }
        }
        await Promise.all([
          prisma.coachMessage.create({
            data: { userId, role: 'coach', content: fullResponse, channel: CHAT_CHANNEL },
          }),
          prisma.apiUsage.upsert({
            where: { id: 'api_usage_primary' },
            update: { claudeInputTokens: { increment: inputTokens }, claudeOutputTokens: { increment: outputTokens }, claudeRequests: { increment: 1 } },
            create: { claudeInputTokens: inputTokens, claudeOutputTokens: outputTokens, claudeRequests: 1, groqRequests: 0 },
          }),
          incrementUsage(userId, 'text', { claudeInputTokens: inputTokens, claudeOutputTokens: outputTokens }),
        ])
        controller.close()
      },
    })

    return new Response(readable, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Transfer-Encoding': 'chunked' },
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg === 'Unauthenticated' || msg === 'Invalid session') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error(e)
    return NextResponse.json({ error: 'Coach unavailable' }, { status: 500 })
  }
}

export async function GET() {
  try {
    const userId = await getCurrentUserId()
    // Take the most recent 50, then present oldest→newest for the chat view.
    const recent = await prisma.coachMessage.findMany({
      where: { userId, channel: CHAT_CHANNEL },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    return NextResponse.json(recent.reverse())
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg === 'Unauthenticated' || msg === 'Invalid session') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error(e)
    return NextResponse.json({ error: 'Coach unavailable' }, { status: 500 })
  }
}

export async function DELETE() {
  try {
    const userId = await getCurrentUserId()
    await prisma.coachMessage.deleteMany({ where: { userId, channel: CHAT_CHANNEL } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg === 'Unauthenticated' || msg === 'Invalid session') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error(e)
    return NextResponse.json({ error: 'Coach unavailable' }, { status: 500 })
  }
}
