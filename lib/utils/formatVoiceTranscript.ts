import { format } from 'date-fns'

export type ClassDataForCopy = {
  subject: string
  summary: string
  topics: string[]
  keyPoints: string[]
  notes: string
  transcript: string
  tasksCreated: string[]
}

export type TurnForCopy = {
  userText: string
  alfredText: string
  actions: string[]
  classData?: ClassDataForCopy
}

/** Strip ElevenLabs speech markers from display / copy text. */
export function stripSpeechMarkers(text: string): string {
  return text.replace(/\[[a-z][a-z\s]{0,30}\]/gi, '').replace(/\s{2,}/g, ' ').trim()
}

function formatClassTurn(cd: ClassDataForCopy): string {
  const lines = [
    'Anima',
    cd.summary,
    '',
    'TOPICS',
    ...cd.topics.map(t => `• ${t}`),
    '',
    'KEY POINTS',
    ...cd.keyPoints.map(kp => `• ${kp}`),
  ]
  if (cd.tasksCreated.length > 0) {
    lines.push('', ...cd.tasksCreated.map(t => `✓ Task created: ${t}`))
  }
  if (cd.notes) {
    lines.push('', 'NOTES', cd.notes)
  }
  if (cd.transcript) {
    lines.push('', 'TRANSCRIPT', cd.transcript)
  }
  return lines.join('\n')
}

/** Plain-text export matching the voice panel layout (You / Anima / ✓ actions). */
export function formatTurnsForCopy(turns: TurnForCopy[]): string {
  const blocks = turns.map(turn => {
    if (turn.classData) return formatClassTurn(turn.classData)

    const parts: string[] = []
    if (turn.userText) {
      parts.push('You', `"${turn.userText}"`, '')
    }
    if (turn.alfredText) {
      parts.push('Anima', stripSpeechMarkers(turn.alfredText))
    }
    if (turn.actions.length > 0) {
      parts.push('', ...turn.actions.map(a => `✓ ${a}`))
    }
    return parts.join('\n')
  })

  return blocks.join('\n\n---\n\n')
}

/** Filename helper for class-note downloads (shared with copy flow). */
export function classNotesFilename(subject: string): string {
  return `${subject.replace(/[^a-z0-9]/gi, '_')}_${format(new Date(), 'yyyy-MM-dd')}.txt`
}
