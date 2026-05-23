'use client'
import { useEffect, useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Brain, Send, Mic, Loader2, Tag, CheckSquare, Pin, Search, ChevronDown, ChevronUp, Trash2, X } from 'lucide-react'
import { format } from 'date-fns'

interface BrainDumpEntry {
  id: string
  content: string
  summary: string
  tags: string[]
  createdAt: string
}

const TAG_COLORS: Record<string, string> = {
  goals:            'rgba(200,160,72,0.18)',
  finance:          'rgba(100,180,100,0.18)',
  health:           'rgba(100,160,220,0.18)',
  work:             'rgba(180,100,200,0.18)',
  relationships:    'rgba(220,120,80,0.18)',
  ideas:            'rgba(80,180,180,0.18)',
  stress:           'rgba(200,80,80,0.18)',
  entrepreneurship: 'rgba(200,160,72,0.18)',
  class:            'rgba(100,140,220,0.18)',
}
const TAG_TEXT: Record<string, string> = {
  goals: '#C8A048', finance: '#64B464', health: '#64A0DC',
  work: '#B464C8', relationships: '#DC7850', ideas: '#50B4B4',
  stress: '#C85050', entrepreneurship: '#C8A048', class: '#6496DC',
}

const PAGE_SIZE = 20

export default function BrainDumpPage() {
  const [allDumps, setAllDumps] = useState<BrainDumpEntry[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [lastResult, setLastResult] = useState<{
    tasksCreated: string[]
    createdBusiness: { id: string; name: string; emoji: string; description: string } | null
    failed?: boolean
  } | null>(null)
  const [pinningIds, setPinningIds] = useState<Set<string>>(new Set())
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set())
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [offset, setOffset] = useState(0)
  const [todayMood, setTodayMood] = useState<number | null>(null)
  const [todayEnergy, setTodayEnergy] = useState<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const todayStr = format(new Date(), 'yyyy-MM-dd')

  useEffect(() => {
    setLoading(true)
    Promise.all([
      fetch(`/api/braindump?take=${PAGE_SIZE}&skip=0`).then(r => r.json()),
      fetch('/api/daily').then(r => r.json()).catch(() => null),
    ]).then(([data, daily]) => {
      if (data && data.dumps && Array.isArray(data.dumps)) {
        setAllDumps(data.dumps)
        setTotalCount(data.total ?? data.dumps.length)
      } else if (Array.isArray(data)) {
        setAllDumps(data)
        setTotalCount(data.length)
      }
      if (daily?.mood) setTodayMood(daily.mood)
      if (daily?.energy) setTodayEnergy(daily.energy)
    }).finally(() => setLoading(false))
  }, [])

  const loadMore = async () => {
    const newOffset = offset + PAGE_SIZE
    setLoadingMore(true)
    try {
      const res = await fetch(`/api/braindump?take=${PAGE_SIZE}&skip=${newOffset}`)
      const data = await res.json() as { dumps: BrainDumpEntry[]; total: number }
      setAllDumps(prev => [...prev, ...(data.dumps || [])])
      setTotalCount(data.total ?? totalCount)
      setOffset(newOffset)
    } finally {
      setLoadingMore(false)
    }
  }

  const submit = async () => {
    if (!input.trim() || submitting) return
    setSubmitting(true)
    setLastResult(null)
    try {
      const res = await fetch('/api/braindump', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: input.trim() }),
      })
      const data = await res.json() as {
        dump: BrainDumpEntry
        tasksCreated: string[]
        createdBusiness: { id: string; name: string; emoji: string; description: string } | null
      }
      setAllDumps(prev => [data.dump, ...prev])
      setTotalCount(prev => prev + 1)
      const failed = !data.dump.summary && data.dump.tags.length === 0
      setLastResult({ tasksCreated: data.tasksCreated || [], createdBusiness: data.createdBusiness ?? null, failed })
      setInput('')
      textareaRef.current?.focus()
    } finally {
      setSubmitting(false)
    }
  }

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit()
  }

  const openAlfred = () => window.dispatchEvent(new CustomEvent('alfred:wake'))

  const pinAsNote = async (dump: BrainDumpEntry) => {
    if (pinningIds.has(dump.id) || pinnedIds.has(dump.id)) return
    setPinningIds(prev => new Set([...prev, dump.id]))
    try {
      await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: dump.content.slice(0, 500), color: 'gold' }),
      })
      setPinnedIds(prev => new Set([...prev, dump.id]))
    } finally {
      setPinningIds(prev => { const n = new Set(prev); n.delete(dump.id); return n })
    }
  }

  const deleteDump = async (id: string) => {
    setDeletingId(id)
    try {
      await fetch(`/api/braindump?id=${id}`, { method: 'DELETE' })
      setAllDumps(prev => prev.filter(d => d.id !== id))
      setTotalCount(prev => Math.max(0, prev - 1))
      setConfirmDeleteId(null)
    } finally {
      setDeletingId(null)
    }
  }

  const filtered = allDumps.filter(d => {
    const matchesTag = activeTag ? d.tags.includes(activeTag) : true
    const q = searchQuery.toLowerCase()
    const matchesSearch = q
      ? d.content.toLowerCase().includes(q) || d.summary.toLowerCase().includes(q) || d.tags.some(t => t.toLowerCase().includes(q))
      : true
    return matchesTag && matchesSearch
  })

  const allTags = Array.from(new Set(allDumps.flatMap(d => d.tags))).filter(Boolean)
  const hasMore = allDumps.length < totalCount

  return (
    <div className="min-h-screen" style={{ paddingBottom: '6rem' }}>
      <div className="max-w-2xl mx-auto px-4 pt-8 space-y-6">

        {/* Header */}
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <Brain size={22} style={{ color: '#C8A048' }} />
            <h1 className="text-2xl font-brand tracking-widest uppercase" style={{ color: 'var(--color-espresso-light)' }}>
              Brain Dump
            </h1>
            {totalCount > 0 && (
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold" style={{ background: 'rgba(200,160,72,0.12)', color: '#C8A048' }}>
                {totalCount}
              </span>
            )}
          </div>
          <p className="text-xs tracking-wide" style={{ color: 'var(--color-espresso-muted)' }}>
            Say anything. Anima extracts what matters.
          </p>
        </div>

        {/* Input */}
        <div className="rounded-2xl p-4 space-y-3" style={{ background: 'rgba(200,160,72,0.04)', border: '1px solid rgba(200,160,72,0.14)' }}>
          <textarea
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            rows={5}
            placeholder="Just start typing — whatever's on your mind. Tasks, ideas, worries, plans. Anima will sort it."
            className="w-full resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:opacity-40"
            style={{ color: 'var(--color-espresso-light)' }}
          />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={openAlfred}
                className="flex items-center gap-1.5 transition-opacity hover:opacity-80"
                title="Open Anima voice"
              >
                <Mic size={14} style={{ color: '#C8A048' }} />
                <span className="text-[11px]" style={{ color: 'var(--color-espresso-muted)' }}>Voice dump</span>
              </button>
              {input.length > 0 && (
                <span className="text-[10px]" style={{ color: input.length > 2000 ? '#C85050' : 'var(--color-espresso-muted)' }}>
                  {input.length} chars
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>⌘↵ to send</span>
              <button
                onClick={submit}
                disabled={!input.trim() || submitting}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold tracking-wide transition-all"
                style={{
                  background: input.trim() && !submitting ? 'rgba(200,160,72,0.18)' : 'rgba(200,160,72,0.06)',
                  color: input.trim() && !submitting ? '#C8A048' : 'rgba(200,160,72,0.35)',
                  border: '1px solid rgba(200,160,72,0.22)',
                  cursor: !input.trim() || submitting ? 'default' : 'pointer',
                }}
              >
                {submitting ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                {submitting ? 'Sorting…' : 'Dump it'}
              </button>
            </div>
          </div>
        </div>

        {/* Last result banner */}
        <AnimatePresence>
          {lastResult && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-2">
              {lastResult.failed && (
                <div className="rounded-xl px-4 py-3" style={{ background: 'rgba(200,80,80,0.07)', border: '1px solid rgba(200,80,80,0.18)' }}>
                  <p className="text-xs" style={{ color: 'rgba(200,80,80,0.85)' }}>
                    Anima couldn't parse this dump — saved as raw content. Tags and tasks not extracted.
                  </p>
                </div>
              )}
              {lastResult.createdBusiness && (
                <div className="rounded-xl px-4 py-3 flex items-start gap-3" style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.22)' }}>
                  <span className="text-base leading-none flex-shrink-0 mt-0.5">{lastResult.createdBusiness.emoji}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold" style={{ color: '#C8A048' }}>
                      Idea added to Founder portal — {lastResult.createdBusiness.name}
                    </p>
                    <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'rgba(200,160,72,0.65)' }}>
                      {lastResult.createdBusiness.description}
                    </p>
                  </div>
                </div>
              )}
              {lastResult.tasksCreated.length > 0 && (
                <div className="rounded-xl px-4 py-3 flex items-start gap-3" style={{ background: 'rgba(100,180,100,0.08)', border: '1px solid rgba(100,180,100,0.18)' }}>
                  <CheckSquare size={14} style={{ color: 'rgba(100,180,100,0.85)', marginTop: 1 }} />
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'rgba(100,180,100,0.9)' }}>
                      {lastResult.tasksCreated.length} task{lastResult.tasksCreated.length > 1 ? 's' : ''} created
                    </p>
                    <p className="text-[11px] mt-0.5" style={{ color: 'rgba(100,180,100,0.65)' }}>
                      {lastResult.tasksCreated.join(' · ')}
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Feed controls — search + tag filter */}
        {!loading && allDumps.length > 0 && (
          <div className="space-y-3">
            <div
              className="flex items-center gap-2 px-3 py-2 rounded-xl"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(80,120,200,0.14)' }}
            >
              <Search size={13} style={{ color: 'var(--color-espresso-muted)', flexShrink: 0 }} />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search your thoughts…"
                className="flex-1 bg-transparent text-sm outline-none placeholder:opacity-35"
                style={{ color: 'var(--color-espresso-light)' }}
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')}>
                  <X size={12} style={{ color: 'var(--color-espresso-muted)' }} />
                </button>
              )}
            </div>
            {allTags.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <Tag size={10} style={{ color: 'var(--color-espresso-muted)' }} />
                <button
                  onClick={() => setActiveTag(null)}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full transition-all"
                  style={{
                    background: activeTag === null ? 'rgba(200,160,72,0.22)' : 'rgba(200,160,72,0.07)',
                    color: '#C8A048',
                    border: '1px solid rgba(200,160,72,0.18)',
                  }}
                >
                  all
                </button>
                {allTags.map(tag => (
                  <button
                    key={tag}
                    onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full transition-all"
                    style={{
                      background: activeTag === tag ? (TAG_COLORS[tag] || 'rgba(200,160,72,0.22)') : 'rgba(255,255,255,0.04)',
                      color: activeTag === tag ? (TAG_TEXT[tag] || '#C8A048') : 'var(--color-espresso-muted)',
                      border: `1px solid ${activeTag === tag ? (TAG_COLORS[tag] || 'rgba(200,160,72,0.18)') : 'rgba(80,120,200,0.12)'}`,
                    }}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Feed */}
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 size={20} className="animate-spin" style={{ color: 'var(--color-espresso-muted)' }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 space-y-2">
            <Brain size={32} className="mx-auto opacity-20" style={{ color: 'var(--color-espresso-muted)' }} />
            <p className="text-sm" style={{ color: 'var(--color-espresso-muted)' }}>
              {allDumps.length === 0 ? 'Nothing dumped yet. Start talking.' : 'No results for this filter.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'var(--color-espresso-muted)' }}>
                Thought Feed
              </p>
              <p className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>
                {filtered.length}{(searchQuery || activeTag) ? ` of ${allDumps.length}` : ''} entries
              </p>
            </div>

            {filtered.map(dump => {
              const isExpanded = expandedId === dump.id
              const isToday = dump.createdAt.startsWith(todayStr)

              return (
                <motion.div
                  key={dump.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl p-4 space-y-2.5"
                  style={{
                    background: 'rgba(255,255,255,0.02)',
                    border: `1px solid ${dump.summary ? 'rgba(200,160,72,0.08)' : 'rgba(200,80,80,0.1)'}`,
                  }}
                >
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3">
                    <button className="flex-1 text-left" onClick={() => setExpandedId(isExpanded ? null : dump.id)}>
                      <p className="text-xs font-semibold leading-snug" style={{ color: 'var(--color-espresso-light)' }}>
                        {dump.summary || (
                          <span style={{ color: 'rgba(200,80,80,0.6)', fontStyle: 'italic', fontSize: '11px' }}>
                            No summary extracted
                          </span>
                        )}
                      </p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0 pt-0.5">
                      {/* Pin */}
                      <button
                        onClick={() => pinAsNote(dump)}
                        disabled={pinningIds.has(dump.id) || pinnedIds.has(dump.id)}
                        className="transition-opacity disabled:cursor-default hover:opacity-80"
                        style={{ color: pinnedIds.has(dump.id) ? '#C8A048' : 'rgba(140,150,165,0.35)' }}
                        title="Pin as sticky note"
                      >
                        {pinningIds.has(dump.id)
                          ? <Loader2 size={11} className="animate-spin" />
                          : <Pin size={11} style={{ fill: pinnedIds.has(dump.id) ? '#C8A048' : 'none' }} />
                        }
                      </button>
                      {/* Expand */}
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : dump.id)}
                        className="transition-opacity hover:opacity-80"
                        style={{ color: isExpanded ? '#C8A048' : 'rgba(140,150,165,0.35)' }}
                        title={isExpanded ? 'Collapse' : 'Read full content'}
                      >
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                      {/* Delete */}
                      {confirmDeleteId === dump.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => deleteDump(dump.id)}
                            disabled={deletingId === dump.id}
                            className="text-[10px] px-1.5 py-0.5 rounded font-bold"
                            style={{ background: 'rgba(200,80,80,0.2)', color: '#C85050' }}
                          >
                            {deletingId === dump.id ? '…' : 'Delete'}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[10px] px-1.5 py-0.5 rounded"
                            style={{ color: 'var(--color-espresso-muted)' }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(dump.id)}
                          className="transition-opacity hover:opacity-70"
                          style={{ color: 'rgba(140,150,165,0.22)' }}
                          title="Delete"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                      <span className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>
                        {format(new Date(dump.createdAt), 'MMM d, h:mm a')}
                      </span>
                    </div>
                  </div>

                  {/* Collapsed preview */}
                  {!isExpanded && dump.summary && dump.content !== dump.summary && dump.content.length > 0 && (
                    <p
                      className="text-[11px] leading-relaxed cursor-pointer"
                      style={{ color: 'rgba(192,160,168,0.45)' }}
                      onClick={() => setExpandedId(dump.id)}
                    >
                      {dump.content.length > 160 ? dump.content.slice(0, 160) + '…' : dump.content}
                    </p>
                  )}

                  {/* Expanded full content */}
                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div
                          className="rounded-xl p-3 text-[11px] leading-relaxed whitespace-pre-wrap mt-1"
                          style={{
                            background: 'rgba(0,0,0,0.22)',
                            color: 'rgba(192,210,235,0.62)',
                            border: '1px solid rgba(80,120,200,0.1)',
                          }}
                        >
                          {dump.content}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Footer: tags + today's mood context */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    {dump.tags.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Tag size={10} style={{ color: 'var(--color-espresso-muted)' }} />
                        {dump.tags.map(tag => (
                          <button
                            key={tag}
                            onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full transition-all hover:opacity-80"
                            style={{
                              background: TAG_COLORS[tag] || 'rgba(200,160,72,0.10)',
                              color: TAG_TEXT[tag] || '#C8A048',
                            }}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    )}
                    {isToday && (todayMood !== null || todayEnergy !== null) && (
                      <div className="flex items-center gap-1.5">
                        {todayMood !== null && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(80,120,200,0.1)', color: 'rgba(130,160,200,0.6)' }}>
                            mood {todayMood}/10
                          </span>
                        )}
                        {todayEnergy !== null && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(80,120,200,0.1)', color: 'rgba(130,160,200,0.6)' }}>
                            energy {todayEnergy}/5
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              )
            })}

            {/* Load more */}
            {hasMore && !searchQuery && !activeTag && (
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="w-full py-3 rounded-xl text-xs font-medium transition-all flex items-center justify-center gap-2"
                style={{
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(80,120,200,0.12)',
                  color: 'var(--color-espresso-muted)',
                }}
              >
                {loadingMore && <Loader2 size={12} className="animate-spin" />}
                {loadingMore ? 'Loading…' : `Load more — ${totalCount - allDumps.length} remaining`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
