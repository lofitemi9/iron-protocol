'use client'

import { useState, useEffect, useCallback } from 'react'
import { Brain, RefreshCw, Plus, Edit3, Trash2, Save, X, Database, Clock, FileText, Moon } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useToast } from '@/components/ui/Toast'
import PageHeader from '@/components/ui/PageHeader'

interface MemoryFile {
  id: string
  path: string
  content: string
  version: number
  updatedAt: string
}

interface DreamRun {
  id: string
  status: string
  inputTokens: number
  outputTokens: number
  filesUpdated: number
  summary: string
  createdAt: string
}

export default function MemoryPage() {
  const [files, setFiles]           = useState<MemoryFile[]>([])
  const [loading, setLoading]       = useState(true)
  const [seeding, setSeeding]       = useState(false)
  const [selected, setSelected]     = useState<MemoryFile | null>(null)
  const [editing, setEditing]       = useState(false)
  const [editContent, setEditContent] = useState('')
  const [saving, setSaving]         = useState(false)
  const [newPath, setNewPath]       = useState('')
  const [creating, setCreating]     = useState(false)
  const [dreams, setDreams]         = useState<DreamRun[]>([])
  const { showToast } = useToast()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/anima/memory')
      const data = await res.json() as MemoryFile[]
      setFiles(data)
      if (selected) {
        const refreshed = data.find(f => f.id === selected.id)
        if (refreshed) setSelected(refreshed)
      }
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }, [selected])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    fetch('/api/anima/dreams')
      .then(r => r.json())
      .then(d => setDreams(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [])

  const handleSeed = async () => {
    setSeeding(true)
    try {
      const res  = await fetch('/api/anima/memory/seed', { method: 'POST' })
      const data = await res.json() as { created: number; skipped: number }
      showToast(`Seeded: ${data.created} files created, ${data.skipped} already existed`)
      await load()
    } catch { showToast('Seed failed', 'error') }
    finally { setSeeding(false) }
  }

  const handleSave = async () => {
    if (!selected) return
    setSaving(true)
    try {
      await fetch('/api/anima/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command: 'str_replace',
          path: selected.path,
          old_str: selected.content,
          new_str: editContent,
        }),
      })
      setEditing(false)
      showToast('Memory file saved')
      await load()
    } catch { showToast('Save failed', 'error') }
    finally { setSaving(false) }
  }

  const handleCreate = async () => {
    const path = newPath.trim()
    if (!path) return
    try {
      await fetch('/api/anima/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: 'create', path, file_text: `# ${path.split('/').pop()?.replace('.md', '')}\nCreated: ${new Date().toISOString().slice(0, 10)}\n\n` }),
      })
      setCreating(false)
      setNewPath('')
      showToast('File created')
      await load()
    } catch { showToast('Create failed', 'error') }
  }

  const handleDelete = async (file: MemoryFile) => {
    if (!confirm(`Delete ${file.path}? This cannot be undone.`)) return
    try {
      await fetch('/api/anima/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: 'delete', path: file.path }),
      })
      if (selected?.id === file.id) setSelected(null)
      showToast('File deleted')
      await load()
    } catch { showToast('Delete failed', 'error') }
  }

  const relPath = (path: string) => path.replace('/memories/', '')
  const fileIcon = (path: string) => {
    if (path.includes('profile'))    return '👤'
    if (path.includes('business'))   return '🏢'
    if (path.includes('goals'))      return '🎯'
    if (path.includes('research'))   return '🔬'
    if (path.includes('preference')) return '⚙️'
    return '📄'
  }

  return (
    <div className="min-h-screen p-6">
      <div className="max-w-6xl mx-auto">

        {/* Header */}
        <PageHeader
          className="mb-8"
          icon={Brain}
          title="Anima Memory"
          subtitle="Persistent knowledge — profile.md + bio.md auto-load into voice & Chat when ANIMA_MEMORY_ENABLED=true"
          actions={
            <>
              <button
                onClick={() => setCreating(true)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all"
                style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.2)', color: '#C8A048' }}
              >
                <Plus size={14} /> New file
              </button>
              <button
                onClick={handleSeed}
                disabled={seeding}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all"
                style={{ background: 'rgba(100,160,255,0.06)', border: '1px solid rgba(100,160,255,0.15)', color: 'rgba(130,160,200,0.7)' }}
              >
                <Database size={14} /> {seeding ? 'Seeding…' : 'Seed initial'}
              </button>
              <button
                onClick={load}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all"
                style={{ background: 'rgba(100,160,255,0.06)', border: '1px solid rgba(100,160,255,0.15)', color: 'rgba(130,160,200,0.7)' }}
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </>
          }
        />

        {/* Create dialog */}
        <AnimatePresence>
          {creating && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mb-4 p-4 rounded-xl flex items-center gap-3"
              style={{ background: 'rgba(200,160,72,0.06)', border: '1px solid rgba(200,160,72,0.2)' }}
            >
              <FileText size={16} style={{ color: '#C8A048' }} />
              <input
                autoFocus
                value={newPath}
                onChange={e => setNewPath(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleCreate(); if (e.key === 'Escape') setCreating(false) }}
                placeholder="/memories/filename.md"
                className="flex-1 bg-transparent text-sm outline-none"
                style={{ color: 'rgba(220,230,240,0.9)' }}
              />
              <button onClick={handleCreate} className="px-3 py-1 rounded text-xs" style={{ background: 'rgba(200,160,72,0.15)', color: '#C8A048' }}>Create</button>
              <button onClick={() => setCreating(false)}><X size={14} style={{ color: 'rgba(130,160,200,0.5)' }} /></button>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* File list */}
          <div className="rounded-xl p-4" style={{ background: 'rgba(8,15,30,0.6)', border: '1px solid rgba(40,60,100,0.3)' }}>
            <p className="text-xs font-medium mb-3" style={{ color: 'rgba(130,160,200,0.5)' }}>
              {files.length} file{files.length !== 1 ? 's' : ''} in /memories/
            </p>
            {loading && !files.length ? (
              <div className="space-y-2">
                {[1,2,3,4].map(i => (
                  <div key={i} className="h-12 rounded-lg animate-pulse" style={{ background: 'rgba(40,60,100,0.2)' }} />
                ))}
              </div>
            ) : files.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-sm mb-3" style={{ color: 'rgba(130,160,200,0.4)' }}>No memory files yet.</p>
                <button onClick={handleSeed} className="text-xs px-3 py-1.5 rounded-lg" style={{ background: 'rgba(200,160,72,0.1)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.2)' }}>
                  Seed initial files
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                {files.map(f => (
                  <motion.button
                    key={f.id}
                    onClick={() => { setSelected(f); setEditing(false) }}
                    className="w-full text-left px-3 py-2.5 rounded-lg transition-all group"
                    style={{
                      background: selected?.id === f.id ? 'rgba(200,160,72,0.1)' : 'transparent',
                      border: `1px solid ${selected?.id === f.id ? 'rgba(200,160,72,0.2)' : 'transparent'}`,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base leading-none">{fileIcon(f.path)}</span>
                        <span className="text-sm truncate" style={{ color: selected?.id === f.id ? '#C8A048' : 'rgba(180,200,220,0.8)' }}>
                          {relPath(f.path)}
                        </span>
                      </div>
                      <span className="text-xs opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'rgba(130,160,200,0.4)' }}>v{f.version}</span>
                    </div>
                    <p className="text-xs mt-0.5 pl-6" style={{ color: 'rgba(130,160,200,0.35)' }}>
                      {new Date(f.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      {' · '}
                      {(f.content.length / 1024).toFixed(1)}kb
                    </p>
                  </motion.button>
                ))}
              </div>
            )}
          </div>

          {/* File viewer / editor */}
          <div className="lg:col-span-2 rounded-xl overflow-hidden" style={{ background: 'rgba(8,15,30,0.6)', border: '1px solid rgba(40,60,100,0.3)' }}>
            {!selected ? (
              <div className="flex flex-col items-center justify-center h-64 text-center p-8">
                <Brain size={32} style={{ color: 'rgba(200,160,72,0.2)' }} className="mb-3" />
                <p style={{ color: 'rgba(130,160,200,0.4)' }} className="text-sm">Select a memory file to view its contents</p>
              </div>
            ) : (
              <>
                {/* File header */}
                <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid rgba(40,60,100,0.3)' }}>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{fileIcon(selected.path)}</span>
                    <div>
                      <p className="text-sm font-medium" style={{ color: '#C8A048' }}>{relPath(selected.path)}</p>
                      <div className="flex items-center gap-3 mt-0.5">
                        <span className="flex items-center gap-1 text-xs" style={{ color: 'rgba(130,160,200,0.4)' }}>
                          <Clock size={10} /> v{selected.version}
                        </span>
                        <span className="text-xs" style={{ color: 'rgba(130,160,200,0.4)' }}>
                          {new Date(selected.updatedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="text-xs" style={{ color: 'rgba(130,160,200,0.4)' }}>
                          {selected.content.split('\n').length} lines
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {editing ? (
                      <>
                        <button
                          onClick={handleSave}
                          disabled={saving}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all"
                          style={{ background: 'rgba(200,160,72,0.15)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
                        >
                          <Save size={12} /> {saving ? 'Saving…' : 'Save'}
                        </button>
                        <button
                          onClick={() => setEditing(false)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs"
                          style={{ background: 'rgba(100,160,255,0.06)', border: '1px solid rgba(100,160,255,0.15)', color: 'rgba(130,160,200,0.6)' }}
                        >
                          <X size={12} /> Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => { setEditContent(selected.content); setEditing(true) }}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all"
                          style={{ background: 'rgba(100,160,255,0.06)', border: '1px solid rgba(100,160,255,0.15)', color: 'rgba(130,160,200,0.6)' }}
                        >
                          <Edit3 size={12} /> Edit
                        </button>
                        <button
                          onClick={() => handleDelete(selected)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all"
                          style={{ background: 'rgba(220,60,60,0.06)', border: '1px solid rgba(220,60,60,0.15)', color: 'rgba(220,100,100,0.7)' }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Content */}
                {editing ? (
                  <textarea
                    value={editContent}
                    onChange={e => setEditContent(e.target.value)}
                    className="w-full h-[480px] p-4 bg-transparent text-sm font-mono outline-none resize-none"
                    style={{ color: 'rgba(220,230,240,0.85)', lineHeight: '1.6' }}
                  />
                ) : (
                  <pre className="p-4 text-sm font-mono overflow-auto max-h-[480px] whitespace-pre-wrap" style={{ color: 'rgba(200,215,230,0.8)', lineHeight: '1.7' }}>
                    {selected.content}
                  </pre>
                )}
              </>
            )}
          </div>
        </div>

        {/* Stats row */}
        {files.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              { label: 'Total files', value: files.length },
              { label: 'Total size', value: `${(files.reduce((s, f) => s + f.content.length, 0) / 1024).toFixed(1)}kb` },
              { label: 'Last updated', value: files.length ? new Date(Math.max(...files.map(f => new Date(f.updatedAt).getTime()))).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—' },
            ].map(s => (
              <div key={s.label} className="p-3 rounded-xl text-center" style={{ background: 'rgba(8,15,30,0.4)', border: '1px solid rgba(40,60,100,0.25)' }}>
                <p className="text-lg font-semibold" style={{ color: '#C8A048' }}>{s.value}</p>
                <p className="text-xs mt-0.5" style={{ color: 'rgba(130,160,200,0.45)' }}>{s.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Dream cycle history */}
        <div className="mt-4 rounded-xl p-4" style={{ background: 'rgba(8,15,30,0.6)', border: '1px solid rgba(40,60,100,0.3)' }}>
          <div className="flex items-center gap-2 mb-3">
            <Moon size={15} style={{ color: 'rgba(160,140,220,0.8)' }} />
            <p className="text-sm font-medium" style={{ color: 'rgba(180,200,220,0.85)' }}>Dream cycles</p>
            <span className="text-xs" style={{ color: 'rgba(130,160,200,0.4)' }}>nightly memory consolidation · 03:00 Toronto</span>
          </div>
          {dreams.length === 0 ? (
            <p className="text-xs py-3" style={{ color: 'rgba(130,160,200,0.4)' }}>
              No dream cycles yet. Anima consolidates recent conversations and brain dumps into memory each night (requires ANIMA_MEMORY_ENABLED).
            </p>
          ) : (
            <div className="space-y-1.5">
              {dreams.map(d => (
                <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg" style={{ background: 'rgba(40,60,100,0.12)' }}>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-medium flex-shrink-0" style={{ color: 'rgba(160,140,220,0.8)' }}>
                      {new Date(d.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </span>
                    <span className="text-xs truncate" style={{ color: 'rgba(180,200,220,0.7)' }}>{d.summary || 'No changes'}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'rgba(200,160,72,0.1)', color: 'rgba(200,160,72,0.8)' }}>{d.filesUpdated} updated</span>
                    <span className="text-[10px]" style={{ color: 'rgba(130,160,200,0.35)' }}>{((d.inputTokens + d.outputTokens) / 1000).toFixed(1)}k tok</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

    </div>
  )
}
