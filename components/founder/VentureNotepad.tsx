'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import {
  Bold, Italic, List, ListOrdered, Heading1, Heading2, Heading3, Plus, Trash2, Loader2,
  FileText, Sparkles, Link2, Pencil,
} from 'lucide-react'
import {
  buildMentionOptions,
  followVentureRef,
  linkifyNoteHtml,
  resolveVentureRef,
  stripUnsafeHtml,
  type VentureRefContext,
  type MentionOption,
} from '@/lib/venture-note-refs'
import type { BmcData } from '@/lib/founder/canvas-structure'
import VentureQuickLinks from '@/components/founder/VentureQuickLinks'
import NotepadTemplateModal, { type NotepadTemplate } from '@/components/founder/NotepadTemplateModal'
import { getMentionReplaceRange, placeCaretAfter } from '@/lib/notepad/mention-range'

const MENTION_MENU_MAX = 16
const MENTION_SCROLL_NUDGE = 36

export type VentureNote = {
  id: string
  title: string
  content: string
  createdAt: string
  updatedAt: string
}

type Props = {
  businessId: string
  businessName: string
  pitches: Array<{ id: string; score: number; createdAt: string; pitchType?: string }>
  tasks: Array<{ id: string; title: string }>
  files: Array<{ id: string; name: string }>
  braindumps: Array<{ id: string; summary: string }>
  bmc?: BmcData
  initialNotes: VentureNote[]
  onNotesChange?: (notes: VentureNote[]) => void
}

export default function VentureNotepad({
  businessId,
  businessName,
  pitches,
  tasks,
  files,
  braindumps,
  bmc = {},
  initialNotes,
  onNotesChange,
}: Props) {
  const router = useRouter()
  const [notes, setNotes] = useState<VentureNote[]>(initialNotes)
  const [activeId, setActiveId] = useState<string | null>(initialNotes[0]?.id ?? null)
  const [title, setTitle] = useState(initialNotes[0]?.title ?? '')
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const mentionCaretRef = useRef<Range | null>(null)
  const mentionListRef = useRef<HTMLDivElement>(null)
  const mentionItemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [mentionOpen, setMentionOpen] = useState(false)
  const [mentionFilter, setMentionFilter] = useState('')
  const [mentionIdx, setMentionIdx] = useState(0)
  const [templates, setTemplates] = useState<NotepadTemplate[]>([])
  const [templateModal, setTemplateModal] = useState<NotepadTemplate | null | 'new'>(null)

  const loadTemplates = useCallback(async () => {
    try {
      const res = await fetch('/api/notepad-templates')
      const data = await res.json() as NotepadTemplate[]
      setTemplates(Array.isArray(data) ? data : [])
    } catch { /* ignore */ }
  }, [])

  useEffect(() => { loadTemplates() }, [loadTemplates])

  const refCtx: VentureRefContext = { businessId, pitches, tasks, files, braindumps }
  const active = notes.find(n => n.id === activeId)

  useEffect(() => {
    const valid = initialNotes.filter(n => n?.id && n.updatedAt)
    setNotes(valid)
    if (!activeId && valid[0]) {
      setActiveId(valid[0].id)
      setTitle(valid[0].title)
    }
  }, [initialNotes])

  useEffect(() => {
    if (!active || !editorRef.current) return
    setTitle(active.title)
    editorRef.current.innerHTML = linkifyNoteHtml(active.content || '<p></p>', refCtx)
  }, [activeId, active?.updatedAt])

  const persist = useCallback(async (noteId: string, nextTitle: string, html: string) => {
    const clean = stripUnsafeHtml(html)
    setSaving(true)
    try {
      const res = await fetch(`/api/businesses/${businessId}/notes`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ noteId, title: nextTitle.trim() || 'Untitled', content: clean }),
      })
      const updated = await res.json() as VentureNote
      setNotes(prev => {
        const next = prev.map(n => (n.id === noteId ? { ...n, ...updated } : n))
        onNotesChange?.(next)
        return next
      })
      setSavedAt(new Date())
    } catch { /* ignore */ } finally {
      setSaving(false)
    }
  }, [businessId, onNotesChange])

  const scheduleSave = useCallback(() => {
    if (!activeId || !editorRef.current) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      persist(activeId, title, editorRef.current?.innerHTML ?? '')
    }, 1200)
  }, [activeId, title, persist])

  // Flush any pending debounced save for the CURRENTLY-active note synchronously.
  // Must run before switching notes (or creating one) so the pending timer can't later
  // fire and write the new note's editor HTML into the outgoing note's id.
  const flushPendingSave = useCallback(() => {
    if (!saveTimer.current) return
    clearTimeout(saveTimer.current)
    saveTimer.current = null
    if (activeId && editorRef.current) {
      persist(activeId, title, editorRef.current.innerHTML)
    }
  }, [activeId, title, persist])

  // Switch active note — flush the outgoing note's pending save first so its HTML is never
  // written to the incoming note's id.
  const switchNote = useCallback((id: string) => {
    if (id === activeId) return
    flushPendingSave()
    setActiveId(id)
  }, [activeId, flushPendingSave])

  const exec = (cmd: string, value?: string) => {
    document.execCommand(cmd, false, value)
    editorRef.current?.focus()
    scheduleSave()
  }

  const execFormatBlock = (tag: string) => {
    const sel = window.getSelection()
    const anchor = sel?.anchorNode
    const node = anchor?.nodeType === 1 ? anchor : (anchor as ChildNode | null)?.parentElement
    const current = (node as Element)?.closest?.('h1,h2,h3,p,div')?.tagName?.toLowerCase()
    exec('formatBlock', current === tag ? 'p' : tag)
  }

  const onEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault()
    const text = e.clipboardData.getData('text/plain')
    document.execCommand('insertText', false, text)
    scheduleSave()
  }

  const createNote = async (seed?: { title: string; content: string }) => {
    flushPendingSave()
    try {
      const res = await fetch(`/api/businesses/${businessId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(seed ?? { title: 'Untitled', content: '<p></p>' }),
      })
      const data = await res.json() as VentureNote & { error?: string }
      if (!res.ok || !data.id) {
        console.error('[VentureNotepad] create failed:', data.error ?? res.status)
        return
      }
      setNotes(prev => {
        const next = [data, ...prev]
        onNotesChange?.(next)
        return next
      })
      setActiveId(data.id)
      setTitle(data.title)
    } catch (e) {
      console.error('[VentureNotepad] create error:', e)
    }
  }

  const deleteNote = async (id: string) => {
    if (!confirm('Delete this note?')) return
    // Cancel (don't flush) any pending save — flushing would PATCH a note we're deleting
    if (id === activeId && saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null }
    await fetch(`/api/businesses/${businessId}/notes?noteId=${id}`, { method: 'DELETE' })
    setNotes(prev => {
      const next = prev.filter(n => n.id !== id)
      onNotesChange?.(next)
      return next
    })
    if (activeId === id) {
      const rest = notes.filter(n => n.id !== id)
      setActiveId(rest[0]?.id ?? null)
    }
  }

  const mentionOptions = buildMentionOptions(refCtx).filter(o =>
    !mentionFilter || o.label.toLowerCase().includes(mentionFilter.toLowerCase()) || o.insert.toLowerCase().includes(mentionFilter.toLowerCase()),
  )

  const visibleMentionOptions = useMemo(
    () => mentionOptions.slice(0, MENTION_MENU_MAX),
    [mentionOptions],
  )

  const insertMention = useCallback((opt: MentionOption) => {
    const el = editorRef.current
    if (!el) return
    el.focus()
    const range = getMentionReplaceRange(el, mentionCaretRef.current)
    if (!range) return
    range.deleteContents()

    const resolved = resolveVentureRef(opt.insert, refCtx)
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = 'venture-ref'
    chip.contentEditable = 'false'
    if (resolved) {
      chip.setAttribute('data-href', resolved.href)
      chip.setAttribute('data-ref', opt.insert.replace('@', ''))
      chip.textContent = resolved.label
    } else {
      chip.textContent = opt.label
    }
    range.insertNode(chip)
    const space = document.createTextNode('\u00a0')
    range.collapse(false)
    range.insertNode(space)
    mentionCaretRef.current = null
    setMentionOpen(false)
    placeCaretAfter(space)
    scheduleSave()
  }, [refCtx, scheduleSave])

  useEffect(() => {
    mentionItemRefs.current = mentionItemRefs.current.slice(0, visibleMentionOptions.length)
  }, [visibleMentionOptions.length])

  useEffect(() => {
    if (!mentionOpen) return
    mentionItemRefs.current[mentionIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [mentionIdx, mentionOpen, visibleMentionOptions.length])

  useEffect(() => {
    if (!mentionOpen || visibleMentionOptions.length === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        e.stopPropagation()
        setMentionIdx(i => {
          if (i >= visibleMentionOptions.length - 1) {
            if (mentionListRef.current) mentionListRef.current.scrollTop += MENTION_SCROLL_NUDGE
            return i
          }
          return i + 1
        })
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        e.stopPropagation()
        setMentionIdx(i => {
          if (i <= 0) {
            if (mentionListRef.current) mentionListRef.current.scrollTop -= MENTION_SCROLL_NUDGE
            return 0
          }
          return i - 1
        })
      } else if (e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        const opt = visibleMentionOptions[mentionIdx]
        if (opt) insertMention(opt)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setMentionOpen(false)
        mentionCaretRef.current = null
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [mentionOpen, visibleMentionOptions, mentionIdx, insertMention])

  const onEditorInput = () => {
    scheduleSave()
    const sel = window.getSelection()
    if (!sel?.anchorNode || !editorRef.current?.contains(sel.anchorNode)) {
      setMentionOpen(false)
      return
    }
    const text = sel.anchorNode.textContent ?? ''
    const offset = sel.anchorOffset
    const before = text.slice(0, offset)
    const atMatch = before.match(/@([a-zA-Z0-9.:_-]*)$/)
    if (atMatch) {
      setMentionFilter(atMatch[1] ?? '')
      setMentionOpen(true)
      setMentionIdx(0)
      if (sel.rangeCount) mentionCaretRef.current = sel.getRangeAt(0).cloneRange()
    } else {
      setMentionOpen(false)
      mentionCaretRef.current = null
    }
  }

  const insertRefToken = (token: string) => {
    const el = editorRef.current
    if (!el) return
    el.focus()
    const resolved = resolveVentureRef(token, refCtx)
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = 'venture-ref'
    chip.contentEditable = 'false'
    if (resolved) {
      chip.setAttribute('data-href', resolved.href)
      chip.setAttribute('data-ref', token.replace('@', ''))
      chip.textContent = resolved.label
    } else {
      chip.textContent = token
    }
    const range = getMentionReplaceRange(el) ?? (() => {
      const sel = window.getSelection()
      if (sel?.rangeCount && el.contains(sel.anchorNode)) {
        const r = sel.getRangeAt(0)
        r.collapse(false)
        return r
      }
      return null
    })()
    const space = document.createTextNode('\u00a0')
    if (range) {
      range.insertNode(chip)
      range.collapse(false)
      range.insertNode(space)
      placeCaretAfter(space)
    } else {
      el.appendChild(chip)
      el.appendChild(space)
      placeCaretAfter(space)
    }
    scheduleSave()
  }

  const applyTemplate = (t: NotepadTemplate) => {
    createNote({ title: t.title, content: t.content })
  }

  const deleteTemplate = async (t: NotepadTemplate) => {
    if (!confirm(`Delete template "${t.title}"? Existing notes are not affected.`)) return
    await fetch(`/api/notepad-templates?id=${t.id}`, { method: 'DELETE' })
    await loadTemplates()
  }

  const handleRefClick = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest('[data-href].venture-ref, a.venture-ref') as HTMLElement | null
    if (!el) return
    e.preventDefault()
    e.stopPropagation()
    const href = el.getAttribute('data-href') || (el as HTMLAnchorElement).href
    if (!href) return
    followVentureRef(href, router)
  }

  return (
    <div className="card-warm overflow-hidden flex flex-col min-h-[520px]" style={{ borderColor: 'rgba(200,160,72,0.18)' }}>
      <div className="flex flex-col md:flex-row flex-1 min-h-0">
        {/* Sidebar */}
        <div
          className="md:w-52 flex-shrink-0 border-b md:border-b-0 md:border-r p-3 space-y-2"
          style={{ borderColor: 'rgba(200,160,72,0.12)' }}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.55)' }}>
              Notepad
            </span>
            <button
              type="button"
              onClick={() => createNote()}
              className="p-1 rounded transition-opacity hover:opacity-80"
              style={{ color: '#C8A048' }}
              title="New note"
            >
              <Plus size={14} />
            </button>
          </div>
          <div className="flex items-center justify-between gap-1 pt-1">
            <span className="text-[9px] font-bold tracking-widest uppercase" style={{ color: 'rgba(130,160,200,0.4)' }}>
              Templates
            </span>
            <button
              type="button"
              onClick={() => setTemplateModal('new')}
              className="p-0.5 rounded transition-opacity hover:opacity-80"
              style={{ color: '#C8A048' }}
              title="New template"
            >
              <Plus size={12} />
            </button>
          </div>
          <div className="space-y-1 max-h-[140px] overflow-y-auto">
            {templates.map(t => (
              <div
                key={t.id}
                className="group flex items-center gap-1 rounded-lg"
                style={{ background: 'rgba(200,160,72,0.06)' }}
              >
                <button
                  type="button"
                  onClick={() => applyTemplate(t)}
                  className="flex-1 min-w-0 text-left text-[10px] px-2 py-1.5 flex items-center gap-1.5 transition-opacity hover:opacity-90"
                  style={{ color: 'rgba(200,160,72,0.85)' }}
                >
                  <Sparkles size={10} className="flex-shrink-0" />
                  <span className="truncate">{t.title}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTemplateModal(t)}
                  className="opacity-0 group-hover:opacity-60 p-1 transition-opacity"
                  title="Edit template"
                >
                  <Pencil size={10} style={{ color: 'rgba(130,160,200,0.7)' }} />
                </button>
                <button
                  type="button"
                  onClick={() => deleteTemplate(t)}
                  className="opacity-0 group-hover:opacity-50 p-1 pr-1.5 transition-opacity"
                  title="Delete template"
                >
                  <Trash2 size={10} style={{ color: 'rgba(200,80,60,0.8)' }} />
                </button>
              </div>
            ))}
            {templates.length === 0 && (
              <p className="text-[9px] px-1" style={{ color: 'var(--color-espresso-muted)' }}>Loading templates…</p>
            )}
          </div>
          <div className="space-y-1 max-h-[220px] overflow-y-auto">
            {notes.map(n => (
              <div
                key={n.id}
                role="button"
                tabIndex={0}
                onClick={() => switchNote(n.id)}
                onKeyDown={e => { if (e.key === 'Enter') switchNote(n.id) }}
                className="w-full text-left px-2 py-2 rounded-lg flex items-start gap-2 group transition-opacity cursor-pointer"
                style={{
                  background: n.id === activeId ? 'rgba(200,160,72,0.12)' : 'rgba(255,255,255,0.02)',
                  border: `1px solid ${n.id === activeId ? 'rgba(200,160,72,0.25)' : 'transparent'}`,
                }}
              >
                <FileText size={12} className="mt-0.5 flex-shrink-0" style={{ color: 'rgba(200,160,72,0.5)' }} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate" style={{ color: 'var(--color-espresso-light)' }}>{n.title}</p>
                  <p className="text-[9px]" style={{ color: 'rgba(200,160,72,0.4)' }}>
                    {n.updatedAt && !Number.isNaN(new Date(n.updatedAt).getTime())
                      ? format(new Date(n.updatedAt), 'MMM d')
                      : '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); deleteNote(n.id) }}
                  className="opacity-0 group-hover:opacity-50 p-0.5"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
            {notes.length === 0 && (
              <p className="text-[10px] px-1" style={{ color: 'var(--color-espresso-muted)' }}>No notes yet.</p>
            )}
          </div>
        </div>

        {/* Editor */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {active ? (
            <>
              <VentureQuickLinks ctx={refCtx} bmc={bmc} onInsertRef={insertRefToken} />
              <div className="flex flex-wrap items-center gap-1 p-2 border-b" style={{ borderColor: 'rgba(200,160,72,0.1)' }}>
                <input
                  value={title}
                  onChange={e => { setTitle(e.target.value); scheduleSave() }}
                  onBlur={() => persist(active.id, title, editorRef.current?.innerHTML ?? '')}
                  className="flex-1 min-w-[120px] bg-transparent text-sm font-semibold outline-none mr-2"
                  style={{ color: '#C8A048' }}
                  placeholder="Note title"
                />
                <div className="flex items-center gap-0.5 flex-wrap">
                  {[
                    { cmd: 'bold', icon: Bold, label: 'Bold' },
                    { cmd: 'italic', icon: Italic, label: 'Italic' },
                    { cmd: 'insertUnorderedList', icon: List, label: 'Bullets' },
                    { cmd: 'insertOrderedList', icon: ListOrdered, label: 'Numbered' },
                  ].map(({ cmd, icon: Icon, label }) => (
                    <button
                      key={cmd}
                      type="button"
                      title={label}
                      onMouseDown={e => { e.preventDefault(); exec(cmd) }}
                      className="p-1.5 rounded transition-opacity hover:opacity-80"
                      style={{ color: 'rgba(200,160,72,0.7)' }}
                    >
                      <Icon size={14} />
                    </button>
                  ))}
                  {([
                    { tag: 'h1', icon: Heading1, label: 'Heading 1' },
                    { tag: 'h2', icon: Heading2, label: 'Heading 2' },
                    { tag: 'h3', icon: Heading3, label: 'Heading 3' },
                  ] as const).map(({ tag, icon: Icon, label }) => (
                    <button
                      key={tag}
                      type="button"
                      title={label}
                      onMouseDown={e => { e.preventDefault(); execFormatBlock(tag) }}
                      className="p-1.5 rounded transition-opacity hover:opacity-80"
                      style={{ color: 'rgba(200,160,72,0.7)' }}
                    >
                      <Icon size={14} />
                    </button>
                  ))}
                  <button
                    type="button"
                    title="Paragraph"
                    onMouseDown={e => { e.preventDefault(); exec('formatBlock', 'p') }}
                    className="p-1.5 rounded transition-opacity hover:opacity-80 text-[10px] font-bold leading-none"
                    style={{ color: 'rgba(200,160,72,0.6)' }}
                  >
                    ¶
                  </button>
                </div>
                <span className="text-[9px] ml-auto flex items-center gap-1" style={{ color: 'rgba(200,160,72,0.45)' }}>
                  {saving ? <Loader2 size={10} className="animate-spin" /> : savedAt ? `Saved ${format(savedAt, 'h:mm a')}` : null}
                  <Link2 size={10} /> Type @ to link
                </span>
              </div>

              <div className="relative flex-1 min-h-[400px]">
                {mentionOpen && visibleMentionOptions.length > 0 && (
                  <div
                    ref={mentionListRef}
                    className="absolute left-4 right-4 top-2 z-20 rounded-lg shadow-lg overflow-y-auto max-h-48"
                    style={{ background: 'rgba(12,18,32,0.98)', border: '1px solid rgba(200,160,72,0.25)' }}
                  >
                    {visibleMentionOptions.map((opt, i) => (
                      <button
                        key={`${opt.insert}-${i}`}
                        ref={el => { mentionItemRefs.current[i] = el }}
                        type="button"
                        className="w-full text-left px-3 py-2 text-xs flex justify-between gap-2"
                        style={{
                          background: i === mentionIdx ? 'rgba(200,160,72,0.15)' : 'transparent',
                          color: 'var(--color-espresso-light)',
                        }}
                        onMouseEnter={() => setMentionIdx(i)}
                        onMouseDown={e => { e.preventDefault(); insertMention(opt) }}
                      >
                        <span>{opt.label}</span>
                        <span className="text-[9px] opacity-50">{opt.insert}</span>
                      </button>
                    ))}
                    {mentionOptions.length > MENTION_MENU_MAX && (
                      <p className="px-3 py-1.5 text-[9px] text-center" style={{ color: 'rgba(130,160,200,0.45)' }}>
                        {mentionOptions.length - MENTION_MENU_MAX} more — keep typing to filter
                      </p>
                    )}
                  </div>
                )}
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onInput={onEditorInput}
                  onPaste={onEditorPaste}
                  onClick={handleRefClick}
                  onKeyDown={e => {
                    if (!mentionOpen) return
                    if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) {
                      e.preventDefault()
                    }
                  }}
                  className="venture-notepad-editor outline-none px-5 py-4 min-h-[400px] text-sm leading-relaxed overflow-y-auto"
                  style={{ color: 'var(--color-espresso-light)' }}
                />
              </div>
              <p className="text-[9px] px-4 py-2 border-t" style={{ borderColor: 'rgba(200,160,72,0.08)', color: 'var(--color-espresso-muted)' }}>
                {businessName} · Click any blue chip or Quick link to open Pitch, Canvas, Tasks, etc. Type <code className="opacity-80">@</code> for more links.
              </p>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8">
              <button
                type="button"
                onClick={() => createNote()}
                className="text-sm px-4 py-2 rounded-lg"
                style={{ background: 'rgba(200,160,72,0.12)', color: '#C8A048' }}
              >
                Create your first note
              </button>
            </div>
          )}
        </div>
      </div>

      <NotepadTemplateModal
        open={templateModal !== null}
        onClose={() => setTemplateModal(null)}
        template={templateModal === 'new' ? null : templateModal}
        onSaved={loadTemplates}
      />
    </div>
  )
}
