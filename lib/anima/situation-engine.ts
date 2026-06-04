/** Classify what situation Temi is in — drives playbooks + workflows. */

export type AnimaSituation =
  | 'schedule_meeting'
  | 'pitch_prep'
  | 'log_meeting'
  | 'deep_work'
  | 'need_help'
  | 'morning_status'
  | 'finance_check'
  | 'class_transcript'
  | 'revenue_plan'
  | 'bmc_workshop'
  | 'general'

export type SituationDetectInput = {
  userMessage: string
  activeWorkflowType?: string | null
  hasPitchHint: boolean
  hasFocusVenture: boolean
}

const CLASS_RE =
  /\b(i'?m in (a )?class|start (class|lecture|transcript)|class (mode|notes|transcript)|lecture (mode|transcript)|taking notes for class|in a lecture)\b/i

/** Calendar / schedule queries that should be answered even mid-workflow. */
const CALENDAR_QUERY_RE =
  /\b(what (do i|'?s on|have (today|tomorrow|this week|next week|on (monday|tuesday|wednesday|thursday|friday|saturday|sunday)))|what'?s (scheduled|on my calendar|happening (today|tomorrow|this week))|my (schedule|calendar)|(what|when) (do|does|is|are) (my|the|i) (schedule|calendar|day|week|events?|tasks?))\b/i
const SCHEDULE_RE =
  /\b(schedule|book|set up|arrange|plan|organize|organise)\s+(a\s+)?(meeting|call|coffee|chat|sync|catch[- ]?up)\b/i
const MEET_WITH_RE = /\b(meet(ing)?\s+with|call\s+with)\b/i
const PITCH_RE =
  /\b(pitch practice|my pitch|pitch feedback|prepare (for )?pitch|work on (my )?pitch|pitch coach|elevator pitch|demo day prep|listen to my pitch|rate my pitch|here'?s my pitch)\b/i
const FOCUS_RE = /\b(let'?s get to work|time to work|get to work|focus mode|start working|deep work)\b/i
const HELP_RE = /\b(need help|help me|how do i|how to|show me how|tutorial|learn how)\b/i
const MORNING_RE = /\b(good\s+morning|what'?s on today|what'?s going on|morning briefing|what do i have today)\b/i
const FINANCE_RE = /\b(finance check|money situation|how am i doing financially|spending this month|my finances)\b/i
const LOG_MEETING_RE =
  /\b(log (that |the )?meeting|add (that |the )?meeting to crm|record (that |the )?meeting|meeting notes for)\b/i
const REVENUE_PLAN_RE =
  /\b(make|earn|reach|hit)\s+\$?\d|(\d{2,})\s*(k|thousand|million)\b|by (the )?end of (the )?year|revenue (goal|plan|target)|action plans? and goals?|goals? and tasks|break (it |this )?down|how much (do i|should i) (need to )?make (a |each )?day\b/i
const BMC_WORKSHOP_RE =
  /\b(business model canvas|\bbmc\b|rebuild (the )?canvas|update (the )?canvas|do (the )?bmc|let'?s do (the )?bmc|work on (the )?canvas|customer segments?|value prop(osition)?)\b/i

export function detectSituation(input: SituationDetectInput): AnimaSituation {
  const msg = input.userMessage.toLowerCase().trim()
  if (!msg) return 'general'

  // Active workflow: let through pivot intents so users can ask questions mid-flow.
  // Calendar queries and morning briefings get answered even when a workflow is running;
  // the workflow stays active in DB and resumes next turn.
  if (input.activeWorkflowType === 'schedule_meeting' || input.activeWorkflowType === 'pitch_prep') {
    const isPivot =
      MORNING_RE.test(msg) ||
      CALENDAR_QUERY_RE.test(msg) ||
      CLASS_RE.test(msg)
    if (!isPivot) return input.activeWorkflowType as AnimaSituation
    // Fall through to normal detection — workflow hint still included by alfred route
  }

  if (CLASS_RE.test(msg)) return 'class_transcript'
  if (LOG_MEETING_RE.test(msg)) return 'log_meeting'

  if (SCHEDULE_RE.test(msg) || (MEET_WITH_RE.test(msg) && /\b(schedule|book|set up|arrange)\b/i.test(msg))) {
    return 'schedule_meeting'
  }
  if (PITCH_RE.test(msg) || (input.hasPitchHint && /\b(pitch|founder|venture|startup)\b/i.test(msg))) {
    return 'pitch_prep'
  }
  if (FOCUS_RE.test(msg)) return 'deep_work'
  if (HELP_RE.test(msg)) return 'need_help'
  if (MORNING_RE.test(msg)) return 'morning_status'
  if (FINANCE_RE.test(msg)) return 'finance_check'
  if (REVENUE_PLAN_RE.test(msg)) return 'revenue_plan'
  if (BMC_WORKSHOP_RE.test(msg) || (input.hasFocusVenture && /\b(canvas|segments?|value prop)\b/i.test(msg))) {
    return 'bmc_workshop'
  }

  return 'general'
}
