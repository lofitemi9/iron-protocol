import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getAuthenticatedClient } from '@/lib/google-client'
import { google } from 'googleapis'
import { format, startOfWeek, endOfWeek, eachDayOfInterval, subDays } from 'date-fns'

const TO = process.env.SUMMARY_EMAIL ?? 'owner@example.com'

// ── Email sender ────────────────────────────────────────────────────────────
async function sendHtmlEmail(subject: string, html: string): Promise<void> {
  const client = await getAuthenticatedClient()
  if (!client) { console.warn('[cron] Gmail not connected — skipping email'); return }
  const gmail = google.gmail({ version: 'v1', auth: client })
  // RFC 2047 encode subject so em-dashes, middle-dots, etc. aren't garbled
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`
  const raw = Buffer.from(
    `To: ${TO}\r\nSubject: ${encodedSubject}\r\nContent-Type: text/html; charset="UTF-8"\r\n\r\n${html}`
  ).toString('base64url')
  await gmail.users.messages.send({ userId: 'me', requestBody: { raw } })
  console.log(`[cron] Sent: ${subject}`)
}

// ── HTML helpers ────────────────────────────────────────────────────────────
const wrap = (body: string) => `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<style>
  body{font-family:'Segoe UI',Arial,sans-serif;background:#0B0F1E;color:#C8D4E8;margin:0;padding:24px}
  .container{max-width:640px;margin:0 auto}
  h1{font-size:22px;color:#C8A048;letter-spacing:4px;margin:0 0 4px}
  h2{font-size:12px;color:rgba(200,160,72,0.55);letter-spacing:3px;margin:0 0 28px;font-weight:400}
  .section{margin-bottom:28px;border-top:1px solid rgba(200,160,72,0.12);padding-top:18px}
  .section-title{font-size:10px;color:rgba(200,160,72,0.65);letter-spacing:3px;font-weight:700;text-transform:uppercase;margin:0 0 12px}
  .row{display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.04)}
  .label{color:rgba(150,174,202,0.7);font-size:13px}
  .value{color:#E8EEF8;font-size:13px;font-weight:600}
  .done{color:#6A9A6A}
  .miss{color:rgba(150,174,202,0.4);text-decoration:line-through}
  .tag{display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;margin-left:6px}
  .tag-crit{background:rgba(200,90,90,0.18);color:#C86070}
  .tag-high{background:rgba(200,160,72,0.18);color:#C8A048}
  .tag-med{background:rgba(90,120,160,0.18);color:#6A8AAA}
  .pill{display:inline-block;padding:1px 7px;border-radius:10px;font-size:10px;font-weight:700;border:1px solid}
  .pill-ok{color:#6A9A6A;border-color:rgba(106,154,106,0.3);background:rgba(106,154,106,0.08)}
  .pill-miss{color:rgba(200,90,90,0.7);border-color:rgba(200,90,90,0.2);background:rgba(200,90,90,0.06)}
  .footer{margin-top:36px;padding-top:16px;border-top:1px solid rgba(200,160,72,0.08);font-size:11px;color:rgba(150,174,202,0.3);text-align:center}
  .stat-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:8px}
  .stat-box{background:rgba(200,160,72,0.05);border:1px solid rgba(200,160,72,0.12);border-radius:8px;padding:10px;text-align:center}
  .stat-val{font-size:22px;font-weight:700;color:#C8A048}
  .stat-lbl{font-size:9px;color:rgba(150,174,202,0.5);letter-spacing:2px;text-transform:uppercase;margin-top:2px}
  .income{color:#6A9A6A} .expense{color:#C86070}
</style>
</head><body><div class="container">${body}<div class="footer">Iron Protocol · Anima Intelligence System</div></div></body></html>`

const bar = (pct: number) => {
  const filled = Math.round(pct / 10)
  return '█'.repeat(filled) + '░'.repeat(10 - filled) + ` ${pct}%`
}

// ── Daily summary ────────────────────────────────────────────────────────────
export async function runDailySummary(dateStr?: string): Promise<void> {
  // Use Toronto time so the report date matches what the user sees, not UTC (which is already tomorrow at 23:59 ET)
  const today = dateStr ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
  const label = format(new Date(today + 'T12:00:00'), 'EEEE, d MMMM yyyy').toUpperCase()

  const [user, dailyLog, habits, tasks, nutrition, workouts, transactions, stickyNotes, brainDumps, urgeLogs] = await Promise.all([
    prisma.user.findUnique({ where: { id: ANIMA_USER_ID } }),
    prisma.dailyLog.findUnique({ where: { userId_date: { userId: ANIMA_USER_ID, date: today } } }),
    prisma.habit.findMany({ where: { userId: ANIMA_USER_ID }, orderBy: { order: 'asc' } }),
    prisma.task.findMany({ where: { userId: ANIMA_USER_ID, date: today }, orderBy: { createdAt: 'asc' } }),
    prisma.nutritionDay.findUnique({ where: { userId_date: { userId: ANIMA_USER_ID, date: today } } }),
    prisma.workoutLog.findMany({ where: { userId: ANIMA_USER_ID, date: today } }),
    prisma.transaction.findMany({ where: { userId: ANIMA_USER_ID, date: today }, orderBy: { createdAt: 'asc' } }),
    prisma.stickyNote.findMany({ where: { userId: ANIMA_USER_ID }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.brainDump.findMany({ where: { userId: ANIMA_USER_ID }, orderBy: { createdAt: 'desc' }, take: 10 }),
    prisma.urgeLog.findMany({ where: { userId: ANIMA_USER_ID, date: today }, orderBy: { createdAt: 'asc' } }),
  ])

  const todayNotes = stickyNotes.filter(n => n.createdAt.toISOString().startsWith(today))
  const todayDumps = brainDumps.filter(b => b.createdAt.toISOString().startsWith(today))

  const doneHabits = habits.filter(h => (h.completedDates as string[]).includes(today))
  const missedHabits = habits.filter(h => !(h.completedDates as string[]).includes(today))
  const habitPct = habits.length > 0 ? Math.round((doneHabits.length / habits.length) * 100) : 0

  const doneTasks = tasks.filter(t => t.completed)
  const pendingTasks = tasks.filter(t => !t.completed)
  const taskPct = tasks.length > 0 ? Math.round((doneTasks.length / tasks.length) * 100) : 0

  type MealRow = { name: string; calories: number; protein: number; type: string }
  const meals = (nutrition?.meals as MealRow[]) ?? []

  const totalIncome = transactions.filter(t => t.type === 'income').reduce((s, t) => s + (t.amount as number), 0)
  const totalExpenses = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount as number), 0)

  const priTag = (p: string) => {
    if (p === 'critical') return '<span class="tag tag-crit">CRITICAL</span>'
    if (p === 'high') return '<span class="tag tag-high">HIGH</span>'
    return '<span class="tag tag-med">MED</span>'
  }

  const html = wrap(`
    <h1>IRON PROTOCOL</h1>
    <h2>DAILY FIELD REPORT · ${label}</h2>

    <!-- Vitals -->
    <div class="section">
      <div class="section-title">Vitals</div>
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-val">${dailyLog?.mood ?? '—'}</div><div class="stat-lbl">Mood /10</div></div>
        <div class="stat-box"><div class="stat-val">${dailyLog?.energy ?? '—'}</div><div class="stat-lbl">Energy /10</div></div>
        <div class="stat-box"><div class="stat-val">${dailyLog?.sleepHours ?? '—'}</div><div class="stat-lbl">Sleep h</div></div>
        <div class="stat-box"><div class="stat-val">${dailyLog?.hydrationGlasses ?? 0}</div><div class="stat-lbl">Hydration ml</div></div>
        <div class="stat-box"><div class="stat-val">${dailyLog?.proteinGrams ?? 0}g</div><div class="stat-lbl">Protein</div></div>
        <div class="stat-box"><div class="stat-val">${dailyLog?.caloriesTotal ?? 0}</div><div class="stat-lbl">Calories</div></div>
      </div>
    </div>

    <!-- Habits -->
    <div class="section">
      <div class="section-title">Habit Protocol — ${doneHabits.length}/${habits.length} &nbsp; ${bar(habitPct)}</div>
      ${doneHabits.map(h => `<div class="row"><span class="label done">✓ ${h.icon} ${h.name}</span><span class="pill pill-ok">DONE</span></div>`).join('')}
      ${missedHabits.map(h => `<div class="row"><span class="label miss">○ ${h.icon} ${h.name}</span><span class="pill pill-miss">MISSED</span></div>`).join('')}
      ${habits.length === 0 ? '<div class="label" style="opacity:0.5">No habits set.</div>' : ''}
    </div>

    <!-- Tasks -->
    <div class="section">
      <div class="section-title">Operations — ${doneTasks.length}/${tasks.length} cleared &nbsp; ${bar(taskPct)}</div>
      ${doneTasks.map(t => `<div class="row"><span class="label done">✓ ${t.title}</span>${priTag(t.priority)}</div>`).join('')}
      ${pendingTasks.map(t => `<div class="row"><span class="label miss">○ ${t.title}</span>${priTag(t.priority)}</div>`).join('')}
      ${tasks.length === 0 ? '<div class="label" style="opacity:0.5">No tasks logged today.</div>' : ''}
    </div>

    <!-- Training -->
    <div class="section">
      <div class="section-title">Training</div>
      ${workouts.length > 0
        ? workouts.map(w => `<div class="row"><span class="label">💪 ${w.name}</span><span class="value">${w.duration} min</span></div>${w.notes ? `<div style="font-size:12px;color:rgba(150,174,202,0.5);padding:2px 0 6px">${w.notes}</div>` : ''}`).join('')
        : '<div class="label" style="opacity:0.5">No training logged today. Rest day or missed.</div>'
      }
    </div>

    <!-- Nutrition -->
    <div class="section">
      <div class="section-title">Nutrition</div>
      ${meals.map(m => `<div class="row"><span class="label">🍽 ${m.name} <span style="opacity:0.5;font-size:11px">${m.type}</span></span><span class="value">${m.calories} kcal · ${m.protein}g protein</span></div>`).join('')}
      ${meals.length > 0 ? `<div class="row" style="border-top:1px solid rgba(200,160,72,0.15);margin-top:4px"><span class="label">Total</span><span class="value">${nutrition?.calories ?? 0} kcal · ${nutrition?.protein ?? 0}g protein</span></div>` : ''}
      ${meals.length === 0 ? '<div class="label" style="opacity:0.5">No meals logged today.</div>' : ''}
    </div>

    <!-- Finance -->
    <div class="section">
      <div class="section-title">Finance — Today</div>
      ${transactions.map(t => `<div class="row"><span class="label">${t.type === 'income' ? '↑' : '↓'} ${t.description}</span><span class="value ${t.type === 'income' ? 'income' : 'expense'}">${t.type === 'income' ? '+' : '-'}$${(t.amount as number).toFixed(2)}</span></div>`).join('')}
      ${transactions.length > 1 ? `<div class="row"><span class="label">Net today</span><span class="value ${totalIncome - totalExpenses >= 0 ? 'income' : 'expense'}">${totalIncome - totalExpenses >= 0 ? '+' : ''}$${(totalIncome - totalExpenses).toFixed(2)}</span></div>` : ''}
      ${transactions.length === 0 ? '<div class="label" style="opacity:0.5">No transactions today.</div>' : ''}
    </div>

    <!-- Notes & Brain Dumps -->
    ${todayNotes.length > 0 || todayDumps.length > 0 ? `
    <div class="section">
      <div class="section-title">Notes & Brain Dumps</div>
      ${todayNotes.map(n => `<div class="row"><span class="label">📌 ${n.content.slice(0, 120)}${n.content.length > 120 ? '…' : ''}</span></div>`).join('')}
      ${todayDumps.map(b => `<div class="row"><span class="label">🧠 ${b.summary || b.content.slice(0, 100)}</span></div>`).join('')}
    </div>` : ''}

    <!-- Dopamine Log -->
    ${urgeLogs.length > 0 ? `
    <div class="section">
      <div class="section-title">Dopamine Log — ${urgeLogs.length} urge${urgeLogs.length !== 1 ? 's' : ''} logged</div>
      ${urgeLogs.map(u => {
        const color = u.actionTaken === 'resisted' ? '#6A9A6A' : u.actionTaken === 'delayed' ? '#C8A048' : '#C86070'
        return `<div class="row"><span class="label">${u.trigger} <span style="opacity:0.5;font-size:11px">${u.time} · intensity ${u.intensity}/10</span></span><span style="font-size:11px;font-weight:700;color:${color}">${u.actionTaken.toUpperCase()}</span></div>`
      }).join('')}
      <div class="row" style="border-top:1px solid rgba(200,160,72,0.10);margin-top:4px">
        <span class="label">Clean streak</span>
        <span class="value">${calcCleanDays((user as Record<string,unknown>)?.detoxStartDate as string)} days</span>
      </div>
    </div>` : ''}

    <!-- Footer stats -->
    <div class="section">
      <div class="section-title">Standing</div>
      <div class="row"><span class="label">Discipline Score</span><span class="value">${user?.disciplineScore ?? 0} / 1000</span></div>
      <div class="row"><span class="label">Streak</span><span class="value">${user?.streak ?? 0} days</span></div>
      <div class="row"><span class="label">Level</span><span class="value">${user?.level ?? 1}</span></div>
    </div>
  `)

  await sendHtmlEmail(`Iron Protocol — Daily Report · ${label}`, html)
}

// ── Weekly summary ──────────────────────────────────────────────────────────
export async function runWeeklySummary(): Promise<void> {
  const now = new Date()
  // Always report on the week that just finished (Mon–Sun).
  // When called on Sunday evening the current week is complete, so use it.
  // If somehow called on any other day, step back to the previous completed week.
  const dayOfWeek = now.getDay() // 0=Sun, 1=Mon … 6=Sat
  const isSunday = dayOfWeek === 0
  const referenceDay = isSunday ? now : subDays(now, dayOfWeek) // back to the most recent Sunday
  const weekEnd = endOfWeek(referenceDay, { weekStartsOn: 1 })   // that Sunday
  const weekStart = startOfWeek(referenceDay, { weekStartsOn: 1 }) // preceding Monday
  const days = eachDayOfInterval({ start: weekStart, end: weekEnd }).map(d => format(d, 'yyyy-MM-dd'))
  const weekLabel = `${format(weekStart, 'd MMM')} – ${format(weekEnd, 'd MMM yyyy')}`.toUpperCase()

  const [user, habits, allTasks, allWorkouts, allTransactions] = await Promise.all([
    prisma.user.findUnique({ where: { id: ANIMA_USER_ID } }),
    prisma.habit.findMany({ where: { userId: ANIMA_USER_ID }, orderBy: { order: 'asc' } }),
    prisma.task.findMany({ where: { userId: ANIMA_USER_ID, date: { in: days } } }),
    prisma.workoutLog.findMany({ where: { userId: ANIMA_USER_ID, date: { in: days } } }),
    prisma.transaction.findMany({ where: { userId: ANIMA_USER_ID, date: { in: days } } }),
  ])

  const completedTasks = allTasks.filter(t => t.completed)
  const highWins = completedTasks.filter(t => t.priority === 'high' || t.priority === 'critical')
  const weekIncome = allTransactions.filter(t => t.type === 'income').reduce((s, t) => s + (t.amount as number), 0)
  const weekExpenses = allTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount as number), 0)

  const habitRows = habits.map(h => {
    const completed = days.filter(d => (h.completedDates as string[]).includes(d)).length
    const pct = Math.round((completed / 7) * 100)
    const color = pct >= 85 ? '#6A9A6A' : pct >= 57 ? '#C8A048' : '#C86070'
    return `<div class="row"><span class="label">${h.icon} ${h.name}</span><span class="value" style="color:${color}">${completed}/7 &nbsp; ${bar(pct)}</span></div>`
  }).join('')

  const totalHabitSlots = habits.length * 7
  const totalHabitDone = habits.reduce((s, h) => s + days.filter(d => (h.completedDates as string[]).includes(d)).length, 0)
  const overallHabitPct = totalHabitSlots > 0 ? Math.round((totalHabitDone / totalHabitSlots) * 100) : 0

  const html = wrap(`
    <h1>IRON PROTOCOL</h1>
    <h2>WEEKLY FIELD REPORT · ${weekLabel}</h2>

    <!-- Standing -->
    <div class="section">
      <div class="section-title">Weekly Standing</div>
      <div class="stat-grid">
        <div class="stat-box"><div class="stat-val">${user?.disciplineScore ?? 0}</div><div class="stat-lbl">Score /1000</div></div>
        <div class="stat-box"><div class="stat-val">${user?.streak ?? 0}</div><div class="stat-lbl">Streak days</div></div>
        <div class="stat-box"><div class="stat-val">${user?.level ?? 1}</div><div class="stat-lbl">Level</div></div>
      </div>
    </div>

    <!-- Habit Compliance -->
    <div class="section">
      <div class="section-title">Habit Compliance — Overall ${bar(overallHabitPct)}</div>
      ${habitRows || '<div class="label" style="opacity:0.5">No habits tracked.</div>'}
    </div>

    <!-- Tasks -->
    <div class="section">
      <div class="section-title">Operations — ${completedTasks.length}/${allTasks.length} tasks cleared this week</div>
      ${highWins.length > 0 ? `
        <div style="font-size:11px;color:rgba(200,160,72,0.65);margin-bottom:8px;letter-spacing:2px">HIGH-VALUE WINS</div>
        ${highWins.map(t => `<div class="row"><span class="label done">✓ ${t.title}</span><span class="tag ${t.priority === 'critical' ? 'tag-crit' : 'tag-high'}">${t.priority.toUpperCase()}</span></div>`).join('')}
      ` : ''}
      ${completedTasks.length === 0 ? '<div class="label" style="opacity:0.5">No tasks completed this week.</div>' : ''}
    </div>

    <!-- Training -->
    <div class="section">
      <div class="section-title">Training — ${allWorkouts.length} session${allWorkouts.length !== 1 ? 's' : ''} this week</div>
      ${allWorkouts.map(w => `<div class="row"><span class="label">💪 ${w.date} · ${w.name}</span><span class="value">${w.duration} min</span></div>`).join('')}
      ${allWorkouts.length === 0 ? '<div class="label" style="opacity:0.5">No sessions logged this week.</div>' : ''}
      <div class="row" style="margin-top:8px"><span class="label">Total training time</span><span class="value">${allWorkouts.reduce((s, w) => s + w.duration, 0)} min</span></div>
    </div>

    <!-- Finance -->
    <div class="section">
      <div class="section-title">Finance — Week of ${weekLabel}</div>
      <div class="row"><span class="label">Income</span><span class="value income">+$${weekIncome.toFixed(2)}</span></div>
      <div class="row"><span class="label">Expenses</span><span class="value expense">-$${weekExpenses.toFixed(2)}</span></div>
      <div class="row"><span class="label">Net</span><span class="value ${weekIncome - weekExpenses >= 0 ? 'income' : 'expense'}">${weekIncome - weekExpenses >= 0 ? '+' : ''}$${(weekIncome - weekExpenses).toFixed(2)}</span></div>
      <div class="row"><span class="label">Transactions</span><span class="value">${allTransactions.length}</span></div>
    </div>

    <!-- Clean streak -->
    <div class="section">
      <div class="section-title">Detox</div>
      <div class="row"><span class="label">Clean streak</span><span class="value">${calcCleanDays((user as Record<string,unknown>)?.detoxStartDate as string)} days</span></div>
    </div>
  `)

  await sendHtmlEmail(`Iron Protocol — Weekly Report · ${weekLabel}`, html)
}

function calcCleanDays(startDate: string): number {
  if (!startDate) return 0
  const start = new Date(startDate + 'T04:00:00Z').getTime()
  const now = Date.now() + 30 * 60 * 1000
  return Math.max(0, Math.floor((now - start) / 86400000))
}
