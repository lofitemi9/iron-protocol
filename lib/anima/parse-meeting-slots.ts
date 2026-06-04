/**
 * Natural-language slot extraction for schedule_meeting workflow (America/Toronto).
 */

import { addDays, format, parseISO } from 'date-fns'

export type MeetingSlots = {
  who?: string
  purpose?: string
  date?: string
  start_time?: string
  end_time?: string
  business_name?: string
}

const TZ = 'America/Toronto'

export function torontoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
}

function torontoDateAddDays(baseYmd: string, days: number): string {
  const d = parseISO(`${baseYmd}T12:00:00`)
  return format(addDays(d, days), 'yyyy-MM-dd')
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
}

function nextWeekday(baseYmd: string, targetDow: number, forceNext = false): string {
  const d = parseISO(`${baseYmd}T12:00:00`)
  const cur = d.getDay()
  let add = (targetDow - cur + 7) % 7
  if (add === 0 && forceNext) add = 7
  if (add === 0 && !forceNext) add = 0
  return format(addDays(d, add), 'yyyy-MM-dd')
}

/** Phrases that look like answers but are not contact names. */
const VAGUE_ANSWER_RE =
  /^(i'?m?\s*(not sure|don'?t\s*know|don'?t\s*care|have no idea)|nothing|nothing crazy|doesn'?t matter|not sure|whatever|forget it|nvm|idk|n\/a|just|not really|not much|i don'?t (know|care)|who knows|hard to say|no idea|maybe|perhaps|not important|something|anything|someone|a person|a guy|a girl|a woman|a man|her|him|them|they|she|he|it|i|me|that person)$/i

export function extractWho(text: string): string | null {
  const withMatch = text.match(
    /\b(?:with|meet(?:ing)?\s+with|call\s+with|see)\s+([a-zA-Z][a-zA-Z\s.'-]{1,48}?)(?:\s+(?:about|regarding|on|at|tomorrow|today|next|this|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d)|[.,!?]|$)/i,
  )
  if (withMatch) return withMatch[1].trim().replace(/[.,!?]+$/, '')

  const scheduleMatch = text.match(
    /\bschedule\s+(?:a\s+)?meeting\s+with\s+([a-zA-Z][a-zA-Z\s.'-]{1,48})/i,
  )
  if (scheduleMatch) return scheduleMatch[1].trim().replace(/[.,!?]+$/, '')

  // Fallback: only accept short noun-phrase-style text, not conversational sentences
  if (
    text.length >= 2 &&
    text.length < 40 &&
    !VAGUE_ANSWER_RE.test(text.trim().toLowerCase()) &&
    !/\?/.test(text) &&
    !/\b(schedule|meeting|book|tomorrow|today|friday|monday|yes|no|at\s+\d|i\s+was|i\s+am|i'?m|that'?s|talking|saying|thinking|going|doing|what|why|how|when|where)\b/i.test(text)
  ) {
    return text.trim()
  }
  return null
}

export function extractPurpose(text: string): string | null {
  const about = text.match(/\b(?:about|regarding|re:|to discuss|for)\s+(.{3,100}?)(?:\s+(?:on|at|tomorrow|today|next|monday|tuesday|wednesday|thursday|friday)|[.,!?]|$)/i)
  if (about) return about[1].trim().replace(/[.,!?]+$/, '')

  // Reject vague non-answers before the catch-all fallback
  if (VAGUE_ANSWER_RE.test(text.trim().toLowerCase())) return null

  if (text.length >= 4 && text.length < 120 && !/\b(at\s+\d|tomorrow|today)\b/i.test(text)) {
    return text.trim()
  }
  return null
}

export function extractWhen(text: string, baseDate = torontoToday()): Partial<MeetingSlots> {
  const out: Partial<MeetingSlots> = {}
  const lower = text.toLowerCase()

  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/)
  if (iso) out.date = iso[1]

  if (!out.date) {
    if (/\btoday\b/i.test(lower)) out.date = baseDate
    else if (/\btomorrow\b/i.test(lower)) out.date = torontoDateAddDays(baseDate, 1)
    else if (/\bday after tomorrow\b/i.test(lower)) out.date = torontoDateAddDays(baseDate, 2)
    else if (/\bnext week\b/i.test(lower)) out.date = torontoDateAddDays(baseDate, 7)
    else {
      const dayMatch = lower.match(/\b(?:this\s+|next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/)
      if (dayMatch) {
        const dow = WEEKDAYS[dayMatch[1]!]!
        const forceNext = /\bnext\b/.test(dayMatch[0] ?? '')
        out.date = nextWeekday(baseDate, dow, forceNext)
      }
    }
  }

  const time12 = text.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i)
  if (time12) {
    let h = parseInt(time12[1], 10)
    const m = time12[2] ? parseInt(time12[2], 10) : 0
    const pm = time12[3].toLowerCase().startsWith('p')
    if (pm && h < 12) h += 12
    if (!pm && h === 12) h = 0
    out.start_time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  } else {
    const time24 = text.match(/\b(?:at\s+)?(\d{1,2}):(\d{2})\b/)
    if (time24) {
      out.start_time = `${String(parseInt(time24[1], 10)).padStart(2, '0')}:${time24[2]}`
    }
  }

  if (out.start_time && !out.end_time) {
    const [h, m] = out.start_time.split(':').map(Number)
    const endH = (h + 1) % 24
    out.end_time = `${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  }

  return out
}

/** One-shot parse for "schedule meeting with X tomorrow at 2pm about Y". */
export function extractMeetingFromUtterance(text: string): MeetingSlots {
  const who = extractWho(text)
  const when = extractWhen(text)
  let purpose = extractPurpose(text)

  if (purpose && who && purpose.toLowerCase().includes(who.toLowerCase())) {
    purpose = extractPurpose(text.replace(new RegExp(who, 'i'), '')) ?? purpose
  }

  return { who: who ?? undefined, purpose: purpose ?? undefined, ...when }
}

export function buildCalendarToolHint(slots: MeetingSlots): string {
  if (!slots.who || !slots.date) return ''
  const title = `Meeting with ${slots.who}${slots.purpose ? `: ${slots.purpose}` : ''}`
  const start = slots.start_time ?? '10:00'
  const end = slots.end_time ?? (() => {
    const [h, m] = start.split(':').map(Number)
    return `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  })()
  return `[Workflow tool payload]
add_calendar_event: title="${title}", date="${slots.date}", start_time="${start}", end_time="${end}"
add_task: title="Prep: ${slots.purpose || `meeting with ${slots.who}`}", add_to_calendar=false, priority="high", category="entrepreneurship"${slots.business_name ? `, business_name="${slots.business_name}"` : ''}`
}
