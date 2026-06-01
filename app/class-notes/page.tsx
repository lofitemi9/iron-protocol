'use client'
import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { BookOpen, Loader2, ChevronDown, ChevronUp, Download, Search, X, CheckSquare } from 'lucide-react'
import { format } from 'date-fns'

interface ClassNote {
  id: string
  content: string
  summary: string
  tags: string[]
  createdAt: string
  // parsed fields
  subject?: string
  topics?: string[]
  keyPoints?: string[]
  noteBody?: string
  transcript?: string
  tasks?: Array<{ title: string; deadline: string | null; priority: string }>
}

function parseClassContent(content: string): Partial<ClassNote> {
  const subjectMatch = content.match(/^\[([^\]]+)\]/)
  const subject = subjectMatch ? subjectMatch[1] : 'Class Notes'

  const keyPointsMatch = content.match(/KEY POINTS:\n([\s\S]*?)(?:\n\nFULL NOTES:|$)/)
  const keyPointsRaw = keyPointsMatch ? keyPointsMatch[1] : ''
  const keyPoints = keyPointsRaw
    .split('\n')
    .map(l => l.replace(/^[•\-]\s*/, '').trim())
    .filter(Boolean)

  const notesMatch = content.match(/FULL NOTES:\n([\s\S]*?)(?:\n\nTRANSCRIPT:|$)/)
  const noteBody = notesMatch ? notesMatch[1].trim() : ''

  const transcriptMatch = content.match(/TRANSCRIPT:\n([\s\S]*)$/)
  const transcript = transcriptMatch ? transcriptMatch[1].trim() : ''

  return { subject, keyPoints, noteBody, transcript }
}

function downloadNote(note: ClassNote) {
  const parsed = parseClassContent(note.content)
  const lines = [
    `${parsed.subject || 'Class Notes'}`,
    `Date: ${format(new Date(note.createdAt), 'MMMM d, yyyy')}`,
    `Summary: ${note.summary}`,
    '',
    '=== KEY POINTS ===',
    ...(parsed.keyPoints || []).map(p => `• ${p}`),
    '',
    '=== FULL NOTES ===',
    parsed.noteBody || '',
    '',
    '=== TRANSCRIPT ===',
    parsed.transcript || '',
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${(parsed.subject || 'class-notes').toLowerCase().replace(/\s+/g, '-')}-${format(new Date(note.createdAt), 'yyyy-MM-dd')}.txt`
  a.click()
  URL.revokeObjectURL(url)
}

export default function ClassNotesPage() {
  const [notes, setNotes] = useState<ClassNote[]>([])
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [showTranscriptId, setShowTranscriptId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    fetch('/api/braindump?take=100&skip=0')
      .then(r => r.json())
      .then(data => {
        const all: ClassNote[] = Array.isArray(data) ? data : (data.dumps || [])
        setNotes(all.filter((d: ClassNote) => d.tags.includes('class')))
      })
      .finally(() => setLoading(false))
  }, [])

  const filtered = notes.filter(n => {
    if (!searchQuery) return true
    const q = searchQuery.toLowerCase()
    return n.content.toLowerCase().includes(q) || n.summary.toLowerCase().includes(q)
  })

  return (
    <div className="min-h-screen" style={{ paddingBottom: '6rem' }}>
      <div className="max-w-2xl mx-auto px-4 pt-8 space-y-6">

        {/* Header */}
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <BookOpen size={22} style={{ color: '#6496DC' }} />
            <h1 className="text-2xl font-brand tracking-widest uppercase" style={{ color: 'var(--color-espresso-light)' }}>
              Class Notes
            </h1>
            {notes.length > 0 && (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold" style={{ background: 'rgba(100,150,220,0.14)', color: '#6496DC' }}>
                {notes.length}
              </span>
            )}
          </div>
          <p className="text-xs tracking-wide" style={{ color: 'var(--color-espresso-muted)' }}>
            Recorded lectures — tap the mic in Voice mode and say "class mode" to record a new session.
          </p>
        </div>

        {/* Search */}
        {notes.length > 0 && (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(80,120,200,0.14)' }}
          >
            <Search size={13} style={{ color: 'var(--color-espresso-muted)', flexShrink: 0 }} />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search notes…"
              className="flex-1 bg-transparent text-sm outline-none placeholder:opacity-35"
              style={{ color: 'var(--color-espresso-light)' }}
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')}>
                <X size={12} style={{ color: 'var(--color-espresso-muted)' }} />
              </button>
            )}
          </div>
        )}

        {/* Notes list */}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 size={20} className="animate-spin" style={{ color: 'var(--color-espresso-muted)' }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <BookOpen size={36} className="mx-auto opacity-20" style={{ color: 'var(--color-espresso-muted)' }} />
            <p className="text-sm" style={{ color: 'var(--color-espresso-muted)' }}>
              {notes.length === 0 ? 'No class notes yet.' : 'No results.'}
            </p>
            {notes.length === 0 && (
              <p className="text-xs" style={{ color: 'var(--color-espresso-muted)', opacity: 0.6 }}>
                Open Anima voice → switch to Class mode to record a lecture.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map(note => {
              const parsed = parseClassContent(note.content)
              const isExpanded = expandedId === note.id
              const showingTranscript = showTranscriptId === note.id

              return (
                <motion.div
                  key={note.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl overflow-hidden"
                  style={{
                    background: 'rgba(255,255,255,0.02)',
                    border: '1px solid rgba(100,150,220,0.12)',
                  }}
                >
                  {/* Card header */}
                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold" style={{ color: '#6496DC' }}>
                          {parsed.subject}
                        </p>
                        <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--color-espresso-muted)' }}>
                          {format(new Date(note.createdAt), 'MMMM d, yyyy · h:mm a')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => downloadNote(note)}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition-opacity hover:opacity-80"
                          style={{ background: 'rgba(100,150,220,0.1)', color: '#6496DC' }}
                          title="Download as .txt"
                        >
                          <Download size={10} />
                          Save
                        </button>
                        <button
                          onClick={() => setExpandedId(isExpanded ? null : note.id)}
                          style={{ color: isExpanded ? '#6496DC' : 'rgba(130,160,200,0.35)' }}
                        >
                          {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      </div>
                    </div>

                    {/* Summary */}
                    <p className="text-xs leading-relaxed" style={{ color: 'rgba(192,210,235,0.6)' }}>
                      {note.summary.replace(/^[^\:]+:\s*/, '')}
                    </p>

                    {/* Key points preview (first 3) */}
                    {!isExpanded && parsed.keyPoints && parsed.keyPoints.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {parsed.keyPoints.slice(0, 3).map((pt, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <span style={{ color: 'rgba(100,150,220,0.5)', flexShrink: 0, marginTop: 1 }}>•</span>
                            <p className="text-[11px] leading-snug" style={{ color: 'rgba(192,210,235,0.5)' }}>{pt}</p>
                          </div>
                        ))}
                        {parsed.keyPoints.length > 3 && (
                          <button
                            className="text-[10px] pl-4 transition-opacity hover:opacity-80"
                            style={{ color: '#6496DC' }}
                            onClick={() => setExpandedId(note.id)}
                          >
                            +{parsed.keyPoints.length - 3} more key points
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Expanded content */}
                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="px-4 pb-4 space-y-4" style={{ borderTop: '1px solid rgba(100,150,220,0.08)' }}>

                          {/* All key points */}
                          {parsed.keyPoints && parsed.keyPoints.length > 0 && (
                            <div className="pt-3 space-y-1.5">
                              <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(100,150,220,0.5)' }}>
                                Key Points
                              </p>
                              {parsed.keyPoints.map((pt, i) => (
                                <div key={i} className="flex items-start gap-2">
                                  <span style={{ color: 'rgba(100,150,220,0.5)', flexShrink: 0, marginTop: 2 }}>•</span>
                                  <p className="text-[11px] leading-relaxed" style={{ color: 'rgba(192,210,235,0.65)' }}>{pt}</p>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Full notes */}
                          {parsed.noteBody && (
                            <div className="space-y-1.5">
                              <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(100,150,220,0.5)' }}>
                                Full Notes
                              </p>
                              <div
                                className="rounded-xl p-3 text-[11px] leading-relaxed whitespace-pre-wrap"
                                style={{ background: 'rgba(0,0,0,0.2)', color: 'rgba(192,210,235,0.6)', border: '1px solid rgba(80,120,200,0.1)' }}
                              >
                                {parsed.noteBody}
                              </div>
                            </div>
                          )}

                          {/* Transcript toggle */}
                          {parsed.transcript && (
                            <div className="space-y-1.5">
                              <button
                                onClick={() => setShowTranscriptId(showingTranscript ? null : note.id)}
                                className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest font-bold transition-opacity hover:opacity-80"
                                style={{ color: 'rgba(100,150,220,0.4)' }}
                              >
                                {showingTranscript ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
                                Raw Transcript
                              </button>
                              <AnimatePresence>
                                {showingTranscript && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    className="overflow-hidden"
                                  >
                                    <div
                                      className="rounded-xl p-3 text-[10px] leading-relaxed whitespace-pre-wrap"
                                      style={{ background: 'rgba(0,0,0,0.15)', color: 'rgba(130,160,200,0.4)', border: '1px solid rgba(80,120,200,0.08)' }}
                                    >
                                      {parsed.transcript}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Task count badge */}
                  {(() => {
                    const taskLines = note.content.match(/\n• .+/g)
                    return taskLines && taskLines.length > 0 ? (
                      <div
                        className="px-4 py-2 flex items-center gap-2"
                        style={{ borderTop: '1px solid rgba(100,150,220,0.08)' }}
                      >
                        <CheckSquare size={11} style={{ color: 'rgba(100,180,100,0.7)' }} />
                        <p className="text-[10px]" style={{ color: 'rgba(100,180,100,0.7)' }}>
                          Tasks were added to your task list from this session
                        </p>
                      </div>
                    ) : null
                  })()}
                </motion.div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
