'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { FileText, X, Pin, Plus, Tag } from 'lucide-react'
import AutoTextarea from '@/components/ui/AutoTextarea'

type Note = {
  id: string
  content: string
  color: string
  isPinned: boolean
  tags: string[]
  createdAt: string
  updatedAt: string
}

type ColorKey = 'gold' | 'rose' | 'steel' | 'fog'

const COLORS: Record<ColorKey, { bg: string; border: string; accent: string }> = {
  gold:  { bg: 'rgba(200,160,72,0.12)',  border: 'rgba(200,160,72,0.32)',  accent: '#C8A048' },
  rose:  { bg: 'rgba(200,96,112,0.12)',  border: 'rgba(200,96,112,0.32)',  accent: '#C86070' },
  steel: { bg: 'rgba(100,140,200,0.10)', border: 'rgba(100,140,200,0.28)', accent: '#7AA0D4' },
  fog:   { bg: 'rgba(140,150,165,0.10)', border: 'rgba(140,150,165,0.24)', accent: '#8A9AA8' },
}
const COLOR_KEYS = Object.keys(COLORS) as ColorKey[]

const NOTE_TAGS = ['goals', 'finance', 'health', 'work', 'ideas', 'stress', 'personal', 'entrepreneurship'] as const
type NoteTag = typeof NOTE_TAGS[number]

const TAG_STYLE: Record<NoteTag, { bg: string; text: string }> = {
  goals:          { bg: 'rgba(200,160,72,0.15)',  text: '#C8A048' },
  finance:        { bg: 'rgba(100,180,100,0.15)', text: '#64B464' },
  health:         { bg: 'rgba(100,160,220,0.15)', text: '#64A0DC' },
  work:           { bg: 'rgba(180,100,200,0.15)', text: '#B464C8' },
  ideas:          { bg: 'rgba(80,180,180,0.15)',  text: '#50B4B4' },
  stress:         { bg: 'rgba(200,80,80,0.15)',   text: '#C85050' },
  personal:       { bg: 'rgba(140,160,185,0.15)', text: '#8CA0B8' },
  entrepreneurship: { bg: 'rgba(220,140,60,0.15)', text: '#DC8C3C' },
}

function safeColor(c: string): ColorKey {
  return (c in COLORS ? c : 'gold') as ColorKey
}

function TagChip({ tag, small, active, onClick }: {
  tag: string; small?: boolean; active?: boolean | null; onClick?: () => void
}) {
  const s = TAG_STYLE[tag as NoteTag] ?? { bg: 'rgba(140,150,165,0.15)', text: '#8A9AA8' }
  return (
    <button
      onClick={onClick}
      className="rounded-full font-display uppercase tracking-widest transition-all"
      style={{
        background: active ? s.text + '28' : s.bg,
        color: s.text,
        fontSize: small ? 8 : 9,
        padding: small ? '1px 5px' : '2px 6px',
        border: `1px solid ${s.text}${active ? '55' : '28'}`,
        opacity: active === false ? 0.4 : 1,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {tag}
    </button>
  )
}

export default function StickyNotes() {
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<Note[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editContent, setEditContent] = useState('')
  const [adding, setAdding] = useState(false)
  const [newContent, setNewContent] = useState('')
  const [newColor, setNewColor] = useState<ColorKey>('gold')
  const [newTags, setNewTags] = useState<string[]>([])
  const [customTagInput, setCustomTagInput] = useState('')
  const [showTagPicker, setShowTagPicker] = useState(false)
  const [filterTag, setFilterTag] = useState<string | null>(null)
  const [panelPos, setPanelPos] = useState({ x: 16, y: 200 })
  const panelPosRef = useRef({ x: 16, y: 200 })
  const posInitialized = useRef(false)

  useEffect(() => {
    const load = () =>
      fetch('/api/notes')
        .then(r => r.ok ? r.json() : [])
        .then((data: Note[]) => setNotes(Array.isArray(data) ? data : []))
        .catch(() => {})
    load()
    // Voice tools (save_note) dispatch alfred:action — refetch so new notes
    // appear without a manual page refresh
    window.addEventListener('alfred:action', load)
    return () => window.removeEventListener('alfred:action', load)
  }, [])

  useEffect(() => {
    if (posInitialized.current) return
    posInitialized.current = true
    try {
      const saved = localStorage.getItem('manifest-notes-pos')
      if (saved) {
        const pos = JSON.parse(saved) as { x: number; y: number }
        const x = Math.max(0, Math.min(window.innerWidth - 316, pos.x))
        const y = Math.max(0, Math.min(window.innerHeight - 80, pos.y))
        panelPosRef.current = { x, y }
        setPanelPos({ x, y })
      } else {
        const pos = { x: 16, y: Math.max(90, window.innerHeight - 520) }
        panelPosRef.current = pos
        setPanelPos(pos)
      }
    } catch { /* use default */ }
  }, [])

  const onDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    const startMouseX = e.clientX
    const startMouseY = e.clientY
    const startX = panelPosRef.current.x
    const startY = panelPosRef.current.y

    const onMove = (ev: MouseEvent) => {
      const x = Math.max(0, Math.min(window.innerWidth - 316, startX + ev.clientX - startMouseX))
      const y = Math.max(0, Math.min(window.innerHeight - 60, startY + ev.clientY - startMouseY))
      panelPosRef.current = { x, y }
      setPanelPos({ x, y })
    }

    const onUp = () => {
      try { localStorage.setItem('manifest-notes-pos', JSON.stringify(panelPosRef.current)) } catch { /* */ }
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [])

  const startAdd = useCallback(() => {
    setAdding(true)
    setNewContent('')
    setNewColor('gold')
    setNewTags([])
    setShowTagPicker(false)
  }, [])

  const createNote = useCallback(async () => {
    if (!newContent.trim()) return
    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: newContent.trim(), color: newColor, tags: newTags }),
      })
      if (res.ok) {
        const note = await res.json() as Note
        setNotes(prev => [note, ...prev])
        setNewContent('')
        setNewColor('gold')
        setNewTags([])
        setShowTagPicker(false)
        setAdding(false)
      }
    } catch { /* silent */ }
  }, [newContent, newColor, newTags])

  const updateNote = useCallback((id: string, data: Partial<Pick<Note, 'content' | 'color' | 'isPinned' | 'tags'>>) => {
    setNotes(prev => prev.map(n => n.id === id ? { ...n, ...data } : n))
    fetch('/api/notes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...data }),
    }).catch(() => {})
  }, [])

  const deleteNote = useCallback((id: string) => {
    setNotes(prev => prev.filter(n => n.id !== id))
    fetch(`/api/notes?id=${id}`, { method: 'DELETE' }).catch(() => {})
  }, [])

  const saveEdit = useCallback(() => {
    if (!editingId) return
    const trimmed = editContent.trim()
    if (trimmed) updateNote(editingId, { content: trimmed })
    setEditingId(null)
    setEditContent('')
  }, [editingId, editContent, updateNote])

  const toggleNewTag = (tag: string) => {
    setNewTags(prev =>
      prev.includes(tag) ? prev.filter(t => t !== tag) : prev.length < 3 ? [...prev, tag] : prev
    )
  }

  // Custom tags: users create their own (client-requested) — the available list is the
  // starter suggestions plus every tag already used on their notes
  const addCustomTag = () => {
    const tag = customTagInput.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
    setCustomTagInput('')
    if (tag.length < 2 || tag.length > 16) return
    toggleNewTag(tag)
  }

  const toggleNoteTag = (note: Note, tag: string) => {
    const current = note.tags || []
    const updated = current.includes(tag)
      ? current.filter(t => t !== tag)
      : current.length < 3 ? [...current, tag] : current
    updateNote(note.id, { tags: updated })
  }

  // Custom tags included — no longer restricted to the starter list
  const usedTags = Array.from(new Set(notes.flatMap(n => n.tags || [])))
  const allTags = Array.from(new Set([...NOTE_TAGS, ...usedTags, ...newTags]))

  // Auto-clear filter if no remaining notes carry the active tag
  useEffect(() => {
    if (filterTag && !notes.some(n => (n.tags || []).includes(filterTag))) {
      setFilterTag(null)
    }
  }, [notes, filterTag])

  const sortedNotes = [...notes]
    .filter(n => !filterTag || (n.tags || []).includes(filterTag))
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })

  return (
    <>
      {/* FAB */}
      <motion.button
        onClick={() => setOpen(o => !o)}
        whileTap={{ scale: 0.9 }}
        className="fixed z-[48] w-12 h-12 rounded-full flex items-center justify-center bottom-[100px] left-5 md:bottom-8 md:left-8"
        style={{
          background: open ? 'rgba(200,160,72,0.2)' : 'rgba(10,14,26,0.88)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: `1px solid rgba(200,160,72,${open ? '0.55' : '0.28'})`,
          boxShadow: open
            ? '0 4px 24px rgba(200,160,72,0.25), 0 0 40px rgba(200,160,72,0.08)'
            : '0 4px 20px rgba(0,0,0,0.6)',
        }}
        aria-label="Toggle sticky notes"
      >
        <FileText size={16} style={{ color: '#C8A048' }} />
        {notes.length > 0 && !open && (
          <span
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold leading-none"
            style={{ background: '#C8A048', color: '#080102' }}
          >
            {notes.length > 9 ? '9+' : notes.length}
          </span>
        )}
      </motion.button>

      {/* Draggable panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="fixed z-[47]"
            style={{ left: panelPos.x, top: panelPos.y, width: 'min(300px, calc(100vw - 32px))' }}
          >
            <div
              style={{
                background: 'rgba(8,12,22,0.95)',
                backdropFilter: 'blur(24px)',
                WebkitBackdropFilter: 'blur(24px)',
                border: '1px solid rgba(200,160,72,0.18)',
                borderRadius: 14,
                boxShadow: '0 16px 56px rgba(0,0,0,0.88), 0 0 0 0.5px rgba(200,160,72,0.06)',
                overflow: 'hidden',
              }}
            >
              {/* Drag handle / header */}
              <div
                onMouseDown={onDragStart}
                className="flex items-center justify-between px-4 py-3 cursor-grab active:cursor-grabbing select-none"
                style={{ borderBottom: '1px solid rgba(200,160,72,0.08)' }}
              >
                <div className="flex items-center gap-2">
                  <FileText size={12} style={{ color: 'rgba(200,160,72,0.75)' }} />
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: 'rgba(200,160,72,0.85)' }}>
                    Notes
                  </span>
                  {notes.length > 0 && (
                    <span
                      className="text-[9px] font-bold px-1.5 py-0.5 rounded-full"
                      style={{ background: 'rgba(200,160,72,0.1)', color: 'rgba(200,160,72,0.55)' }}
                    >
                      {filterTag ? `${sortedNotes.length}/${notes.length}` : notes.length}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onMouseDown={e => e.stopPropagation()}
                    onClick={startAdd}
                    className="w-6 h-6 rounded-full flex items-center justify-center"
                    style={{ border: '1px solid rgba(200,160,72,0.2)', background: 'rgba(200,160,72,0.06)' }}
                    aria-label="Add note"
                  >
                    <Plus size={11} style={{ color: '#C8A048' }} />
                  </button>
                  <button
                    onMouseDown={e => e.stopPropagation()}
                    onClick={() => setOpen(false)}
                    className="opacity-30 hover:opacity-65 transition-opacity"
                    aria-label="Close"
                  >
                    <X size={13} style={{ color: 'rgba(200,185,165,0.9)' }} />
                  </button>
                </div>
              </div>

              {/* Tag filter bar */}
              {usedTags.length > 0 && (
                <div
                  className="flex items-center gap-1.5 px-3 py-2 flex-wrap"
                  style={{ borderBottom: '1px solid rgba(200,160,72,0.06)' }}
                >
                  <Tag size={9} style={{ color: 'rgba(130,140,155,0.4)', flexShrink: 0 }} />
                  {filterTag && (
                    <button
                      onClick={() => setFilterTag(null)}
                      className="text-[8px] font-bold uppercase tracking-widest rounded-full px-1.5 py-0.5"
                      style={{ background: 'rgba(200,160,72,0.08)', color: 'rgba(200,160,72,0.55)', border: '1px solid rgba(200,160,72,0.15)' }}
                    >
                      ✕ all
                    </button>
                  )}
                  {usedTags.map(tag => (
                    <TagChip
                      key={tag}
                      tag={tag}
                      small
                      active={filterTag === tag ? true : filterTag ? false : null}
                      onClick={() => setFilterTag(filterTag === tag ? null : tag)}
                    />
                  ))}
                </div>
              )}

              {/* Notes list */}
              <div className="overflow-y-auto p-2 space-y-1.5" style={{ maxHeight: 420 }}>

                {/* New note form */}
                <AnimatePresence>
                  {adding && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.15 }}
                    >
                      <div
                        className="rounded-xl p-3 mb-1 space-y-2"
                        style={{ background: COLORS[newColor].bg, border: `1px solid ${COLORS[newColor].border}` }}
                      >
                        <AutoTextarea
                          autoFocus
                          minRows={3}
                          value={newContent}
                          onChange={e => setNewContent(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); createNote() }
                            if (e.key === 'Escape') { setAdding(false); setNewContent(''); setNewTags([]) }
                          }}
                          placeholder="Type a note… Enter to save"
                          className="w-full bg-transparent text-[12px] leading-relaxed outline-none placeholder:opacity-25"
                          style={{ color: 'rgba(220,208,188,0.95)', minHeight: 52 }}
                        />

                        {/* Tag picker toggle */}
                        <button
                          onClick={() => setShowTagPicker(v => !v)}
                          className="flex items-center gap-1 text-[9px] uppercase tracking-widest transition-opacity"
                          style={{ color: newTags.length > 0 ? '#C8A048' : 'rgba(130,140,155,0.5)' }}
                        >
                          <Tag size={9} />
                          {newTags.length > 0 ? newTags.join(', ') : 'add tags'}
                        </button>

                        <AnimatePresence>
                          {showTagPicker && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.12 }}
                              className="flex flex-wrap gap-1"
                            >
                              {allTags.map(tag => (
                                <TagChip
                                  key={tag}
                                  tag={tag}
                                  small
                                  active={newTags.includes(tag)}
                                  onClick={() => toggleNewTag(tag)}
                                />
                              ))}
                              <input
                                value={customTagInput}
                                onChange={e => setCustomTagInput(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomTag() } }}
                                placeholder="+ your own tag"
                                maxLength={16}
                                className="text-[9px] uppercase tracking-widest bg-transparent outline-none px-1.5 py-0.5 rounded-full min-w-[80px]"
                                style={{ color: 'rgba(200,160,72,0.7)', border: '1px dashed rgba(200,160,72,0.25)' }}
                                aria-label="Create a new tag"
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <div className="flex items-center justify-between">
                          <div className="flex gap-1.5 items-center">
                            {COLOR_KEYS.map(c => (
                              <button
                                key={c}
                                onClick={() => setNewColor(c)}
                                className="rounded-full transition-all duration-150"
                                style={{
                                  width: newColor === c ? 11 : 8,
                                  height: newColor === c ? 11 : 8,
                                  background: COLORS[c].accent,
                                  opacity: newColor === c ? 1 : 0.38,
                                  outline: newColor === c ? '2px solid rgba(255,255,255,0.2)' : 'none',
                                  outlineOffset: 1,
                                }}
                                aria-label={`Color ${c}`}
                              />
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => { setAdding(false); setNewContent(''); setNewTags([]); setShowTagPicker(false) }}
                              className="text-[10px] px-2 py-0.5 rounded opacity-35 hover:opacity-65 transition-opacity"
                              style={{ color: 'rgba(200,185,165,0.9)' }}
                            >
                              Cancel
                            </button>
                            <button
                              onClick={createNote}
                              disabled={!newContent.trim()}
                              className="text-[10px] px-2.5 py-1 rounded-lg font-semibold tracking-wide disabled:opacity-25"
                              style={{ background: 'rgba(200,160,72,0.16)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.28)' }}
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Empty state */}
                {sortedNotes.length === 0 && !adding && (
                  <div className="py-10 text-center space-y-2">
                    <FileText size={22} className="mx-auto opacity-15" style={{ color: '#C8A048' }} />
                    <p className="text-[11px]" style={{ color: 'rgba(140,150,165,0.4)' }}>
                      {filterTag ? `No notes tagged "${filterTag}".` : 'No notes yet.'}
                    </p>
                    {!filterTag && (
                      <p className="text-[10px]" style={{ color: 'rgba(140,150,165,0.28)' }}>
                        Click + or ask Anima to save one.
                      </p>
                    )}
                  </div>
                )}

                {/* Note cards */}
                <AnimatePresence initial={false}>
                  {sortedNotes.map(note => {
                    const c = COLORS[safeColor(note.color)]
                    const isEditing = editingId === note.id
                    const noteTags = note.tags || []

                    return (
                      <motion.div
                        key={note.id}
                        layout
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.1 } }}
                        className="group rounded-xl overflow-hidden"
                        style={{ background: c.bg, border: `1px solid ${c.border}` }}
                      >
                        {/* Header row */}
                        <div className="flex items-center justify-between px-2.5 pt-2 pb-0.5">
                          <div className="flex gap-1 items-center">
                            {COLOR_KEYS.map(col => (
                              <button
                                key={col}
                                onClick={() => updateNote(note.id, { color: col })}
                                className="rounded-full transition-all duration-150"
                                style={{
                                  width: note.color === col ? 8 : 6,
                                  height: note.color === col ? 8 : 6,
                                  background: COLORS[col].accent,
                                  opacity: note.color === col ? 1 : 0.28,
                                }}
                                aria-label={`Color ${col}`}
                              />
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => updateNote(note.id, { isPinned: !note.isPinned })}
                              style={{ opacity: note.isPinned ? 1 : 0.3 }}
                              aria-label={note.isPinned ? 'Unpin' : 'Pin'}
                            >
                              <Pin
                                size={10}
                                style={{ color: c.accent, fill: note.isPinned ? c.accent : 'none', strokeWidth: note.isPinned ? 2 : 1.5 }}
                              />
                            </button>
                            <button
                              onClick={() => deleteNote(note.id)}
                              className="opacity-20 hover:opacity-70 transition-opacity"
                              aria-label="Delete note"
                            >
                              <X size={10} style={{ color: 'rgba(200,185,165,0.9)' }} />
                            </button>
                          </div>
                        </div>

                        {/* Content */}
                        <div className="px-2.5 pb-1 pt-1">
                          {isEditing ? (
                            <AutoTextarea
                              autoFocus
                              minRows={2}
                              value={editContent}
                              onChange={e => setEditContent(e.target.value)}
                              onBlur={saveEdit}
                              onKeyDown={e => { if (e.key === 'Escape') { setEditingId(null); setEditContent('') } }}
                              className="w-full bg-transparent text-[12px] leading-relaxed outline-none"
                              style={{ color: 'rgba(220,208,188,0.95)', minHeight: 28 }}
                            />
                          ) : (
                            <p
                              onClick={() => { setEditingId(note.id); setEditContent(note.content) }}
                              className="text-[12px] leading-relaxed cursor-text whitespace-pre-wrap"
                              style={{ color: 'rgba(218,205,185,0.88)' }}
                            >
                              {note.content}
                            </p>
                          )}
                        </div>

                        {/* Tags */}
                        <div className="px-2.5 pb-2 flex flex-wrap gap-1 items-center min-h-[20px]">
                          {noteTags.map(tag => (
                            <TagChip key={tag} tag={tag} small onClick={() => toggleNoteTag(note, tag)} />
                          ))}
                          {noteTags.length < 3 && (
                            <button
                              className="text-[8px] uppercase tracking-widest rounded-full px-1.5 py-0.5 opacity-0 group-hover:opacity-40 transition-opacity"
                              style={{ color: 'rgba(130,140,155,0.6)', border: '1px dashed rgba(130,140,155,0.2)' }}
                              onClick={() => {
                                const unused = allTags.filter(t => !noteTags.includes(t))
                                if (unused.length) toggleNoteTag(note, unused[0])
                              }}
                              title="Add first unused tag"
                              aria-label="Add tag"
                            >
                              + tag
                            </button>
                          )}
                        </div>
                      </motion.div>
                    )
                  })}
                </AnimatePresence>
              </div>

              {/* Footer */}
              <div className="px-4 py-2" style={{ borderTop: '1px solid rgba(200,160,72,0.06)' }}>
                <p className="text-[9px] text-center" style={{ color: 'rgba(130,140,155,0.3)' }}>
                  Drag to move · click note to edit · tap tag to filter
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
