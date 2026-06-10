'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Search, Plus, X, ChevronRight, Clock, ClipboardPaste, Trash2, Pencil, Bell, Check, ClipboardList } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { SC as C } from '@/lib/sc-theme'
import LogMeetingModal from '@/components/sc/LogMeetingModal'
import IntakeDetails from '@/components/sc/IntakeDetails'
import AutoTextarea from '@/components/ui/AutoTextarea'
import { CLIENT_STATUS_META, CLIENT_STATUSES } from '@/lib/sc/client-status'

const STATUS_CONFIG = CLIENT_STATUS_META

const CLIENT_TYPES = ['Advisory', 'Pitch']
const STATUSES = [...CLIENT_STATUSES]

type Interaction = { id: string; date: string; content: string; type: string }
type ClientTask = { id: string; title: string; assignee: 'client' | 'advisor'; completed: boolean; dueDate: string | null; source: string }
type Contact = {
  id: string; name: string; email: string | null; phone: string | null
  company: string | null; role: string; status: string; notes: string | null
  updatedAt: string
  interactions: Interaction[]
}

function statusCfg(s: string) {
  // Legacy rows may still read 'closed' for the brief window before the boot
  // migration runs — show them as the Active Client stage, not Outreach.
  if (s === 'closed') return STATUS_CONFIG.active
  return STATUS_CONFIG[s as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.outreach
}

function initials(name: string) {
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
}

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
}

// ── Add client modal ──────────────────────────────────────────────────────────
function AddModal({ onClose, onAdded }: { onClose: () => void; onAdded: (c: Contact) => void }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', company: '', type: 'Advisory', notes: '' })
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (!form.name.trim()) return
    setSaving(true)
    try {
      const res = await fetch('/api/sc/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) return
      const { contact } = await res.json() as { contact: Contact }
      onAdded(contact)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const field = (label: string, key: keyof typeof form, type = 'text') => (
    <div>
      <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1" style={{ color: C.goldDim }}>{label}</label>
      <input
        type={type}
        value={form[key]}
        onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))}
        className="w-full bg-transparent outline-none text-sm py-1.5"
        style={{ borderBottom: `1px solid ${C.border}`, color: C.text }}
      />
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.7)' }} onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
        className="relative w-full max-w-md rounded-2xl p-6 space-y-4"
        style={{ background: C.panel, backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', border: `1px solid ${C.border}`, zIndex: 1 }}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-bold tracking-wide" style={{ color: C.gold }}>New Client</h2>
          <button onClick={onClose}><X size={16} style={{ color: C.textDim }} /></button>
        </div>

        {field('Name *', 'name')}
        {field('Email', 'email', 'email')}
        {field('Phone', 'phone', 'tel')}
        {field('Company', 'company')}

        <div>
          <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1" style={{ color: C.goldDim }}>Type</label>
          <div className="flex gap-2">
            {CLIENT_TYPES.map(t => (
              <button key={t} onClick={() => setForm(p => ({ ...p, type: t }))}
                className="px-3 py-1 rounded-lg text-xs font-semibold transition-all"
                style={{
                  background: form.type === t ? C.goldFaint : 'transparent',
                  border: `1px solid ${form.type === t ? C.gold : C.border}`,
                  color: form.type === t ? C.gold : C.textDim,
                }}>
                {t}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1" style={{ color: C.goldDim }}>Notes</label>
          <AutoTextarea
            value={form.notes}
            onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
            minRows={2}
            className="w-full bg-transparent outline-none text-sm"
            style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px', color: C.text }}
          />
        </div>

        <button
          onClick={save} disabled={saving || !form.name.trim()}
          className="w-full py-2.5 rounded-xl text-sm font-bold tracking-wide disabled:opacity-40 transition-all"
          style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
        >
          {saving ? 'Adding…' : 'Add Client'}
        </button>
      </motion.div>
    </div>
  )
}

// ── Detail drawer ─────────────────────────────────────────────────────────────
function DetailDrawer({ contact, onClose, onUpdate, onDeleted }: {
  contact: Contact
  onClose: () => void
  onUpdate: (c: Contact) => void
  onDeleted: (id: string) => void
}) {
  const [detail, setDetail] = useState<Contact>(contact)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [status, setStatus] = useState(contact.status)

  // Edit profile
  const [editing, setEditing] = useState(false)
  const [editForm, setEditForm] = useState({ name: contact.name, email: contact.email ?? '', phone: contact.phone ?? '', company: contact.company ?? '', notes: contact.notes ?? '' })
  const [savingEdit, setSavingEdit] = useState(false)

  // Client tasks (their action items + the advisor's commitments to them)
  const [clientTasks, setClientTasks] = useState<ClientTask[]>([])
  const [newTask, setNewTask] = useState('')
  const [newTaskAssignee, setNewTaskAssignee] = useState<'client' | 'advisor'>('client')
  const [addingTask, setAddingTask] = useState(false)

  // Follow-up scheduling
  const [fuCategory, setFuCategory] = useState<'normal' | 'post_pitch' | null>(null)
  const [fuDate, setFuDate] = useState('')
  const [fuSaving, setFuSaving] = useState(false)
  const [fuDone, setFuDone] = useState(false)

  useEffect(() => {
    fetch(`/api/sc/clients/${contact.id}/tasks`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.tasks) setClientTasks(d.tasks) })
      .catch(() => {})
  }, [contact.id])

  const saveEdit = async () => {
    if (!editForm.name.trim()) return
    setSavingEdit(true)
    const res = await fetch(`/api/sc/clients/${contact.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: editForm.name.trim(),
        email: editForm.email.trim() || null,
        phone: editForm.phone.trim() || null,
        company: editForm.company.trim() || null,
        notes: editForm.notes.trim() || null,
      }),
    })
    setSavingEdit(false)
    if (res.ok) {
      const { contact: updated } = await res.json() as { contact: Contact }
      const merged = { ...detail, ...updated }
      setDetail(merged)
      onUpdate(merged)
      setEditing(false)
    }
  }

  const addClientTask = async () => {
    if (!newTask.trim()) return
    setAddingTask(true)
    const res = await fetch(`/api/sc/clients/${contact.id}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: newTask.trim(), assignee: newTaskAssignee }),
    })
    setAddingTask(false)
    if (res.ok) {
      const { task } = await res.json() as { task: ClientTask }
      setClientTasks(prev => [task, ...prev])
      setNewTask('')
    }
  }

  const toggleClientTask = async (t: ClientTask) => {
    const next = !t.completed
    setClientTasks(prev => prev.map(x => x.id === t.id ? { ...x, completed: next } : x))
    await fetch(`/api/sc/clients/${contact.id}/tasks`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: t.id, completed: next }),
    })
  }

  const deleteClientTask = async (id: string) => {
    setClientTasks(prev => prev.filter(x => x.id !== id))
    await fetch(`/api/sc/clients/${contact.id}/tasks`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
  }

  const scheduleFollowUp = async () => {
    if (!fuCategory || !fuDate) return
    setFuSaving(true)
    const res = await fetch('/api/sc/followups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contactId: contact.id,
        remindAt: new Date(fuDate + 'T09:00:00').toISOString(),
        title: fuCategory === 'post_pitch' ? `Post-pitch follow up with ${detail.name}` : `Follow up with ${detail.name}`,
        category: fuCategory,
      }),
    })
    setFuSaving(false)
    if (res.ok) {
      setFuDone(true)
      setTimeout(() => { setFuDone(false); setFuCategory(null); setFuDate('') }, 2500)
    }
  }

  const deleteContact = async () => {
    if (!confirm(`Delete ${contact.name}? Their notes and meeting history will be detached. This cannot be undone.`)) return
    setDeleting(true)
    const res = await fetch(`/api/sc/clients/${contact.id}`, { method: 'DELETE' })
    setDeleting(false)
    if (res.ok) {
      onDeleted(contact.id)
      onClose()
    }
  }

  const addNote = async () => {
    if (!note.trim()) return
    setSaving(true)
    try {
      const res = await fetch(`/api/sc/clients/${contact.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: note }),
      })
      if (!res.ok) return
      const { interaction } = await res.json() as { interaction: Interaction }
      setDetail(p => ({ ...p, interactions: [interaction, ...p.interactions] }))
      setNote('')
    } finally {
      setSaving(false)
    }
  }

  const changeStatus = async (s: string) => {
    setStatus(s)
    const res = await fetch(`/api/sc/clients/${contact.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: s }),
    })
    if (!res.ok) return
    const { contact: updated } = await res.json() as { contact: Contact }
    onUpdate({ ...detail, ...updated })
  }

  const cfg = statusCfg(status)

  return (
    <motion.div
      initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      className="fixed right-0 top-12 bottom-0 z-40 w-full max-w-md flex flex-col"
      style={{ background: C.panel, backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', borderLeft: `1px solid ${C.border}` }}
    >
      {/* Header */}
      <div className="flex items-start justify-between p-5" style={{ borderBottom: `1px solid ${C.border}` }}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold"
            style={{ background: C.goldFaint, color: C.gold, border: `1px solid ${C.border}` }}>
            {initials(detail.name)}
          </div>
          <div>
            <p className="font-bold" style={{ color: C.text }}>{detail.name}</p>
            <p className="text-xs" style={{ color: C.textDim }}>{detail.role} {detail.company ? `· ${detail.company}` : ''}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setEditing(v => !v); setEditForm({ name: detail.name, email: detail.email ?? '', phone: detail.phone ?? '', company: detail.company ?? '', notes: detail.notes ?? '' }) }}
            className="p-1.5 rounded-lg transition-all hover:opacity-70"
            style={{ background: editing ? C.goldFaint : 'transparent', border: `1px solid ${editing ? C.gold : C.border}` }}
            title="Edit profile"
          >
            <Pencil size={12} style={{ color: editing ? C.gold : C.textDim }} />
          </button>
          <button onClick={onClose}><X size={16} style={{ color: C.textDim }} /></button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Status */}
        <div>
          <p className="text-[10px] font-bold tracking-[0.15em] uppercase mb-2" style={{ color: C.goldDim }}>Status</p>
          <div className="flex flex-wrap gap-1.5">
            {STATUSES.map(s => {
              const sc = statusCfg(s)
              return (
                <button key={s} onClick={() => changeStatus(s)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all"
                  style={{
                    background: status === s ? 'rgba(201,168,76,0.08)' : 'transparent',
                    border: `1px solid ${status === s ? sc.dot : C.border}`,
                    color: status === s ? sc.dot : C.textDim,
                  }}>
                  {sc.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Edit profile — fill in details over time, no intake required */}
        {editing ? (
          <div className="space-y-3 rounded-xl p-3" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
            <p className="text-[10px] font-bold tracking-[0.15em] uppercase" style={{ color: C.gold }}>Edit Profile</p>
            {([['name', 'Name'], ['email', 'Email'], ['phone', 'Phone'], ['company', 'Company']] as const).map(([key, lbl]) => (
              <div key={key}>
                <label className="text-[9px] font-bold tracking-[0.12em] uppercase block mb-1" style={{ color: C.goldDim }}>{lbl}</label>
                <input
                  value={editForm[key]}
                  onChange={e => setEditForm(p => ({ ...p, [key]: e.target.value }))}
                  className="w-full bg-transparent outline-none text-xs rounded-lg px-2.5 py-2"
                  style={{ background: 'rgba(0,0,0,0.25)', border: `1px solid ${C.border}`, color: C.text }}
                />
              </div>
            ))}
            <div>
              <label className="text-[9px] font-bold tracking-[0.12em] uppercase block mb-1" style={{ color: C.goldDim }}>Notes</label>
              <AutoTextarea
                value={editForm.notes}
                onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))}
                minRows={2}
                className="w-full bg-transparent outline-none text-xs rounded-lg px-2.5 py-2"
                style={{ background: 'rgba(0,0,0,0.25)', border: `1px solid ${C.border}`, color: C.text }}
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setEditing(false)} className="px-3 py-1.5 rounded-lg text-[11px] font-semibold" style={{ color: C.textDim }}>Cancel</button>
              <button onClick={saveEdit} disabled={savingEdit || !editForm.name.trim()}
                className="px-4 py-1.5 rounded-lg text-[11px] font-bold disabled:opacity-40"
                style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
                {savingEdit ? 'Saving…' : 'Save profile'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Contact info */}
            <div className="space-y-1">
              <p className="text-[10px] font-bold tracking-[0.15em] uppercase" style={{ color: C.goldDim }}>Contact</p>
              <p className="text-xs" style={{ color: detail.email ? C.slate : C.textDim }}>{detail.email || 'No email — click the pencil to add'}</p>
              {detail.phone && <p className="text-xs" style={{ color: C.slate }}>{detail.phone}</p>}
            </div>

            {/* Notes */}
            {detail.notes && (
              <div>
                <p className="text-[10px] font-bold tracking-[0.15em] uppercase mb-1" style={{ color: C.goldDim }}>Notes</p>
                <p className="text-xs leading-relaxed" style={{ color: C.slate }}>{detail.notes}</p>
              </div>
            )}
          </>
        )}

        {/* Schedule follow-up — the post-call flow */}
        <div className="rounded-xl p-3 space-y-2.5" style={{ background: C.surfaceAlt, border: `1px solid ${C.border}` }}>
          <p className="text-[10px] font-bold tracking-[0.15em] uppercase flex items-center gap-1.5" style={{ color: C.goldDim }}>
            <Bell size={10} /> Schedule Follow-up
          </p>
          {fuDone ? (
            <p className="text-xs flex items-center gap-1.5" style={{ color: C.gold }}>
              <Check size={12} /> Follow-up scheduled — it&apos;s on the Follow-ups page and your task list.
            </p>
          ) : (
            <>
              <div className="flex gap-1.5">
                {([['normal', 'Normal follow up'], ['post_pitch', 'Follow up after pitch']] as const).map(([val, lbl]) => (
                  <button key={val} onClick={() => setFuCategory(val)}
                    className="flex-1 py-1.5 rounded-lg text-[11px] font-semibold transition-all"
                    style={{
                      background: fuCategory === val ? C.goldFaint : 'transparent',
                      border: `1px solid ${fuCategory === val ? C.gold : C.border}`,
                      color: fuCategory === val ? C.gold : C.textDim,
                    }}>
                    {lbl}
                  </button>
                ))}
              </div>
              {fuCategory && (
                <div className="flex gap-2">
                  <input type="date" value={fuDate} onChange={e => setFuDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    className="flex-1 rounded-lg px-2.5 py-1.5 text-xs outline-none"
                    style={{ background: 'rgba(0,0,0,0.25)', border: `1px solid ${C.border}`, color: C.text, colorScheme: 'dark' }} />
                  <button onClick={scheduleFollowUp} disabled={!fuDate || fuSaving}
                    className="px-4 py-1.5 rounded-lg text-[11px] font-bold disabled:opacity-40"
                    style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}>
                    {fuSaving ? 'Setting…' : 'Set'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Intake details — everything captured on the intake form, viewable + editable */}
        <IntakeDetails contactId={contact.id} forceEdit={editing} />

        {/* Client tasks — their action items + your commitments to them */}
        <div>
          <p className="text-[10px] font-bold tracking-[0.15em] uppercase mb-2 flex items-center gap-1.5" style={{ color: C.goldDim }}>
            <ClipboardList size={10} /> Tasks
          </p>
          <div className="flex gap-1.5 mb-2">
            <select value={newTaskAssignee} onChange={e => setNewTaskAssignee(e.target.value as 'client' | 'advisor')}
              className="rounded-lg px-2 py-1.5 text-[11px] outline-none appearance-none"
              style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim, colorScheme: 'dark' }}>
              <option value="client">For them</option>
              <option value="advisor">For you</option>
            </select>
            <input value={newTask} onChange={e => setNewTask(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addClientTask()}
              placeholder="Add a task for this client…"
              className="flex-1 bg-transparent outline-none text-xs rounded-lg px-2.5 py-1.5"
              style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.text }} />
            <button onClick={addClientTask} disabled={addingTask || !newTask.trim()}
              className="px-2.5 rounded-lg disabled:opacity-40"
              style={{ background: C.goldFaint, border: `1px solid ${C.border}` }}>
              <Plus size={12} style={{ color: C.gold }} />
            </button>
          </div>
          {clientTasks.length === 0 ? (
            <p className="text-[11px]" style={{ color: C.textDim }}>No tasks yet — meeting action items land here automatically.</p>
          ) : (
            (['client', 'advisor'] as const).map(group => {
              const rows = clientTasks.filter(t => t.assignee === group)
              if (rows.length === 0) return null
              return (
                <div key={group} className="mb-2.5">
                  <p className="text-[9px] font-bold tracking-[0.15em] uppercase mb-1" style={{ color: group === 'client' ? 'rgba(96,165,250,0.7)' : C.goldDim }}>
                    {group === 'client' ? 'Their action items' : 'Your commitments'}
                  </p>
                  <div className="space-y-0.5">
                    {rows.map(t => (
                      <div key={t.id} className="flex items-start gap-2 py-1 px-1.5 rounded-lg group/task hover:bg-white/[0.025]">
                        <button onClick={() => toggleClientTask(t)}
                          className="w-3.5 h-3.5 rounded flex-shrink-0 flex items-center justify-center mt-px"
                          style={{ border: `1px solid ${t.completed ? C.gold : C.border}`, background: t.completed ? C.goldFaint : 'transparent' }}>
                          {t.completed && <Check size={9} style={{ color: C.gold }} />}
                        </button>
                        <span className="flex-1 text-xs leading-snug" style={{ color: t.completed ? C.textDim : C.text, textDecoration: t.completed ? 'line-through' : 'none' }}>
                          {t.title}
                          {t.source === 'meeting' && (
                            <span className="ml-1.5 text-[8px] px-1 py-0.5 rounded font-bold tracking-wide align-middle" style={{ background: 'rgba(255,255,255,0.05)', color: C.textDim }}>
                              MEETING
                            </span>
                          )}
                        </span>
                        <button onClick={() => deleteClientTask(t.id)} className="opacity-0 group-hover/task:opacity-100 transition-opacity p-0.5">
                          <Trash2 size={10} style={{ color: C.textDim }} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Add note */}
        <div>
          <p className="text-[10px] font-bold tracking-[0.15em] uppercase mb-2" style={{ color: C.goldDim }}>Add Note</p>
          <AutoTextarea
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Session notes, updates…"
            minRows={3}
            className="w-full bg-transparent outline-none text-sm"
            style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px', color: C.text }}
          />
          <button
            onClick={addNote} disabled={saving || !note.trim()}
            className="mt-2 px-4 py-1.5 rounded-lg text-xs font-bold tracking-wide disabled:opacity-40 transition-all"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            {saving ? 'Saving…' : 'Save note'}
          </button>
        </div>

        {/* Timeline */}
        {detail.interactions.length > 0 && (
          <div>
            <p className="text-[10px] font-bold tracking-[0.15em] uppercase mb-2" style={{ color: C.goldDim }}>Timeline</p>
            <div className="space-y-2">
              {detail.interactions.map((i: Interaction) => (
                <div key={i.id} className="flex gap-2">
                  <Clock size={11} className="flex-shrink-0 mt-0.5" style={{ color: C.textDim }} />
                  <div>
                    <p className="text-xs" style={{ color: C.text }}>{i.content}</p>
                    <p className="text-[10px] mt-0.5" style={{ color: C.textDim }}>{i.date}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Danger zone */}
        <div className="pt-2" style={{ borderTop: `1px solid ${C.border}` }}>
          <button
            onClick={deleteContact}
            disabled={deleting}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.22)', color: '#F87171' }}
          >
            <Trash2 size={12} />
            {deleting ? 'Deleting…' : 'Delete client'}
          </button>
        </div>
      </div>
    </motion.div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function ScClientsPage() {
  const router = useRouter()
  const [contacts, setContacts] = useState<Contact[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [selected, setSelected] = useState<Contact | null>(null)
  const [logMeetingOpen, setLogMeetingOpen] = useState(false)
  const loadSeqRef = useRef(0)

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current
    const params = new URLSearchParams()
    if (search) params.set('q', search)
    if (filterStatus) params.set('status', filterStatus)
    try {
      const res = await fetch(`/api/sc/clients?${params}`)
      if (!res.ok) return
      const { contacts: c } = await res.json() as { contacts: Contact[] }
      // Only the latest in-flight load applies — a slow earlier response
      // must not clobber a newer query's results.
      if (seq !== loadSeqRef.current) return
      setContacts(c ?? [])
    } catch {
      /* ignore — stale/failed load */
    } finally {
      if (seq === loadSeqRef.current) setLoading(false)
    }
  }, [search, filterStatus])

  useEffect(() => { load() }, [load])

  const updateContact = (c: Contact) => {
    setContacts(prev => prev.map(x => x.id === c.id ? c : x))
    setSelected(c)
  }

  // Archived clients are hidden from the default board — only shown when the
  // Archived filter is explicitly selected.
  const visibleContacts = filterStatus ? contacts : contacts.filter(c => c.status !== 'archived')

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: C.gold }}>Clients</h1>
          <p className="text-xs mt-0.5" style={{ color: C.textDim }}>{visibleContacts.length} {filterStatus === 'archived' ? 'archived' : 'total'}</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setLogMeetingOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold tracking-wide transition-all"
            style={{ background: C.surfaceAlt, border: `1px solid ${C.border}`, color: C.textDim }}
          >
            <ClipboardPaste size={14} /> Log Meeting
          </button>
          <button
            onClick={() => router.push('/sc/intake')}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold tracking-wide transition-all"
            style={{ background: C.goldFaint, border: `1px solid ${C.border}`, color: C.gold }}
          >
            <Plus size={14} /> Add Client
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: C.textDim }} />
          <input
            type="text" placeholder="Search clients…"
            value={search} onChange={e => setSearch(e.target.value)}
            className="w-full bg-transparent outline-none text-sm pl-9 pr-3 py-2 rounded-xl"
            style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.text }}
          />
        </div>
        <div className="flex gap-1.5">
          {['', ...STATUSES].map(s => {
            const cfg = s ? statusCfg(s) : null
            return (
              <button key={s || 'all'} onClick={() => setFilterStatus(s)}
                className="px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-all"
                style={{
                  background: filterStatus === s ? C.goldFaint : 'transparent',
                  border: `1px solid ${filterStatus === s ? C.gold : C.border}`,
                  color: filterStatus === s ? C.gold : C.textDim,
                }}>
                {s ? (cfg?.label ?? s) : 'All'}
              </button>
            )
          })}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl overflow-hidden" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <div className="grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-3 px-4 py-2.5 text-[10px] font-bold tracking-[0.15em] uppercase"
          style={{ color: C.textDim, borderBottom: `1px solid ${C.border}` }}>
          <span>Name</span><span>Type</span><span>Status</span><span>Last Contact</span><span></span>
        </div>

        {loading && <div className="px-4 py-8 text-center text-sm" style={{ color: C.textDim }}>Loading…</div>}
        {!loading && visibleContacts.length === 0 && (
          <div className="px-4 py-8 text-center text-sm" style={{ color: C.textDim }}>
            {filterStatus === 'archived' ? 'No archived clients.' : (
              <>No clients yet.{' '}
              <button onClick={() => router.push('/sc/intake')} style={{ color: C.gold }} className="underline">Add via Intake.</button></>
            )}
          </div>
        )}

        {visibleContacts.map((c, ci) => {
          const cfg = statusCfg(c.status)
          const lastContact = c.interactions[0]?.date
          const days = lastContact ? daysSince(lastContact) : null
          return (
            <motion.button key={c.id} onClick={() => setSelected(c)}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: ci * 0.04, duration: 0.25 }}
              whileHover={{ x: 3 }}
              className="w-full grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-3 items-center px-4 py-3 text-left transition-colors hover:bg-white/[0.025]"
              style={{ borderBottom: `1px solid rgba(201,168,76,0.06)` }}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg flex-shrink-0 flex items-center justify-center text-[11px] font-bold"
                  style={{ background: C.goldFaint, color: C.gold }}>
                  {initials(c.name)}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate" style={{ color: C.text }}>{c.name}</p>
                  {c.company && <p className="text-[10px] truncate" style={{ color: C.textDim }}>{c.company}</p>}
                </div>
              </div>
              <span className="text-xs" style={{ color: C.slate }}>{c.role}</span>
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: cfg.dot }} />
                <span className="text-[11px] font-semibold" style={{ color: cfg.dot }}>{cfg.label}</span>
              </div>
              <span className="text-[11px]" style={{ color: days !== null && days > 6 ? C.amber : C.textDim }}>
                {days === null ? '—' : days === 0 ? 'Today' : `${days}d ago`}
              </span>
              <ChevronRight size={13} style={{ color: C.textDim }} />
            </motion.button>
          )
        })}
      </div>

      {/* Detail drawer */}
      <AnimatePresence>
        {selected && (
          <DetailDrawer
            key={selected.id}
            contact={selected}
            onClose={() => setSelected(null)}
            onUpdate={updateContact}
            onDeleted={id => setContacts(prev => prev.filter(c => c.id !== id))}
          />
        )}
        {logMeetingOpen && (
          <LogMeetingModal onClose={() => setLogMeetingOpen(false)} onSaved={load} />
        )}
      </AnimatePresence>
    </div>
  )
}
