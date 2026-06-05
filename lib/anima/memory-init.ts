import { prisma } from '@/lib/prisma'
import { AnimaMemoryBackend } from './memory-backend'

export async function initMemoryContext(userId: string): Promise<{ created: number; skipped: number }> {
  const backend = new AnimaMemoryBackend(userId)

  const [user, businesses, savingsGoals, habits] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.business.findMany({ where: { userId, isActive: true }, orderBy: { createdAt: 'asc' } }),
    prisma.savingsGoal.findMany({ where: { userId } }),
    prisma.habit.findMany({ where: { userId }, orderBy: { order: 'asc' } }),
  ])

  const today = new Date().toISOString().slice(0, 10)

  const files: Record<string, string> = {
    '/memories/profile.md': `# Core Profile
Updated: ${today}

## Identity
- Name: ${user?.name ?? 'the primary user'}
- Level: ${user?.level ?? 1}
- Discipline score: ${user?.disciplineScore ?? 0}
- Current streak: ${user?.streak ?? 0} days
- Longest streak: ${user?.longestStreak ?? 0} days
- Member since: ${user?.joinDate?.toISOString().slice(0, 10) ?? 'unknown'}

## Daily targets
- Protein: 120g
- Calories: 2800 kcal
- Hydration: 3L (12 glasses)
- Sleep: 8h target

## Detox
- Start date: ${user?.detoxStartDate || 'not set'}

## Communication preferences
- Address as "sir" — sparingly, once per response at most
- No hollow affirmations, no bullet points in spoken responses
- Lead with data, not pleasantries
- 1–3 sentences max; longer only when complexity demands it
- One well-placed stoic quote per session; never as decoration
`,

    '/memories/businesses.md': `# Active Businesses
Updated: ${today}

${
  businesses.length === 0
    ? 'No active businesses yet.'
    : businesses
        .map(
          b => `## ${b.emoji} ${b.name}
- Stage: ${b.stage}
- Description: ${b.description || 'not set'}
- Created: ${b.createdAt.toISOString().slice(0, 10)}
`,
        )
        .join('\n')
}
`,

    '/memories/goals.md': `# Goals & Aspirations
Updated: ${today}

## Financial goals
${
  savingsGoals.length === 0
    ? 'No savings goals set yet.'
    : savingsGoals
        .map(
          g =>
            `- ${g.icon} **${g.name}**: $${g.currentAmount.toFixed(0)} / $${g.targetAmount.toFixed(0)} (deadline: ${g.deadline})`,
        )
        .join('\n')
}

## Active habits under training
${
  habits.length === 0
    ? 'No habits configured yet.'
    : habits.map(h => `- ${h.icon} ${h.name} (${h.category})`).join('\n')
}

## Entrepreneurial ambition
- Building systems to achieve financial independence
- Focus on discipline, leverage, and compounding effort
`,

    '/memories/preferences.md': `# Interaction Preferences
Updated: ${today}

## How the primary user responds best
- Direct accountability over gentle encouragement
- Data-driven feedback is valued over emotional cheerleading
- The stoic tradition resonates — Aurelius, Seneca, Kipling, Churchill
- Does not like being asked for permission to act on obvious tasks

## Patterns to track across sessions
- Log habits/mood without asking when context is clear
- Surface recurring themes after 3+ appearances in brain dumps
- Flag regressions from prior periods (workout frequency, protein, etc.)
- Note proximity to detox milestones proactively

`,

    '/memories/contacts.md': `# Known Contacts
Updated: ${today}

People the assistant can resolve by name when drafting or sending email.
Add entries as \`- Label (relationship): address@example.com\`.

- Primary user: ${user?.email ?? 'owner@example.com'}
`,

    '/memories/research-notes.md': `# Research Notes
Updated: ${today}

This file is for accumulated research findings from autonomous research tasks.
Each entry should note the date and topic.

---

_No research runs completed yet._
`,
  }

  let created = 0
  let skipped = 0

  for (const [path, content] of Object.entries(files)) {
    const exists = await prisma.memoryFile.findFirst({ where: { userId, path } })
    if (exists) {
      skipped++
      continue
    }
    await backend.create(path, content)
    created++
  }

  return { created, skipped }
}
