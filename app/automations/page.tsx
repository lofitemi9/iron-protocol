'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Workflow, Plus, Trash2, Pencil, ChevronDown, ChevronUp, X, Check,
  Globe, PanelsTopLeft, Sparkles, Timer, Smartphone, Newspaper, Wrench, Zap,
  Play, Loader2, Mic,
} from 'lucide-react'

// ── Types (mirror lib/automations/catalog.ts) ─────────────────────────────────

type CatalogParam = { key: string; label: string; type: 'text' | 'url' | 'page' | 'number' | 'tool'; required: boolean; placeholder?: string }
type ToolParamInfo = { key: string; label: string; required: boolean; type: 'string' | 'number' }
type ToolOption = { name: string; label: string; description: string; params: ToolParamInfo[] }
type CatalogEntry = { kind: string; label: string; description: string; icon: string; requirement: string; params: CatalogParam[] }
type Step = { kind: string } & Record<string, unknown>
type Automation = {
  id: string; name: string; triggers: string[]; steps: Step[]
  enabled: boolean; runCount: number; lastRunAt: string | null
}
type Draft = { id?: string; name: string; triggers: string[]; steps: Step[]; enabled: boolean }

const ACCENT = 'var(--user-accent, #C8A048)'
const CARD: React.CSSProperties = { background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.07)' }
const TEXT = 'rgba(235,240,248,0.92)'
const DIM = 'rgba(148,163,184,0.75)'
const FAINT = 'rgba(148,163,184,0.5)'

const ICONS: Record<string, React.ComponentType<{ size?: number }>> = {
  Globe, PanelsTopLeft, Sparkles, Timer, Smartphone, Newspaper, Wrench, Workflow, Zap, Mic,
}
function StepIcon({ name, size = 14 }: { name?: string; size?: number }) {
  const I = (name && ICONS[name]) || Zap
  return <I size={size} />
}

const EXAMPLE: Draft = {
  name: "Let's get to work",
  triggers: ["let's get to work", 'time to work'],
  steps: [
    { kind: 'open_website', site: 'cnbc.com' },
    { kind: 'brief', topic: 'my calendar and the most important updates for today' },
  ],
  enabled: true,
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AutomationsPage() {
  const [automations, setAutomations] = useState<Automation[]>([])
  const [catalog, setCatalog] = useState<CatalogEntry[]>([])
  const [pages, setPages] = useState<{ label: string; path: string }[]>([])
  const [tools, setTools] = useState<ToolOption[]>([])
  const [pushDevices, setPushDevices] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [testing, setTesting] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<{ id: string; text: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const [aRes, cRes] = await Promise.all([
        fetch('/api/automations'),
        fetch('/api/automations/catalog'),
      ])
      if (aRes.ok) {
        const d = await aRes.json()
        setAutomations(d.automations ?? [])
      }
      if (cRes.ok) {
        const d = await cRes.json()
        setCatalog(d.catalog ?? [])
        setPages(d.pages ?? [])
        setTools(d.tools ?? [])
        setPushDevices(typeof d.pushDevices === 'number' ? d.pushDevices : null)
      }
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { load() }, [load])

  const save = async () => {
    if (!draft) return
    setError('')
    if (!draft.name.trim()) { setError('Give it a name.'); return }
    if (!draft.triggers.length) { setError('Add at least one trigger phrase.'); return }
    if (!draft.steps.length) { setError('Add at least one step.'); return }
    for (const step of draft.steps) {
      const entry = catalog.find(c => c.kind === step.kind)
      for (const p of entry?.params ?? []) {
        if (p.required && !String(step[p.key] ?? '').trim()) {
          setError(`"${entry?.label}" needs ${p.label.toLowerCase()}.`)
          return
        }
      }
      if (step.kind === 'run_tool') {
        const sel = tools.find(t => t.name === String(step.tool ?? ''))
        const stepParams = (step.params ?? {}) as Record<string, unknown>
        for (const tp of sel?.params ?? []) {
          if (tp.required && !String(stepParams[tp.key] ?? '').trim()) {
            setError(`"${sel?.label}" needs "${tp.label}" filled in.`)
            return
          }
        }
      }
    }
    setSaving(true)
    try {
      const body = JSON.stringify({ name: draft.name.trim(), triggers: draft.triggers, steps: draft.steps, enabled: draft.enabled })
      const res = draft.id
        ? await fetch(`/api/automations/${draft.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body })
        : await fetch('/api/automations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
      if (!res.ok) {
        const d = await res.json().catch(() => null)
        setError(d?.error || 'Could not save — try again.')
        return
      }
      setDraft(null)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const toggleEnabled = async (a: Automation) => {
    setAutomations(prev => prev.map(x => x.id === a.id ? { ...x, enabled: !x.enabled } : x))
    await fetch(`/api/automations/${a.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: a.name, triggers: a.triggers, steps: a.steps, enabled: !a.enabled }),
    })
    load()
  }

  const remove = async (a: Automation) => {
    if (!confirm(`Delete "${a.name}"?`)) return
    await fetch(`/api/automations/${a.id}`, { method: 'DELETE' })
    load()
  }

  const testRun = async (a: Automation) => {
    setTesting(a.id)
    setTestResult(null)
    try {
      const res = await fetch('/api/alfred', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: a.triggers[0],
          localDate: new Date().toISOString().slice(0, 10),
          localHour: new Date().getHours(),
        }),
      })
      const d = await res.json().catch(() => null)
      // Make the test behave like a real spoken run — apply the UI commands
      // (command mode, navigation, opening links) via the voice UI's handler.
      if (d?.uiCommands?.length) {
        window.dispatchEvent(new CustomEvent('alfred:apply-ui-commands', { detail: d.uiCommands }))
      }
      setTestResult({ id: a.id, text: d?.response || 'No response — check the voice assistant.' })
    } catch {
      setTestResult({ id: a.id, text: 'Test failed — try again.' })
    } finally {
      setTesting(null)
    }
  }

  // ── Editor helpers ──────────────────────────────────────────────────────────

  const addStep = (idx: number) => {
    if (!draft || !catalog.length) return
    const first = catalog[0]!
    const step: Step = { kind: first.kind }
    for (const p of first.params) step[p.key] = ''
    const steps = [...draft.steps]
    steps.splice(idx, 0, step)
    setDraft({ ...draft, steps })
  }
  const setStepKind = (i: number, kind: string) => {
    if (!draft) return
    const entry = catalog.find(c => c.kind === kind)
    const step: Step = { kind }
    for (const p of entry?.params ?? []) step[p.key] = ''
    const steps = [...draft.steps]
    steps[i] = step
    setDraft({ ...draft, steps })
  }
  const setStepParam = (i: number, key: string, value: unknown) => {
    if (!draft) return
    const steps = [...draft.steps]
    steps[i] = { ...steps[i]!, [key]: value }
    // picking a different tool resets its inputs — they belong to the old tool
    if (key === 'tool') steps[i] = { kind: 'run_tool', tool: value as string }
    setDraft({ ...draft, steps })
  }
  const setStepToolParam = (i: number, key: string, value: unknown) => {
    if (!draft) return
    const steps = [...draft.steps]
    const prev = (steps[i]!.params ?? {}) as Record<string, unknown>
    steps[i] = { ...steps[i]!, params: { ...prev, [key]: value } }
    setDraft({ ...draft, steps })
  }
  const moveStep = (i: number, dir: -1 | 1) => {
    if (!draft) return
    const j = i + dir
    if (j < 0 || j >= draft.steps.length) return
    const steps = [...draft.steps]
    const tmp = steps[i]!; steps[i] = steps[j]!; steps[j] = tmp
    setDraft({ ...draft, steps })
  }

  const stepSummary = (step: Step) => {
    const entry = catalog.find(c => c.kind === step.kind)
    const firstParam = entry?.params[0]?.key
    let v = firstParam ? String(step[firstParam] ?? '') : ''
    if (step.kind === 'run_tool') v = tools.find(t => t.name === v)?.label ?? v
    return v ? `${entry?.label ?? step.kind} · ${v}` : entry?.label ?? step.kind
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen space-y-5">
      <div className="flex items-center gap-3">
        <Workflow size={20} style={{ color: ACCENT }} />
        <div className="flex-1">
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: TEXT }}>Automations</h1>
          <p className="text-xs mt-0.5" style={{ color: DIM }}>
            Teach your assistant a routine — say a phrase, and your sequence runs.
          </p>
        </div>
        {!draft && (
          <button
            onClick={() => setDraft({ name: '', triggers: [], steps: [], enabled: true })}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-opacity hover:opacity-90"
            style={{ background: 'rgba(200,160,72,0.12)', border: `1px solid ${ACCENT}`, color: ACCENT }}
          >
            <Plus size={14} /> New automation
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-20" style={{ color: FAINT }}>
          <Loader2 size={16} className="animate-spin" /> <span className="text-xs">Loading…</span>
        </div>
      ) : draft ? (
        /* ── Editor: trigger node → connector → step nodes ── */
        <div className="rounded-2xl p-5 space-y-5 max-w-2xl" style={CARD}>
          <div className="flex items-center justify-between">
            <input
              value={draft.name}
              onChange={e => setDraft({ ...draft, name: e.target.value })}
              placeholder="Name this routine (e.g. Morning kickoff)"
              className="flex-1 bg-transparent text-base font-bold outline-none"
              style={{ color: TEXT }}
              maxLength={60}
            />
            <button onClick={() => { setDraft(null); setError('') }} className="p-1.5 rounded-lg hover:opacity-70" style={{ color: FAINT }} aria-label="Cancel">
              <X size={16} />
            </button>
          </div>

          {/* Trigger node */}
          <div className="rounded-2xl p-4 space-y-2.5" style={{ background: 'rgba(200,160,72,0.05)', border: `1px solid rgba(200,160,72,0.25)` }}>
            <div className="flex items-center gap-2">
              <Mic size={13} style={{ color: ACCENT }} />
              <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: ACCENT }}>When I say…</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {draft.triggers.map(t => (
                <span key={t} className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium" style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.3)', color: TEXT }}>
                  &ldquo;{t}&rdquo;
                  <button onClick={() => setDraft({ ...draft, triggers: draft.triggers.filter(x => x !== t) })} className="hover:opacity-70" aria-label={`Remove ${t}`}>
                    <X size={11} />
                  </button>
                </span>
              ))}
              {draft.triggers.length < 5 && (
                <input
                  placeholder={draft.triggers.length ? 'Another phrase…' : 'e.g. let’s get to work'}
                  className="bg-transparent text-[11px] outline-none px-1 py-1 min-w-[140px]"
                  style={{ color: TEXT }}
                  maxLength={80}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      const v = (e.target as HTMLInputElement).value.trim().toLowerCase()
                      if (v.length >= 4 && !draft.triggers.includes(v)) {
                        setDraft({ ...draft, triggers: [...draft.triggers, v] })
                      }
                      ;(e.target as HTMLInputElement).value = ''
                    }
                  }}
                />
              )}
            </div>
            <p className="text-[10px]" style={{ color: FAINT }}>Press Enter to add a phrase · 4+ characters · works mid-sentence</p>
          </div>

          {/* Steps tree */}
          {draft.steps.map((step, i) => {
            const entry = catalog.find(c => c.kind === step.kind)
            return (
              <div key={i}>
                {/* connector */}
                <div className="flex flex-col items-center -my-1">
                  <div className="w-px h-4" style={{ background: 'rgba(200,160,72,0.35)' }} />
                  <ChevronDown size={12} style={{ color: 'rgba(200,160,72,0.5)' }} />
                </div>
                <div className="rounded-2xl p-4 space-y-3" style={CARD}>
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-bold flex-shrink-0" style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.25)', color: ACCENT }}>
                      {i + 1}
                    </span>
                    <div className="flex items-center gap-1.5" style={{ color: ACCENT }}>
                      <StepIcon name={entry?.icon} />
                    </div>
                    <select
                      value={step.kind}
                      onChange={e => setStepKind(i, e.target.value)}
                      className="flex-1 bg-transparent text-sm font-semibold outline-none appearance-none cursor-pointer"
                      style={{ color: TEXT }}
                    >
                      {catalog.map(c => (
                        <option key={c.kind} value={c.kind} style={{ background: '#0B0F1C' }}>{c.label}</option>
                      ))}
                    </select>
                    <button onClick={() => moveStep(i, -1)} disabled={i === 0} className="p-1 rounded hover:opacity-70 disabled:opacity-25" style={{ color: DIM }} aria-label="Move up"><ChevronUp size={14} /></button>
                    <button onClick={() => moveStep(i, 1)} disabled={i === draft.steps.length - 1} className="p-1 rounded hover:opacity-70 disabled:opacity-25" style={{ color: DIM }} aria-label="Move down"><ChevronDown size={14} /></button>
                    <button onClick={() => setDraft({ ...draft, steps: draft.steps.filter((_, j) => j !== i) })} className="p-1 rounded hover:opacity-70" style={{ color: 'rgba(239,68,68,0.7)' }} aria-label="Delete step"><Trash2 size={13} /></button>
                  </div>
                  {entry?.description && <p className="text-[10px] ml-8" style={{ color: FAINT }}>{entry.description}</p>}
                  {step.kind === 'ping_phone' && pushDevices !== null && (
                    <p className="text-[10px] ml-8 font-semibold" style={{ color: pushDevices > 0 ? 'rgba(34,197,94,0.8)' : 'rgba(245,158,11,0.85)' }}>
                      {pushDevices > 0
                        ? `${pushDevices} device${pushDevices === 1 ? '' : 's'} linked — pings will arrive there`
                        : 'No device linked yet — this step will do nothing until you open Manifest on your phone and enable notifications'}
                    </p>
                  )}
                  {(entry?.params ?? []).map(p => (
                    <div key={p.key} className="ml-8 space-y-1">
                      <label className="text-[10px] font-semibold" style={{ color: DIM }}>{p.label}{p.required ? '' : ' (optional)'}</label>
                      {p.type === 'page' ? (
                        <select
                          value={String(step[p.key] ?? '')}
                          onChange={e => setStepParam(i, p.key, e.target.value)}
                          className="w-full rounded-xl px-3 py-2 text-xs outline-none appearance-none"
                          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: TEXT }}
                        >
                          <option value="" style={{ background: '#0B0F1C' }}>Choose a page…</option>
                          {pages.map(pg => (
                            <option key={pg.path} value={pg.path} style={{ background: '#0B0F1C' }}>{pg.label}</option>
                          ))}
                        </select>
                      ) : p.type === 'tool' ? (
                        <>
                          <select
                            value={String(step[p.key] ?? '')}
                            onChange={e => setStepParam(i, p.key, e.target.value)}
                            className="w-full rounded-xl px-3 py-2 text-xs outline-none appearance-none"
                            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: TEXT }}
                          >
                            <option value="" style={{ background: '#0B0F1C' }}>Choose a tool…</option>
                            {tools.map(t => (
                              <option key={t.name} value={t.name} style={{ background: '#0B0F1C' }}>{t.label}</option>
                            ))}
                          </select>
                          {(() => {
                            const sel = tools.find(t => t.name === String(step[p.key] ?? ''))
                            if (!sel) return null
                            const stepParams = (step.params ?? {}) as Record<string, unknown>
                            return (
                              <div className="space-y-2 pt-1">
                                {sel.description && <p className="text-[10px]" style={{ color: FAINT }}>{sel.description}</p>}
                                {sel.params.map(tp => (
                                  <div key={tp.key} className="space-y-1">
                                    <label className="text-[10px] font-semibold" style={{ color: tp.required ? DIM : FAINT }}>
                                      {tp.label}{tp.required ? '' : ' (optional)'}
                                    </label>
                                    <input
                                      type={tp.type === 'number' ? 'number' : 'text'}
                                      value={String(stepParams[tp.key] ?? '')}
                                      onChange={e => setStepToolParam(i, tp.key, tp.type === 'number' ? (parseFloat(e.target.value) || '') : e.target.value)}
                                      className="w-full rounded-xl px-3 py-2 text-xs outline-none"
                                      style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: TEXT }}
                                      maxLength={500}
                                    />
                                  </div>
                                ))}
                              </div>
                            )
                          })()}
                        </>
                      ) : (
                        <input
                          type={p.type === 'number' ? 'number' : 'text'}
                          value={String(step[p.key] ?? '')}
                          placeholder={p.placeholder}
                          onChange={e => setStepParam(i, p.key, p.type === 'number' ? (parseFloat(e.target.value) || '') : e.target.value)}
                          className="w-full rounded-xl px-3 py-2 text-xs outline-none"
                          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: TEXT }}
                          maxLength={200}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )
          })}

          {/* add step */}
          <div className="flex flex-col items-center gap-1">
            {draft.steps.length > 0 && <div className="w-px h-3" style={{ background: 'rgba(200,160,72,0.35)' }} />}
            <button
              onClick={() => addStep(draft.steps.length)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-[11px] font-bold transition-opacity hover:opacity-90"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px dashed rgba(200,160,72,0.4)', color: ACCENT }}
            >
              <Plus size={13} /> Add a step
            </button>
          </div>

          {error && <p className="text-xs" style={{ color: 'rgba(239,68,68,0.85)' }}>{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              onClick={save}
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{ background: 'rgba(200,160,72,0.18)', border: `1px solid ${ACCENT}`, color: ACCENT }}
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              {draft.id ? 'Save changes' : 'Create automation'}
            </button>
            <button onClick={() => { setDraft(null); setError('') }} className="px-4 py-2.5 rounded-xl text-xs font-semibold hover:opacity-80" style={{ color: DIM }}>
              Cancel
            </button>
          </div>
        </div>
      ) : automations.length === 0 ? (
        /* ── Empty state with one-tap example ── */
        <div className="rounded-2xl p-8 max-w-2xl text-center space-y-4" style={CARD}>
          <Workflow size={28} className="mx-auto" style={{ color: 'rgba(200,160,72,0.5)' }} />
          <div className="space-y-1">
            <p className="text-sm font-bold" style={{ color: TEXT }}>No automations yet</p>
            <p className="text-xs leading-relaxed max-w-md mx-auto" style={{ color: DIM }}>
              An automation is a routine your assistant runs when you say a phrase. Try the example —
              say <span style={{ color: ACCENT }}>&ldquo;let&apos;s get to work&rdquo;</span> and it opens the news and briefs you on your day.
            </p>
          </div>
          <button
            onClick={() => setDraft({ ...EXAMPLE })}
            className="px-5 py-2.5 rounded-xl text-xs font-bold transition-opacity hover:opacity-90"
            style={{ background: 'rgba(200,160,72,0.12)', border: `1px solid ${ACCENT}`, color: ACCENT }}
          >
            Start from the example
          </button>
        </div>
      ) : (
        /* ── List ── */
        <div className="space-y-3 max-w-2xl">
          {automations.map(a => (
            <div key={a.id} className="rounded-2xl p-4 space-y-3" style={{ ...CARD, opacity: a.enabled ? 1 : 0.55 }}>
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold truncate" style={{ color: TEXT }}>{a.name}</p>
                  <p className="text-[10px]" style={{ color: FAINT }}>
                    {a.steps.length} step{a.steps.length === 1 ? '' : 's'}
                    {a.runCount > 0 ? ` · ran ${a.runCount}× ` : ''}
                    {a.lastRunAt ? `· last ${new Date(a.lastRunAt).toLocaleDateString()}` : ''}
                  </p>
                </div>
                <button
                  onClick={() => testRun(a)}
                  disabled={testing === a.id || !a.enabled}
                  title="Runs the automation for real"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold hover:opacity-80 disabled:opacity-40"
                  style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.25)', color: 'rgba(34,197,94,0.85)' }}
                >
                  {testing === a.id ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />} Test
                </button>
                <button onClick={() => setDraft({ id: a.id, name: a.name, triggers: a.triggers, steps: a.steps, enabled: a.enabled })} className="p-1.5 rounded-lg hover:opacity-70" style={{ color: DIM }} aria-label="Edit"><Pencil size={14} /></button>
                <button onClick={() => remove(a)} className="p-1.5 rounded-lg hover:opacity-70" style={{ color: 'rgba(239,68,68,0.65)' }} aria-label="Delete"><Trash2 size={14} /></button>
                <button
                  onClick={() => toggleEnabled(a)}
                  role="switch"
                  aria-checked={a.enabled}
                  className="relative w-9 h-5 rounded-full transition-colors flex-shrink-0"
                  style={{ background: a.enabled ? 'rgba(200,160,72,0.55)' : 'rgba(255,255,255,0.10)' }}
                >
                  <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all" style={{ left: a.enabled ? '18px' : '2px' }} />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Mic size={11} style={{ color: 'rgba(200,160,72,0.6)' }} />
                {a.triggers.map(t => (
                  <span key={t} className="px-2 py-0.5 rounded-full text-[10px]" style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.22)', color: DIM }}>
                    &ldquo;{t}&rdquo;
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {a.steps.map((s, i) => {
                  const entry = catalog.find(c => c.kind === s.kind)
                  return (
                    <span key={i} className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px]" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', color: DIM }}>
                      <span style={{ color: ACCENT }}><StepIcon name={entry?.icon} size={11} /></span>
                      {stepSummary(s)}
                      {i < a.steps.length - 1 && <span style={{ color: FAINT }}>→</span>}
                    </span>
                  )
                })}
              </div>
              {testResult?.id === a.id && (
                <div className="rounded-xl p-3 text-[11px] leading-relaxed" style={{ background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.18)', color: TEXT }}>
                  {testResult.text}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!draft && !loading && (
        <p className="text-[10px] max-w-2xl" style={{ color: FAINT }}>
          Automations run when your spoken words contain a trigger phrase. Steps run in order, and your assistant narrates what happened. Test buttons run the real thing.
        </p>
      )}
    </div>
  )
}
