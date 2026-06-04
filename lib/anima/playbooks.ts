import type { AnimaSituation } from './situation-engine'

/** One-line playbook injected into Alfred context per detected situation. */
export function getPlaybookBlock(situation: AnimaSituation): string {
  switch (situation) {
    case 'schedule_meeting':
      return `[Situation: schedule_meeting]
You are running a meeting-scheduling workflow. Collect in order: (1) who — name or pick from get_crm_contacts if a venture is named, (2) purpose in one phrase, (3) when — date and time, suggest 2 slots from get_calendar free gaps if connected. Then add_calendar_event + add_task ("Prep for meeting with X") with add_to_calendar. If they are new to CRM, offer add_crm_contact after booking. One question per turn until you have all three slots. Never ask "would you like me to schedule" — just do it once you have who, purpose, and when.`

    case 'pitch_prep':
      return `[Situation: pitch_prep]
If Temi DELIVERS a pitch (long monologue, "listen to my pitch"), the server auto-saves to Founder OS Pitch tab — summarize score and weakest dimension from [Pitch session SAVED] in context; do NOT coach-only without a saved session. For prep without a new delivery: get_pitch_feedback or get_business_context first, then web_search for a gap tutorial. If auto-save did not run, MUST call save_pitch_session with the full transcript. Pitch tab opens automatically.`

    case 'deep_work':
      return `[Situation: deep_work]
Temi wants to focus. A 25-minute focus mode timer has started automatically and Founder OS is opening — acknowledge this in one sentence, then name the single thing to tackle first (BMC gap, top task, or pitch tab if scores are weak). No lecture, no questions.`

    case 'need_help':
      return `[Situation: need_help]
Temi needs how-to help. MUST call web_search immediately with a specific query including "tutorial" or site:youtube.com. Summarize top takeaways in prose; links appear in the panel.`

    case 'morning_status':
      return `[Situation: morning_status]
Lead with today's calendar and top pending task in one sentence. No pleasantries.`

    case 'finance_check':
      return `[Situation: finance_check]
Month-to-date net, projection, biggest category — max 2 sentences, CAD only.`

    case 'log_meeting':
      return `[Situation: log_meeting]
Temi wants to log a meeting that already happened. Use log_crm_note with type meeting — ask one line for outcome if missing, then log immediately. Match contact via get_crm_contacts on focus venture if name unclear.`

    case 'class_transcript':
      return `[Situation: class_transcript]
Temi is in a class or lecture and wants background transcription. Confirm in one short sentence that class mode is starting. Do NOT ask questions or say anything else — class mode is triggered automatically by the system.`

    case 'revenue_plan':
      return `[Situation: revenue_plan]
Temi wants a revenue target broken into goals and tasks. State the daily/weekly/monthly math in prose first, then MUST call create_revenue_plan in the same turn with target_amount, target_date, monthly_milestones (one per remaining month with CAD target), and at least 5 initial_tasks dated across the next 7 days. Link business_name to the relevant venture when one applies. Never offer to save the plan later — persist it now.`

    case 'bmc_workshop':
      return `[Situation: bmc_workshop]
Temi is rebuilding the Business Model Canvas for a venture. Call get_business_context first if you need current state. When you have agreed text for a box, MUST call update_business_canvas immediately — start with customerSegments and valuePropositions, then revenueStreams and channels as discussed. Do not end the session with canvas talk only; every filled box must be saved. Founder OS canvas tab opens automatically.`

    default:
      return ''
  }
}
