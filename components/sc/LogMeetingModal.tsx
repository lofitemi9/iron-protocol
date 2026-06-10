'use client'

import { useState } from 'react'
import { X, Loader2, ClipboardPaste, Check, Calendar, User, UserPlus } from 'lucide-react'
import { motion } from 'framer-motion'
import { SC as C } from '@/lib/sc-theme'

type NextStep = { person: string; items: string[] }
type Parsed = {
  clientName: string | null
  date: string | null
  quickRecap: string
  summary: string
  keyPoints: string[]
  nextSteps: NextStep[]
  suggestedFollowUp: { title: string; daysFromNow: number } | null
}
type ParseResponse = {
  parsed: Parsed
  matchedContactId: string | null
  matchedContactName: string | null
  contacts: { id: string; name: string }[]
}

function addDays(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000)
  return d.toISOString().split('T')[0]!
}

// Does this next-steps group belong to the client (vs the advisor)?
// Token containment both ways, e.g. "Ada" ↔ "Ada Okonkwo".
function isClientPerson(person: string, clientName: string | null): boolean {
  if (!clientName) return false
  const a = person.toLowerCase().split(/\s+/).filter(Boolean)
  const b = clientName.toLowerCase().split(/\s+/).filter(Boolean)
  return a.some(t => b.some(u => u.startsWith(t) || t.startsWith(u)))
}

export default function LogMeetingModal({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void }) {
  const [step, setStep] = useState<'paste' | 'preview' | 'done'>('paste')
  const [text, setText] = useState('')
  const [parsing, setParsing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ParseResponse | null>(null)
  const [contactId, setContactId] = useState<string | null>(null)
  const [createNewClient, setCreateNewClient] = useState(false)
  const [createReminder, setCreateReminder] = useState(false)
  const [remindDate, setRemindDate] = useState('')
  const [checkedTasks, setCheckedTasks] = useState<Set<string>>(new Set())

  const parse = async () => {
    if (!text.trim()) return
    setParsing(true)
    setError('')
    try {
      const res = await fetch('/api/sc/meetings/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error === 'not_a_meeting'
          ? "That doesn't look like a meeting summary. Paste the full Zoom recap email."
          : data.error === 'parse_failed'
            ? 'Could not parse that text — try pasting the full email body.'
            : 'Something went wrong. Try again.')
        return
      }
      const r = data as ParseResponse
      setResult(r)
      setContactId(r.matchedContactId)
      setCreateNewClient(false)
      if (r.parsed.suggestedFollowUp) {
        setCreateReminder(true)
        setRemindDate(addDays(r.parsed.suggestedFollowUp.daysFromNow))
      }
      // Default-check every action item — they route to the right place on save
      setCheckedTasks(new Set(r.parsed.nextSteps.flatMap(ns => ns.items)))
      setStep('preview')
    } catch {
      setError('Network error. Try again.')
    } finally {
      setParsing(false)
    }
  }

  const toggleTask = (item: string) => {
    setCheckedTasks(prev => {
      const next = new Set(prev)
      if (next.has(item)) next.delete(item)
      else next.add(item)
      return next
    })
  }

  const save = async () => {
    if (!result) return
    setSaving(true)
    setError('')
    try {
      // Route checked items: the client's own action items go to their profile;
      // everyone else's (the advisor's) go to his task list + the profile.
      const clientName = result.parsed.clientName
      const clientTaskTitles: string[] = []
      const advisorTaskTitles: string[] = []
      for (const ns of result.parsed.nextSteps) {
        const isClient = isClientPerson(ns.person, clientName)
        for (const item of ns.items) {
          if (!checkedTasks.has(item)) continue
          if (isClient) clientTaskTitles.push(item)
          else advisorTaskTitles.push(item)
        }
      }

      const res = await fetch('/api/sc/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId,
          newClientName: createNewClient && !contactId ? clientName ?? undefined : undefined,
          date: result.parsed.date,
          quickRecap: result.parsed.quickRecap,
          summary: result.parsed.summary,
          keyPoints: result.parsed.keyPoints,
          createReminder: createReminder && !!remindDate,
          reminderTitle: result.parsed.suggestedFollowUp?.title ?? 'Follow up after meeting',
          remindAt: createReminder && remindDate ? new Date(remindDate + 'T09:00:00').toISOString() : undefined,
          clientTaskTitles,
          advisorTaskTitles,
        }),
      })
      if (!res.ok) {
        setError('Save failed. Try again.')
        return
      }
      setStep('done')
      onSaved?.()
    } catch {
      setError('Network error. Try again.')
    } finally {
      setSaving(false)
    }
  }

  const label = (t: string) => (
    <p className="text-[10px] font-bold tracking-[0.15em] uppercase mb-1.5" style={{ color: C.goldDim }}>{t}</p>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.7)' }} onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
        className="relative w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl p-6 space-y-4"
        style={{ background: C.panel, backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', border: `1px solid ${C.border}`, zIndex: 1 }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-bold tracking-wide flex items-center gap-2" style={{ color: C.gold }}>
            <ClipboardPaste size={15} />
            Log Meeting
          </h2>
          <button onClick={onClose}><X size={16} style={{ color: C.textDim }} /></button>
        </div>

        {step === 'paste' && (
          <>
            <p className="text-xs leading-relaxed" style={{ color: C.textDim }}>
              Paste the Zoom meeting summary email below. It will be parsed, matched to a client,
              and saved to their timeline — with optional follow-up reminder and tasks.
            </p>
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Paste the full Zoom recap email here…"
              rows={10}
              className="w-full bg-transparent outline-none text-xs resize-none leading-relaxed"
              style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px', color: C.text }}
            />
            {error && <p className="text-xs" style={{ color: C.red }}>{error}</p>}
            <button
              onClick={parse}
              disabled={parsing || !text.trim()}
              className="w-full py-2.5 rounded-xl text-sm font-bold tracking-wide disabled:opacity-40 transition-all flex items-center justify-center gap-2"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
            >
              {parsing ? <><Loader2 size={14} className="animate-spin" /> Parsing…</> : 'Parse Meeting'}
            </button>
          </>
        )}

        {step === 'preview' && result && (
          <>
            {/* Client match */}
            <div>
              {label('Client')}
              {contactId ? (
                <div className="flex items-center gap-2 text-sm" style={{ color: C.text }}>
                  <User size={13} style={{ color: C.gold }} />
                  {result.contacts.find(c => c.id === contactId)?.name ?? result.matchedContactName}
                  <button onClick={() => setContactId(null)} className="text-[10px] underline" style={{ color: C.textDim }}>change</button>
                </div>
              ) : createNewClient && result.parsed.clientName ? (
                <div className="flex items-center gap-2 text-sm" style={{ color: C.text }}>
                  <UserPlus size={13} style={{ color: C.green }} />
                  {result.parsed.clientName}
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold" style={{ background: 'rgba(34,197,94,0.10)', color: C.green }}>
                    new client
                  </span>
                  <button onClick={() => setCreateNewClient(false)} className="text-[10px] underline" style={{ color: C.textDim }}>change</button>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs" style={{ color: C.amber }}>
                    {result.parsed.clientName ? `"${result.parsed.clientName}" isn't in your CRM yet:` : 'Pick the client this meeting was with (optional):'}
                  </p>
                  {result.parsed.clientName && (
                    <button
                      onClick={() => setCreateNewClient(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all hover:opacity-85"
                      style={{ background: 'rgba(34,197,94,0.10)', border: '1px solid rgba(34,197,94,0.30)', color: C.green }}
                    >
                      <UserPlus size={11} />
                      Add &quot;{result.parsed.clientName}&quot; as a new client
                    </button>
                  )}
                  {result.contacts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 items-center">
                      <span className="text-[10px]" style={{ color: C.textDim }}>or link to:</span>
                      {result.contacts.map(c => (
                        <button key={c.id} onClick={() => setContactId(c.id)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all"
                          style={{ border: `1px solid ${C.border}`, color: C.textDim }}>
                          {c.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Recap */}
            <div>
              {label('Recap')}
              <p className="text-xs leading-relaxed" style={{ color: C.text }}>{result.parsed.quickRecap}</p>
            </div>

            {/* Key points */}
            {result.parsed.keyPoints.length > 0 && (
              <div>
                {label('Key points')}
                <ul className="space-y-1">
                  {result.parsed.keyPoints.map((k, i) => (
                    <li key={i} className="text-xs flex gap-2" style={{ color: C.slate }}>
                      <span style={{ color: C.goldDim }}>·</span>{k}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Action items — routed by person */}
            {result.parsed.nextSteps.length > 0 && (
              <div>
                {label('Action items')}
                <div className="space-y-3">
                  {result.parsed.nextSteps.map((ns, i) => {
                    const isClient = isClientPerson(ns.person, result.parsed.clientName)
                    const hasClientRecord = !!contactId || (createNewClient && !!result.parsed.clientName)
                    return (
                      <div key={i}>
                        <div className="flex items-center gap-2 mb-1">
                          <p className="text-[11px] font-semibold" style={{ color: C.goldDim }}>{ns.person}</p>
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full font-bold tracking-wide"
                            style={isClient
                              ? { background: 'rgba(96,165,250,0.10)', color: C.blue }
                              : { background: C.goldFaint, color: C.gold }}>
                            {isClient
                              ? (hasClientRecord ? "→ saved to client's profile" : '→ needs a client link to save')
                              : "→ your tasks" + (hasClientRecord ? ' + their profile' : '')}
                          </span>
                        </div>
                        {ns.items.map((item, j) => (
                          <button key={j} onClick={() => toggleTask(item)}
                            className="w-full flex items-start gap-2 text-left text-xs py-1 px-2 rounded-lg transition-colors hover:bg-white/[0.03]"
                            style={{ color: checkedTasks.has(item) ? C.text : C.textDim }}>
                            <span className="w-3.5 h-3.5 rounded flex-shrink-0 flex items-center justify-center mt-px"
                              style={{ border: `1px solid ${checkedTasks.has(item) ? C.gold : C.border}`, background: checkedTasks.has(item) ? C.goldFaint : 'transparent' }}>
                              {checkedTasks.has(item) && <Check size={9} style={{ color: C.gold }} />}
                            </span>
                            {item}
                          </button>
                        ))}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Follow-up reminder */}
            <div>
              {label('Follow-up reminder')}
              <div className="flex items-center gap-3 flex-wrap">
                <button onClick={() => setCreateReminder(v => !v)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all"
                  style={{
                    background: createReminder ? C.goldFaint : 'transparent',
                    border: `1px solid ${createReminder ? C.gold : C.border}`,
                    color: createReminder ? C.gold : C.textDim,
                  }}>
                  <Calendar size={11} />
                  {createReminder ? 'Reminder on' : 'No reminder'}
                </button>
                {createReminder && (
                  <input type="date" value={remindDate} onChange={e => setRemindDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    className="rounded-lg px-3 py-1.5 text-xs outline-none"
                    style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text, colorScheme: 'dark' }} />
                )}
              </div>
            </div>

            {error && <p className="text-xs" style={{ color: C.red }}>{error}</p>}

            <div className="flex gap-2">
              <button onClick={() => { setStep('paste'); setError('') }}
                className="px-4 py-2.5 rounded-xl text-xs font-bold transition-all"
                style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}>
                Back
              </button>
              <button onClick={save} disabled={saving}
                className="flex-1 py-2.5 rounded-xl text-sm font-bold tracking-wide disabled:opacity-40 transition-all flex items-center justify-center gap-2"
                style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
                {saving ? <><Loader2 size={14} className="animate-spin" /> Saving…</> : 'Save Meeting'}
              </button>
            </div>
          </>
        )}

        {step === 'done' && (
          <div className="text-center py-8 space-y-3">
            <div className="w-12 h-12 rounded-full mx-auto flex items-center justify-center"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}` }}>
              <Check size={20} style={{ color: C.gold }} />
            </div>
            <p className="text-sm font-semibold" style={{ color: C.text }}>Meeting logged</p>
            <p className="text-xs" style={{ color: C.textDim }}>
              Saved to the client timeline{checkedTasks.size > 0 ? ` · ${checkedTasks.size} task${checkedTasks.size > 1 ? 's' : ''} created` : ''}{createReminder && remindDate ? ' · reminder set' : ''}.
            </p>
            <button onClick={onClose}
              className="px-6 py-2 rounded-xl text-xs font-bold transition-all"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
              Done
            </button>
          </div>
        )}
      </motion.div>
    </div>
  )
}
