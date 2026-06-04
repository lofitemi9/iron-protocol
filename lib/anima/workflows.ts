import type { Prisma } from '@/app/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import type { AnimaSituation } from './situation-engine'
import type { ToolRun } from './ui-commands'
import {
  buildCalendarToolHint,
  extractMeetingFromUtterance,
  extractPurpose,
  extractWho,
  extractWhen,
  type MeetingSlots,
} from './parse-meeting-slots'
import {
  formatCrmContactsHint,
  listCrmContactsBrief,
  matchCrmContact,
} from './crm-match'

export type WorkflowType = 'schedule_meeting' | 'pitch_prep'

export type ScheduleMeetingData = MeetingSlots & {
  business_name?: string
  contact_id?: string
  crm_contact_name?: string
  crm_business_name?: string
  calendar_done?: boolean
  task_done?: boolean
  crm_done?: boolean
}

export type WorkflowRow = {
  id: string
  type: string
  step: string
  data: unknown
  businessId: string | null
}

export type SuggestedReply = { label: string; message: string }

const CANCEL_RE =
  /\b(cancel|never mind|nevermind|forget it|forget about it|stop scheduling|abort|goodbye|bye|drop it|stop asking|leave it|not important|doesn'?t matter|moving on|change topic|i'?m done|that'?s it|stop|let it go|let'?s move on|it'?s fine|never mind that)\b/i

/** User deflected without providing info — not a cancellation phrase but clearly not engaging. */
const DEFLECT_RE =
  /^(i'?m?\s*(not sure|don'?t\s*know|don'?t\s*care|have no idea)|nothing|nothing crazy|nothing really|doesn'?t matter|not sure|whatever|nvm|idk|n\/a|not really|not much|i don'?t (know|care)|who knows|hard to say|no idea|maybe|perhaps|not important|something|anything|just saying|just chatting)$/i

const CHANGE_TIME_RE = /\b(change|different|another)\s+(the\s+)?(time|date|when)\b/i

function parseData(data: unknown): ScheduleMeetingData {
  return (typeof data === 'object' && data !== null ? data : {}) as ScheduleMeetingData
}

function mergeSlots(data: ScheduleMeetingData, patch: Partial<ScheduleMeetingData>): ScheduleMeetingData {
  return {
    ...data,
    ...patch,
    who: patch.who ?? data.who,
    purpose: patch.purpose ?? data.purpose,
    date: patch.date ?? data.date,
    start_time: patch.start_time ?? data.start_time,
    end_time: patch.end_time ?? data.end_time,
  }
}

/** Derive FSM step from filled slots + tool outcomes. */
function resolveScheduleStep(data: ScheduleMeetingData): string {
  if (!data.who) return 'who'
  if (!data.purpose) return 'purpose'
  if (!data.date || !data.start_time) return 'when'
  if (!data.calendar_done || !data.task_done) return 'confirm'
  if (!data.crm_done) return 'crm'
  return 'done'
}

export async function getActiveWorkflow(userId: string): Promise<WorkflowRow | null> {
  const row = await prisma.conversationWorkflow.findFirst({
    where: { userId, status: 'active' },
    orderBy: { updatedAt: 'desc' },
  })
  if (!row) return null
  return { id: row.id, type: row.type, step: row.step, data: row.data, businessId: row.businessId }
}

export async function cancelActiveWorkflow(userId: string): Promise<void> {
  await prisma.conversationWorkflow.updateMany({
    where: { userId, status: 'active' },
    data: { status: 'cancelled', step: 'cancelled' },
  })
}

async function startWorkflow(
  userId: string,
  type: WorkflowType,
  businessId?: string | null,
  initialData: Record<string, unknown> = {},
): Promise<WorkflowRow> {
  await prisma.conversationWorkflow.updateMany({
    where: { userId, status: 'active' },
    data: { status: 'cancelled', step: 'superseded' },
  })
  const row = await prisma.conversationWorkflow.create({
    data: {
      userId,
      type,
      status: 'active',
      step: type === 'schedule_meeting' ? 'who' : 'prep',
      data: initialData as Prisma.InputJsonValue,
      businessId: businessId ?? null,
    },
  })
  return { id: row.id, type: row.type, step: row.step, data: row.data, businessId: row.businessId }
}

function scheduleReplies(step: string, data: ScheduleMeetingData): SuggestedReply[] {
  switch (step) {
    case 'who':
      return [
        { label: 'Mentor', message: 'Schedule a meeting with my mentor' },
        { label: 'Investor', message: 'Schedule a meeting with an investor' },
      ]
    case 'purpose':
      return [
        { label: 'Pitch feedback', message: 'To get feedback on my pitch' },
        { label: 'Partnership', message: 'To discuss a potential partnership' },
      ]
    case 'when':
      return [
        { label: 'Tomorrow 2pm', message: 'Tomorrow at 2pm' },
        { label: 'Friday 10am', message: 'Friday at 10am' },
        { label: 'Next Monday 3pm', message: 'Next Monday at 3pm' },
      ]
    case 'confirm':
      return [
        { label: 'Yes, book it', message: 'Yes, go ahead and book it' },
        { label: 'Change time', message: 'Actually change the time' },
      ]
    case 'crm':
      return [
        { label: 'Log in CRM', message: 'Yes, log that meeting in CRM' },
        { label: 'Skip CRM', message: 'Skip CRM for now' },
      ]
    default:
      return []
  }
}

async function enrichScheduleWithCrm(
  userId: string,
  data: ScheduleMeetingData,
  businessId: string | null,
): Promise<ScheduleMeetingData> {
  if (!data.who || data.contact_id) return data
  const m = await matchCrmContact(userId, data.who, businessId)
  if (!m) return data
  return {
    ...data,
    contact_id: m.contactId,
    crm_contact_name: m.contactName,
    crm_business_name: m.businessName,
    business_name: data.business_name ?? m.businessName,
  }
}

function workflowHint(type: string, step: string, data: ScheduleMeetingData, crmExtra = ''): string {
  if (type === 'schedule_meeting') {
    const slots = [
      data.who ? `Who: ${data.who}` : null,
      data.crm_contact_name ? `CRM match: ${data.crm_contact_name} (${data.crm_business_name})` : null,
      data.purpose ? `Purpose: ${data.purpose}` : null,
      data.date ? `When: ${data.date}${data.start_time ? ` ${data.start_time}` : ''}` : null,
    ].filter(Boolean)
    const collected = slots.length ? `\nCollected: ${slots.join(' · ')}` : ''
    const next: Record<string, string> = {
      who: 'Ask who the meeting is with (one short question). Suggest names from [CRM contacts] if listed. If the user asks an unrelated question instead, answer it first, then ask. If they deflect or seem uninterested, drop it ("I\'ll leave that for now, sir").',
      purpose: 'Ask the purpose in one phrase. If user deflects or says "I don\'t know" / "nothing" / "doesn\'t matter", drop it gracefully — do not press.',
      when: 'Ask for date and time; suggest two concrete slots from get_calendar if connected. If user pivots topic, answer their question first.',
      confirm:
        'Summarize who/purpose/when in one sentence. On confirmation call add_calendar_event and add_task in the same turn — do not ask again.',
      crm: data.contact_id
        ? `Meeting booked. Use log_crm_note on "${data.crm_contact_name}" (${data.crm_business_name}), type meeting — contact_id known.`
        : 'Meeting is booked. Offer log_crm_note (type meeting) or add_crm_contact if they are new.',
      done: 'Workflow complete.',
    }
    const toolHint = step === 'confirm' ? buildCalendarToolHint(data) : ''
    return `[Active Workflow: schedule_meeting · step=${step}]${collected}\n${next[step] ?? 'Continue the workflow.'}${crmExtra ? `\n${crmExtra}` : ''}${toolHint ? `\n${toolHint}` : ''}`
  }
  if (type === 'pitch_prep') {
    return `[Active Workflow: pitch_prep · step=${step}] Guide pitch prep: get_pitch_feedback → web_search tutorial → offer pitch recorder.`
  }
  return ''
}

export async function ensureWorkflowForSituation(
  userId: string,
  situation: AnimaSituation,
  opts: { businessId?: string | null; businessName?: string },
): Promise<WorkflowRow | null> {
  const existing = await getActiveWorkflow(userId)
  if (existing) return existing

  if (situation === 'schedule_meeting') {
    return startWorkflow(userId, 'schedule_meeting', opts.businessId, {
      business_name: opts.businessName,
    })
  }
  if (situation === 'pitch_prep') {
    return startWorkflow(userId, 'pitch_prep', opts.businessId)
  }
  return null
}

function applyScheduleMessage(data: ScheduleMeetingData, userMessage: string, step: string): ScheduleMeetingData {
  if (CHANGE_TIME_RE.test(userMessage)) {
    const { date: _d, start_time: _s, end_time: _e, calendar_done: _c, task_done: _t, ...rest } = data
    return { ...rest, calendar_done: false, task_done: false }
  }

  const full = extractMeetingFromUtterance(userMessage)
  let next = mergeSlots(data, full)

  if (step === 'who' && !next.who) {
    const w = extractWho(userMessage)
    if (w) next = mergeSlots(next, { who: w })
  }
  if (step === 'purpose' && !next.purpose) {
    const p = extractPurpose(userMessage)
    if (p) next = mergeSlots(next, { purpose: p })
  }
  if (step === 'when' || step === 'confirm') {
    next = mergeSlots(next, extractWhen(userMessage))
  }

  return next
}

export async function processWorkflowTurn(
  userId: string,
  workflow: WorkflowRow,
  userMessage: string,
  toolRuns: ToolRun[],
): Promise<{
  workflow: WorkflowRow
  hint: string
  suggestedReplies: SuggestedReply[]
  completed: boolean
}> {
  if (CANCEL_RE.test(userMessage)) {
    await cancelActiveWorkflow(userId)
    return {
      workflow: { ...workflow, step: 'cancelled' },
      hint: '[Workflow cancelled — drop the meeting topic gracefully, do not mention it again unless the user brings it up.]',
      suggestedReplies: [],
      completed: true,
    }
  }

  // Soft deflection: user said "I don't know" / "nothing" / "doesn't matter" — not engaged.
  // Cancel quietly rather than drilling the same question again.
  if (DEFLECT_RE.test(userMessage.trim().toLowerCase())) {
    await cancelActiveWorkflow(userId)
    return {
      workflow: { ...workflow, step: 'cancelled' },
      hint: '[User deflected — cancel meeting workflow quietly. Say something like "Understood, I\'ll leave that for now" and move on. Do NOT ask any more meeting questions.]',
      suggestedReplies: [],
      completed: true,
    }
  }

  if (workflow.type === 'schedule_meeting') {
    let data = applyScheduleMessage(parseData(workflow.data), userMessage, workflow.step)
    data = await enrichScheduleWithCrm(userId, data, workflow.businessId)

    for (const run of toolRuns) {
      if (run.name === 'add_calendar_event') data.calendar_done = true
      if (run.name === 'add_task') data.task_done = true
      if (run.name === 'add_crm_contact' || run.name === 'log_crm_note') data.crm_done = true
    }

    if (/\b(yes|go ahead|book it|confirm|sounds good|do it)\b/i.test(userMessage) && data.date && data.who) {
      // User confirmed — model should call tools this turn; advance only after calendar_done
    }

    if (/\b(no|skip|not now|later)\b/i.test(userMessage) && resolveScheduleStep(data) === 'crm') {
      data.crm_done = true
    }

    const step = resolveScheduleStep(data)
    let crmExtra = ''
    let suggestedReplies = scheduleReplies(step, data)
    if (step === 'who') {
      const brief = await listCrmContactsBrief(userId, workflow.businessId, 4)
      crmExtra = formatCrmContactsHint(brief)
      const fromCrm = brief.slice(0, 2).map(c => ({
        label: c.contactName,
        message: `Schedule a meeting with ${c.contactName}`,
      }))
      suggestedReplies = [...fromCrm, ...suggestedReplies].slice(0, 4)
    }

    if (step === 'done') {
      await prisma.conversationWorkflow.update({
        where: { id: workflow.id },
        data: { status: 'completed', step: 'done', data: data as Prisma.InputJsonValue },
      })
      return {
        workflow: { ...workflow, step: 'done', data },
        hint: workflowHint(workflow.type, 'done', data, crmExtra),
        suggestedReplies: [],
        completed: true,
      }
    }

    await prisma.conversationWorkflow.update({
      where: { id: workflow.id },
      data: { step, data: data as Prisma.InputJsonValue },
    })

    const updated = { ...workflow, step, data }
    return {
      workflow: updated,
      hint: workflowHint(workflow.type, step, data, crmExtra),
      suggestedReplies,
      completed: false,
    }
  }

  if (workflow.type === 'pitch_prep') {
    const hasPitchTool = toolRuns.some(r => r.name === 'get_pitch_feedback' || r.name === 'get_business_context')
    const hasSearch = toolRuns.some(r => r.name === 'web_search' || r.name === 'web_research')
    let step = workflow.step
    if (hasPitchTool && step === 'prep') step = 'tutorial'
    if (hasSearch && step === 'tutorial') step = 'practice'
    if (/\b(practice|record|run through|open pitch)\b/i.test(userMessage)) step = 'practice'
    if (/\b(done|finished|that'?s all)\b/i.test(userMessage)) step = 'done'

    const status = step === 'done' ? 'completed' : 'active'
    await prisma.conversationWorkflow.update({
      where: { id: workflow.id },
      data: { step, status },
    })

    const replies: SuggestedReply[] =
      step === 'practice'
        ? [{ label: 'Open pitch recorder', message: 'Open the pitch recorder for me' }]
        : step === 'tutorial'
          ? [{ label: 'Find a tutorial', message: 'Search for a tutorial on my weakest pitch dimension' }]
          : [{ label: 'Show pitch scores', message: 'What were my pitch scores on the last session' }]

    return {
      workflow: { ...workflow, step },
      hint: workflowHint(workflow.type, step, {}),
      suggestedReplies: replies,
      completed: step === 'done',
    }
  }

  return { workflow, hint: '', suggestedReplies: [], completed: false }
}
