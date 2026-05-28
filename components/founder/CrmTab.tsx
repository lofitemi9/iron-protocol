'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, X, Mail, Phone, Building2, Tag, ChevronRight, Loader2, Send, FileText, Users, TrendingUp, MessageSquare, Briefcase, Bell, Trash2, Pencil, Calendar } from 'lucide-react'
import { format } from 'date-fns'

// ── Types ──────────────────────────────────────────────────────────────────

type ContactRole = 'lead' | 'investor' | 'customer' | 'partner' | 'advisor' | 'other'
type DealStage = 'prospect' | 'contacted' | 'interested' | 'negotiating' | 'closed_won' | 'closed_lost'
type InteractionType = 'note' | 'call' | 'meeting' | 'email_sent' | 'email_received' | 'alfred_mention'

type Contact = {
  id: string; name: string; email?: string | null; phone?: string | null
  company?: string | null; role: ContactRole; status: string; tags: string[]
  notes?: string | null; updatedAt: string
  isReferred: boolean; referredBy?: string | null
  _count?: { interactions: number; deals: number }
  interactions?: { date: string; type: string }[]
  deals?: { id: string }[]
}

type Deal = {
  id: string; title: string; stage: DealStage; value?: number | null
  probability?: number | null; expectedCloseDate?: string | null
  notes?: string | null; contactId?: string | null
  contact?: { id: string; name: string; email?: string | null } | null
}

type Interaction = {
  id: string; type: InteractionType; subject?: string | null
  content: string; keyPoints: string[]; sentiment?: string | null
  date: string; createdAt: string; role?: string
}

type Reminder = {
  id: string; title: string; note?: string | null
  remindAt: string; fired: boolean; contactId?: string | null
}

// ── Constants ──────────────────────────────────────────────────────────────

const ROLE_COLORS: Record<ContactRole, { bg: string; border: string; color: string }> = {
  lead:     { bg: 'rgba(200,160,72,0.10)',  border: 'rgba(200,160,72,0.28)',  color: '#C8A048' },
  investor: { bg: 'rgba(100,150,220,0.10)', border: 'rgba(100,150,220,0.28)', color: '#6496DC' },
  customer: { bg: 'rgba(80,180,120,0.10)',  border: 'rgba(80,180,120,0.28)',  color: '#50B478' },
  partner:  { bg: 'rgba(180,100,200,0.10)', border: 'rgba(180,100,200,0.28)', color: '#B464C8' },
  advisor:  { bg: 'rgba(200,120,80,0.10)',  border: 'rgba(200,120,80,0.28)',  color: '#C87850' },
  other:    { bg: 'rgba(120,140,160,0.10)', border: 'rgba(120,140,160,0.28)', color: '#788CA0' },
}

const STAGE_CONFIG: Record<DealStage, { label: string; color: string; bg: string }> = {
  prospect:    { label: 'Prospect',    color: 'rgba(150,170,200,0.7)', bg: 'rgba(150,170,200,0.08)' },
  contacted:   { label: 'Contacted',   color: '#C8A048',               bg: 'rgba(200,160,72,0.10)' },
  interested:  { label: 'Interested',  color: '#6496DC',               bg: 'rgba(100,150,220,0.10)' },
  negotiating: { label: 'Negotiating', color: '#C87850',               bg: 'rgba(200,120,80,0.10)' },
  closed_won:  { label: 'Won',         color: '#50B478',               bg: 'rgba(80,180,120,0.10)' },
  closed_lost: { label: 'Lost',        color: 'rgba(180,80,80,0.7)',   bg: 'rgba(180,80,80,0.08)' },
}

const INTERACTION_ICONS: Record<InteractionType, string> = {
  note:            '📝',
  call:            '📞',
  meeting:         '🤝',
  email_sent:      '📤',
  email_received:  '📥',
  alfred_mention:  '🤖',
}

const SENTIMENT_COLORS: Record<string, string> = {
  positive: '#50B478',
  neutral:  'rgba(130,160,200,0.5)',
  negative: '#C86070',
}

const ALL_STAGES: DealStage[] = ['prospect', 'contacted', 'interested', 'negotiating', 'closed_won', 'closed_lost']

// ── Helpers ────────────────────────────────────────────────────────────────

function relativeDate(iso: string) {
  const d = new Date(iso)
  const diff = Date.now() - d.getTime()
  const days = Math.floor(diff / 86400000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  return format(d, 'MMM d')
}

// ── Main component ─────────────────────────────────────────────────────────

export default function CrmTab({ businessId }: { businessId: string }) {
  const [contacts, setContacts]           = useState<Contact[]>([])
  const [deals, setDeals]                 = useState<Deal[]>([])
  const [selected, setSelected]           = useState<Contact | null>(null)
  const [contactDetail, setContactDetail] = useState<{
    contact: Contact; deals: Deal[]; interactions: Interaction[]; alfredMentions: Interaction[]
  } | null>(null)
  const [view, setView]                   = useState<'contacts' | 'pipeline'>('contacts')
  const [loading, setLoading]             = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)

  // Modal states
  const [addContactOpen, setAddContactOpen] = useState(false)
  const [addDealOpen, setAddDealOpen]       = useState(false)
  const [logNoteOpen, setLogNoteOpen]       = useState(false)
  const [emailOpen, setEmailOpen]           = useState(false)
  const [editContactOpen, setEditContactOpen] = useState(false)
  const [reminderOpen, setReminderOpen]     = useState(false)

  // Reminder state
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [newReminder, setNewReminder] = useState({ title: '', note: '', remindAt: '' })

  // Form state — Add contact
  const [newContact, setNewContact] = useState({ name: '', email: '', phone: '', company: '', role: 'lead' as ContactRole, notes: '', isReferred: false, referredBy: '' })

  // Form state — Add deal
  const [newDeal, setNewDeal] = useState({ title: '', value: '', stage: 'prospect' as DealStage, probability: '', expectedCloseDate: '', notes: '' })

  // Form state — Edit deal
  const [editDealOpen, setEditDealOpen]     = useState(false)
  const [editDealTarget, setEditDealTarget] = useState<Deal | null>(null)
  const [editDealForm, setEditDealForm]     = useState({ title: '', value: '', stage: 'prospect' as DealStage, probability: '', expectedCloseDate: '', notes: '' })

  // Form state — Log note
  const [newNote, setNewNote] = useState({ type: 'note' as InteractionType, subject: '', content: '', createCalendarEvent: false, startTime: '', endTime: '' })

  // Form state — Send email
  const [emailForm, setEmailForm] = useState({ to: '', subject: '', body: '' })
  const [emailSending, setEmailSending] = useState(false)

  // Form state — Edit contact
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', company: '', role: 'lead' as ContactRole, notes: '', isReferred: false, referredBy: '' })

  // Saving flags
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [cRes, dRes] = await Promise.all([
        fetch(`/api/businesses/${businessId}/crm/contacts`),
        fetch(`/api/businesses/${businessId}/crm/deals`),
      ])
      if (cRes.ok) setContacts(await cRes.json())
      if (dRes.ok) setDeals(await dRes.json())
    } catch { /* network failure — leave existing data, clear loading below */ } finally {
      setLoading(false)
    }
  }, [businessId])

  useEffect(() => { load() }, [load])

  const loadReminders = useCallback(async (contactId: string) => {
    const res = await fetch(`/api/businesses/${businessId}/crm/reminders?contactId=${contactId}&fired=false`)
    if (res.ok) setReminders(await res.json())
  }, [businessId])

  const loadDetail = useCallback(async (contact: Contact) => {
    setSelected(contact)
    setDetailLoading(true)
    const [detailRes] = await Promise.all([
      fetch(`/api/businesses/${businessId}/crm/contacts/${contact.id}`),
      loadReminders(contact.id),
    ])
    if (detailRes.ok) setContactDetail(await detailRes.json())
    setDetailLoading(false)
  }, [businessId, loadReminders])

  const createContact = async () => {
    if (!newContact.name.trim()) return
    setSaving(true)
    const res = await fetch(`/api/businesses/${businessId}/crm/contacts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newContact),
    })
    if (res.ok) {
      await load()
      setAddContactOpen(false)
      setNewContact({ name: '', email: '', phone: '', company: '', role: 'lead', notes: '', isReferred: false, referredBy: '' })
    }
    setSaving(false)
  }

  const createDeal = async () => {
    if (!newDeal.title.trim()) return
    setSaving(true)
    const res = await fetch(`/api/businesses/${businessId}/crm/deals`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newDeal, contactId: selected?.id || null }),
    })
    if (res.ok) {
      const deal = await res.json()
      setDeals(prev => [deal, ...prev])
      if (selected) await loadDetail(selected)
      setAddDealOpen(false)
      setNewDeal({ title: '', value: '', stage: 'prospect', probability: '', expectedCloseDate: '', notes: '' })
    }
    setSaving(false)
  }

  const logNote = async () => {
    if (!newNote.content.trim() || !selected) return
    setSaving(true)
    const res = await fetch(`/api/businesses/${businessId}/crm/interactions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newNote, contactId: selected.id }),
    })
    if (res.ok) {
      await loadDetail(selected)
      await load()
      setLogNoteOpen(false)
      setNewNote({ type: 'note', subject: '', content: '', createCalendarEvent: false, startTime: '', endTime: '' })
    }
    setSaving(false)
  }

  const createReminder = async () => {
    if (!newReminder.title.trim() || !newReminder.remindAt || !selected) return
    setSaving(true)
    // datetime-local gives "YYYY-MM-DDTHH:mm" with no timezone — convert in the browser
    // so the server receives a correct UTC ISO string regardless of server timezone
    const remindAtUtc = new Date(newReminder.remindAt).toISOString()
    const res = await fetch(`/api/businesses/${businessId}/crm/reminders`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newReminder, remindAt: remindAtUtc, contactId: selected.id }),
    })
    if (res.ok) {
      await loadReminders(selected.id)
      setReminderOpen(false)
      setNewReminder({ title: '', note: '', remindAt: '' })
    }
    setSaving(false)
  }

  const deleteReminder = async (reminderId: string) => {
    await fetch(`/api/businesses/${businessId}/crm/reminders/${reminderId}`, { method: 'DELETE' })
    setReminders(prev => prev.filter(r => r.id !== reminderId))
  }

  const sendEmail = async () => {
    if (!emailForm.to.trim() || !emailForm.subject.trim() || !emailForm.body.trim()) return
    setEmailSending(true)
    const res = await fetch('/api/google/gmail', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(emailForm),
    })
    if (res.ok) {
      // Log to CRM interactions
      if (selected) {
        await fetch(`/api/businesses/${businessId}/crm/interactions`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'email_sent', subject: emailForm.subject, content: emailForm.body, contactId: selected.id }),
        })
        await loadDetail(selected)
        await load()
      }
      setEmailOpen(false)
      setEmailForm({ to: '', subject: '', body: '' })
    }
    setEmailSending(false)
  }

  const updateDealStage = async (dealId: string, stage: DealStage) => {
    await fetch(`/api/businesses/${businessId}/crm/deals/${dealId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stage }),
    })
    setDeals(prev => prev.map(d => d.id === dealId ? { ...d, stage } : d))
    if (contactDetail) {
      setContactDetail(prev => prev ? { ...prev, deals: prev.deals.map(d => d.id === dealId ? { ...d, stage } : d) } : prev)
    }
  }

  const deleteDeal = async (dealId: string) => {
    if (!confirm('Delete this deal?')) return
    await fetch(`/api/businesses/${businessId}/crm/deals/${dealId}`, { method: 'DELETE' })
    setDeals(prev => prev.filter(d => d.id !== dealId))
    if (contactDetail) setContactDetail(prev => prev ? { ...prev, deals: prev.deals.filter(d => d.id !== dealId) } : prev)
  }

  const openEditDeal = (deal: Deal) => {
    setEditDealTarget(deal)
    setEditDealForm({
      title: deal.title,
      value: deal.value?.toString() || '',
      stage: deal.stage,
      probability: deal.probability?.toString() || '',
      expectedCloseDate: deal.expectedCloseDate || '',
      notes: deal.notes || '',
    })
    setEditDealOpen(true)
  }

  const saveEditDeal = async () => {
    if (!editDealTarget) return
    setSaving(true)
    const res = await fetch(`/api/businesses/${businessId}/crm/deals/${editDealTarget.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editDealForm),
    })
    if (res.ok) {
      const updated = await res.json() as Deal
      setDeals(prev => prev.map(d => d.id === editDealTarget.id ? updated : d))
      if (contactDetail) setContactDetail(prev => prev ? { ...prev, deals: prev.deals.map(d => d.id === editDealTarget.id ? updated : d) } : prev)
      setEditDealOpen(false)
      setEditDealTarget(null)
    }
    setSaving(false)
  }

  const deleteContact = async (contactId: string) => {
    if (!confirm('Delete this contact and all their interactions?')) return
    await fetch(`/api/businesses/${businessId}/crm/contacts/${contactId}`, { method: 'DELETE' })
    setContacts(prev => prev.filter(c => c.id !== contactId))
    if (selected?.id === contactId) { setSelected(null); setContactDetail(null) }
  }

  const saveEditContact = async () => {
    if (!selected) return
    setSaving(true)
    const res = await fetch(`/api/businesses/${businessId}/crm/contacts/${selected.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(editForm),
    })
    if (res.ok) {
      await load()
      await loadDetail({ ...selected, ...editForm })
      setEditContactOpen(false)
    }
    setSaving(false)
  }

  // Stats
  const openDeals = deals.filter(d => d.stage !== 'closed_won' && d.stage !== 'closed_lost')
  const pipelineValue = openDeals.reduce((s, d) => s + (d.value || 0), 0)
  const referredCount = contacts.filter(c => c.isReferred).length

  const inputClass = "w-full bg-transparent border-b outline-none text-sm py-1.5 font-mono placeholder:opacity-30"
  const inputStyle = { borderColor: 'rgba(200,160,72,0.2)', color: 'var(--color-espresso-light)' }

  const allInteractions = contactDetail
    ? [...contactDetail.interactions, ...contactDetail.alfredMentions]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    : []

  return (
    <motion.div
      key="crm"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.18 }}
      className="space-y-4"
    >
      {/* Stats row */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: 'Contacts', value: contacts.length, icon: <Users size={13} /> },
          { label: 'Open Deals', value: openDeals.length, icon: <Briefcase size={13} /> },
          { label: 'Pipeline', value: pipelineValue > 0 ? `$${pipelineValue.toLocaleString()}` : '—', icon: <TrendingUp size={13} /> },
          { label: 'Referred', value: referredCount > 0 ? `${referredCount} / ${contacts.length}` : '—', icon: <span className="text-[11px]">🔗</span> },
        ].map(s => (
          <div key={s.label} className="p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(200,160,72,0.10)' }}>
            <div className="flex items-center gap-1.5 mb-1" style={{ color: 'rgba(200,160,72,0.45)' }}>{s.icon}<span className="text-[9px] font-bold tracking-widest uppercase">{s.label}</span></div>
            <p className="text-xl font-mono font-bold" style={{ color: '#C8A048' }}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* View toggle + add contact */}
      <div className="flex items-center justify-between">
        <div className="flex gap-1">
          {(['contacts', 'pipeline'] as const).map(v => (
            <button key={v} onClick={() => setView(v)}
              className="px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wider uppercase transition-all"
              style={view === v
                ? { background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }
                : { background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', color: 'rgba(130,160,200,0.4)' }}
            >{v}</button>
          ))}
        </div>
        <button onClick={() => setAddContactOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold tracking-wider uppercase transition-all hover:scale-105"
          style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.25)', color: '#C8A048' }}
        ><Plus size={11} />Contact</button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12"><Loader2 size={18} className="animate-spin" style={{ color: 'rgba(200,160,72,0.4)' }} /></div>
      ) : view === 'contacts' ? (
        /* ── CONTACTS VIEW ─────────────────────────────────────────────────── */
        <div className="grid grid-cols-1 md:grid-cols-[280px_1fr] gap-4 min-h-[400px]">

          {/* Contact list */}
          <div className="space-y-1.5">
            {contacts.length === 0 ? (
              <div className="text-center py-8" style={{ color: 'rgba(130,160,200,0.4)' }}>
                <Users size={28} className="mx-auto mb-2 opacity-30" />
                <p className="text-xs">No contacts yet — add one above.</p>
              </div>
            ) : contacts.map(c => {
              const roleStyle = ROLE_COLORS[c.role]
              const isActive = selected?.id === c.id
              return (
                <button key={c.id} onClick={() => loadDetail(c)} className="w-full text-left p-3 rounded-xl transition-all"
                  style={isActive
                    ? { background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.22)' }
                    : { background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.05)' }
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate" style={{ color: 'var(--color-espresso-light)' }}>{c.name}</p>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full capitalize"
                          style={{ background: roleStyle.bg, border: `1px solid ${roleStyle.border}`, color: roleStyle.color }}>
                          {c.role}
                        </span>
                        {c.isReferred && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(120,200,160,0.10)', border: '1px solid rgba(120,200,160,0.25)', color: '#78C8A0' }}>
                            🔗 referred
                          </span>
                        )}
                        {c.company && <span className="text-[10px] truncate" style={{ color: 'rgba(130,160,200,0.5)' }}>{c.company}</span>}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      {c.updatedAt && <span className="text-[9px]" style={{ color: 'rgba(130,160,200,0.35)' }}>{relativeDate(c.updatedAt)}</span>}
                      <div className="flex items-center gap-1.5">
                        {(c._count?.interactions ?? 0) > 0 && (
                          <span className="text-[9px] font-mono" style={{ color: 'rgba(130,160,200,0.4)' }}>{c._count?.interactions}</span>
                        )}
                        {isActive && <ChevronRight size={10} style={{ color: 'rgba(200,160,72,0.6)' }} />}
                      </div>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Contact detail */}
          <div className="rounded-xl overflow-hidden" style={{ background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(200,160,72,0.10)' }}>
            {!selected ? (
              <div className="flex items-center justify-center h-full py-16 text-center">
                <div>
                  <MessageSquare size={28} className="mx-auto mb-2 opacity-20" style={{ color: 'rgba(200,160,72,0.5)' }} />
                  <p className="text-xs" style={{ color: 'rgba(130,160,200,0.35)' }}>Select a contact to view their timeline</p>
                </div>
              </div>
            ) : detailLoading ? (
              <div className="flex items-center justify-center py-16"><Loader2 size={18} className="animate-spin" style={{ color: 'rgba(200,160,72,0.4)' }} /></div>
            ) : (
              <div className="p-4 space-y-4">
                {/* Contact header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold" style={{ color: 'var(--color-espresso-light)' }}>{selected.name}</h3>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full capitalize"
                        style={{ background: ROLE_COLORS[selected.role].bg, border: `1px solid ${ROLE_COLORS[selected.role].border}`, color: ROLE_COLORS[selected.role].color }}>
                        {selected.role}
                      </span>
                    </div>
                    <div className="space-y-0.5 mt-1">
                      {selected.company && <p className="text-xs flex items-center gap-1.5" style={{ color: 'rgba(130,160,200,0.6)' }}><Building2 size={10} />{selected.company}</p>}
                      {selected.email && <p className="text-xs flex items-center gap-1.5" style={{ color: 'rgba(130,160,200,0.6)' }}><Mail size={10} />{selected.email}</p>}
                      {selected.phone && <p className="text-xs flex items-center gap-1.5" style={{ color: 'rgba(130,160,200,0.6)' }}><Phone size={10} />{selected.phone}</p>}
                      {selected.isReferred && (
                        <p className="text-xs flex items-center gap-1.5 mt-0.5">
                          <span style={{ color: '#78C8A0' }}>🔗</span>
                          <span style={{ color: '#78C8A0' }}>Referred{selected.referredBy ? ` by ${selected.referredBy}` : ''}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1.5 flex-shrink-0 flex-wrap justify-end">
                    <button onClick={() => { setEmailForm({ to: selected.email || '', subject: '', body: '' }); setEmailOpen(true) }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all hover:scale-105"
                      style={{ background: 'rgba(100,150,220,0.10)', border: '1px solid rgba(100,150,220,0.25)', color: '#6496DC' }}
                    ><Mail size={10} />Email</button>
                    <button onClick={() => setLogNoteOpen(true)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all hover:scale-105"
                      style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.25)', color: '#C8A048' }}
                    ><FileText size={10} />Note</button>
                    <button onClick={() => setReminderOpen(true)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all hover:scale-105"
                      style={{ background: 'rgba(180,120,220,0.10)', border: '1px solid rgba(180,120,220,0.25)', color: '#B478DC' }}
                    ><Bell size={10} />Remind</button>
                    <button onClick={() => setAddDealOpen(true)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all hover:scale-105"
                      style={{ background: 'rgba(80,180,120,0.10)', border: '1px solid rgba(80,180,120,0.25)', color: '#50B478' }}
                    ><Plus size={10} />Deal</button>
                    <button onClick={() => { setEditForm({ name: selected.name, email: selected.email || '', phone: selected.phone || '', company: selected.company || '', role: selected.role, notes: selected.notes || '', isReferred: selected.isReferred, referredBy: selected.referredBy || '' }); setEditContactOpen(true) }}
                      className="px-2 py-1.5 rounded-lg text-[10px] opacity-40 hover:opacity-80 transition-opacity"
                      style={{ border: '1px solid rgba(255,255,255,0.06)', color: 'var(--color-espresso-muted)' }}
                    >Edit</button>
                    <button onClick={() => deleteContact(selected.id)}
                      className="px-2 py-1.5 rounded-lg text-[10px] opacity-30 hover:opacity-70 transition-opacity"
                      style={{ border: '1px solid rgba(180,80,80,0.2)', color: '#C86070' }}
                    ><X size={10} /></button>
                  </div>
                </div>

                {/* Deals for this contact */}
                {contactDetail && contactDetail.deals.length > 0 && (
                  <div>
                    <p className="text-[9px] font-bold tracking-widest uppercase mb-2" style={{ color: 'rgba(200,160,72,0.45)' }}>Deals</p>
                    <div className="space-y-1.5">
                      {contactDetail.deals.map(d => (
                        <div key={d.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg"
                          style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
                          <div>
                            <p className="text-xs font-semibold" style={{ color: 'var(--color-espresso-light)' }}>{d.title}</p>
                            {d.value && <p className="text-[10px] font-mono" style={{ color: 'rgba(200,160,72,0.6)' }}>${d.value.toLocaleString()}</p>}
                          </div>
                          <select
                            value={d.stage}
                            onChange={e => updateDealStage(d.id, e.target.value as DealStage)}
                            className="text-[10px] font-bold px-2 py-1 rounded-lg outline-none cursor-pointer"
                            style={{ background: STAGE_CONFIG[d.stage].bg, border: `1px solid ${STAGE_CONFIG[d.stage].color}33`, color: STAGE_CONFIG[d.stage].color }}
                          >
                            {ALL_STAGES.map(s => <option key={s} value={s}>{STAGE_CONFIG[s].label}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Upcoming reminders */}
                {reminders.length > 0 && (
                  <div>
                    <p className="text-[9px] font-bold tracking-widest uppercase mb-2" style={{ color: 'rgba(180,120,220,0.55)' }}>Reminders</p>
                    <div className="space-y-1.5">
                      {reminders.map(r => (
                        <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg"
                          style={{ background: 'rgba(180,120,220,0.06)', border: '1px solid rgba(180,120,220,0.18)' }}>
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <Bell size={10} style={{ color: '#B478DC', flexShrink: 0 }} />
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold truncate" style={{ color: 'var(--color-espresso-light)' }}>{r.title}</p>
                              <p className="text-[10px]" style={{ color: 'rgba(180,120,220,0.6)' }}>{format(new Date(r.remindAt), 'MMM d, h:mm a')}</p>
                            </div>
                          </div>
                          <button onClick={() => deleteReminder(r.id)} className="opacity-30 hover:opacity-70 transition-opacity flex-shrink-0">
                            <X size={10} style={{ color: '#C86070' }} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Interaction timeline */}
                <div>
                  <p className="text-[9px] font-bold tracking-widest uppercase mb-2" style={{ color: 'rgba(200,160,72,0.45)' }}>Timeline</p>
                  {allInteractions.length === 0 ? (
                    <p className="text-xs py-4 text-center" style={{ color: 'rgba(130,160,200,0.35)' }}>No interactions yet — log a note or send an email.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {allInteractions.map((ix) => (
                        <div key={ix.id} className="flex gap-2.5">
                          <div className="text-sm leading-none mt-0.5 flex-shrink-0">{INTERACTION_ICONS[ix.type]}</div>
                          <div className="flex-1 min-w-0 pb-2.5" style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] font-semibold capitalize" style={{ color: 'var(--color-espresso-light)' }}>
                                  {ix.type === 'alfred_mention' ? (ix.role === 'user' ? 'You said' : 'Alfred said') : ix.type.replace('_', ' ')}
                                </span>
                                {ix.subject && <span className="text-[10px]" style={{ color: 'rgba(130,160,200,0.6)' }}>— {ix.subject}</span>}
                                {ix.sentiment && ix.type !== 'alfred_mention' && (
                                  <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: SENTIMENT_COLORS[ix.sentiment] || 'transparent' }} />
                                )}
                              </div>
                              <span className="text-[9px] flex-shrink-0" style={{ color: 'rgba(130,160,200,0.35)' }}>{relativeDate(ix.createdAt)}</span>
                            </div>
                            <p className="text-[11px] mt-0.5 leading-relaxed" style={{ color: 'rgba(180,200,220,0.6)' }}>
                              {ix.content.length > 180 ? ix.content.slice(0, 180) + '…' : ix.content}
                            </p>
                            {ix.keyPoints.length > 0 && (
                              <div className="mt-1.5 space-y-0.5">
                                {ix.keyPoints.map((kp, ki) => (
                                  <p key={ki} className="text-[10px] flex gap-1.5" style={{ color: 'rgba(200,220,200,0.75)' }}>
                                    <span style={{ color: 'rgba(80,180,120,0.7)' }}>·</span>{kp}
                                  </p>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ── PIPELINE VIEW ─────────────────────────────────────────────────── */
        <div className="space-y-3">
          {/* Weighted pipeline summary */}
          {(() => {
            const openPipe = deals.filter(d => d.stage !== 'closed_won' && d.stage !== 'closed_lost')
            const weighted = openPipe.reduce((s, d) => s + (d.value || 0) * ((d.probability ?? 50) / 100), 0)
            const won = deals.filter(d => d.stage === 'closed_won').reduce((s, d) => s + (d.value || 0), 0)
            return weighted > 0 || won > 0 ? (
              <div className="flex items-center gap-4 px-1">
                {weighted > 0 && <span className="text-[10px]" style={{ color: 'rgba(200,120,80,0.8)' }}>Weighted: <span className="font-mono font-bold">${Math.round(weighted).toLocaleString()}</span></span>}
                {won > 0 && <span className="text-[10px]" style={{ color: '#50B478' }}>Won: <span className="font-mono font-bold">${won.toLocaleString()}</span></span>}
              </div>
            ) : null
          })()}

          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))' }}>
            {ALL_STAGES.map(stage => {
              const stageDeals = deals.filter(d => d.stage === stage)
              const cfg = STAGE_CONFIG[stage]
              const colTotal = stageDeals.reduce((s, d) => s + (d.value || 0), 0)
              return (
                <div key={stage} className="rounded-xl p-3 space-y-2 flex flex-col" style={{ background: cfg.bg, border: `1px solid ${cfg.color}22`, minHeight: 120 }}>
                  {/* Column header */}
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10px] font-bold tracking-widest uppercase truncate" style={{ color: cfg.color }}>{cfg.label}</span>
                      {stageDeals.length > 0 && <span className="text-[9px] font-bold px-1 py-0.5 rounded-full flex-shrink-0" style={{ background: `${cfg.color}18`, color: cfg.color }}>{stageDeals.length}</span>}
                    </div>
                    <button
                      onClick={() => { setNewDeal(p => ({ ...p, stage })); setAddDealOpen(true) }}
                      className="flex-shrink-0 p-0.5 rounded opacity-40 hover:opacity-90 transition-opacity"
                      style={{ color: cfg.color }}
                      title={`Add deal to ${cfg.label}`}
                    ><Plus size={11} /></button>
                  </div>
                  {colTotal > 0 && (
                    <p className="text-[10px] font-mono font-bold -mt-1" style={{ color: `${cfg.color}99` }}>${colTotal.toLocaleString()}</p>
                  )}

                  {/* Deal cards */}
                  <div className="space-y-2 flex-1">
                    {stageDeals.length === 0 ? (
                      <p className="text-[10px] text-center py-3 opacity-20" style={{ color: cfg.color }}>—</p>
                    ) : stageDeals.map(d => (
                      <div key={d.id} className="group p-2.5 rounded-lg space-y-1.5 relative" style={{ background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.05)' }}>
                        {/* Edit / Delete buttons — visible on hover */}
                        <div className="absolute top-1.5 right-1.5 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => openEditDeal(d)}
                            className="p-1 rounded hover:bg-white/10 transition-colors"
                            title="Edit deal"
                          ><Pencil size={9} style={{ color: 'rgba(200,160,72,0.7)' }} /></button>
                          <button
                            onClick={() => deleteDeal(d.id)}
                            className="p-1 rounded hover:bg-white/10 transition-colors"
                            title="Delete deal"
                          ><Trash2 size={9} style={{ color: 'rgba(200,80,60,0.7)' }} /></button>
                        </div>

                        <p className="text-[11px] font-semibold leading-snug pr-10" style={{ color: 'var(--color-espresso-light)' }}>{d.title}</p>
                        {d.contact && <p className="text-[10px]" style={{ color: 'rgba(130,160,200,0.5)' }}>{d.contact.name}</p>}

                        <div className="flex items-center gap-2 flex-wrap">
                          {d.value != null && d.value > 0 && (
                            <span className="text-[11px] font-mono font-bold" style={{ color: cfg.color }}>${d.value.toLocaleString()}</span>
                          )}
                          {d.probability != null && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded-full font-bold" style={{ background: `${cfg.color}15`, color: `${cfg.color}CC` }}>{d.probability}%</span>
                          )}
                        </div>

                        {d.expectedCloseDate && (
                          <p className="text-[9px] flex items-center gap-1" style={{ color: 'rgba(130,160,200,0.45)' }}>
                            <Calendar size={8} />
                            {format(new Date(d.expectedCloseDate), 'MMM d')}
                          </p>
                        )}

                        {d.notes && <p className="text-[9px] leading-snug line-clamp-2" style={{ color: 'rgba(130,160,200,0.4)' }}>{d.notes}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
          <button onClick={() => setAddDealOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all hover:scale-105"
            style={{ background: 'rgba(200,160,72,0.08)', border: '1px solid rgba(200,160,72,0.18)', color: '#C8A048' }}
          ><Plus size={11} />Add Deal</button>
        </div>
      )}

      {/* ── Modals ──────────────────────────────────────────────────────────── */}
      <AnimatePresence>

        {/* Add Contact */}
        {addContactOpen && (
          <Modal title="Add Contact" onClose={() => setAddContactOpen(false)}>
            <div className="space-y-4">
              <Field label="Name *"><input value={newContact.name} onChange={e => setNewContact(p => ({ ...p, name: e.target.value }))} placeholder="Full name" className={inputClass} style={inputStyle} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Email"><input value={newContact.email} onChange={e => setNewContact(p => ({ ...p, email: e.target.value }))} placeholder="email@example.com" className={inputClass} style={inputStyle} /></Field>
                <Field label="Phone"><input value={newContact.phone} onChange={e => setNewContact(p => ({ ...p, phone: e.target.value }))} placeholder="+1 (555) 000-0000" className={inputClass} style={inputStyle} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Company"><input value={newContact.company} onChange={e => setNewContact(p => ({ ...p, company: e.target.value }))} placeholder="Company name" className={inputClass} style={inputStyle} /></Field>
                <Field label="Role">
                  <select value={newContact.role} onChange={e => setNewContact(p => ({ ...p, role: e.target.value as ContactRole }))} className={inputClass} style={inputStyle}>
                    {(['lead','investor','customer','partner','advisor','other'] as ContactRole[]).map(r => <option key={r} value={r} className="bg-gray-900 capitalize">{r}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Notes"><input value={newContact.notes} onChange={e => setNewContact(p => ({ ...p, notes: e.target.value }))} placeholder="Initial notes…" className={inputClass} style={inputStyle} /></Field>
              {/* Referral */}
              <div className="flex items-center gap-3 pt-1">
                <button type="button" onClick={() => setNewContact(p => ({ ...p, isReferred: !p.isReferred, referredBy: p.isReferred ? '' : p.referredBy }))}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all"
                  style={newContact.isReferred
                    ? { background: 'rgba(120,200,160,0.12)', border: '1px solid rgba(120,200,160,0.3)', color: '#78C8A0' }
                    : { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(130,160,200,0.4)' }}
                >🔗 {newContact.isReferred ? 'Referred ✓' : 'Mark as Referred'}</button>
                {newContact.isReferred && (
                  <input value={newContact.referredBy} onChange={e => setNewContact(p => ({ ...p, referredBy: e.target.value }))}
                    placeholder="Referred by (name)…" className={`flex-1 ${inputClass}`} style={inputStyle} />
                )}
              </div>
              <ModalFooter onCancel={() => setAddContactOpen(false)} onConfirm={createContact} saving={saving} label="Add Contact" />
            </div>
          </Modal>
        )}

        {/* Add Deal */}
        {addDealOpen && (
          <Modal title={selected ? `Add Deal — ${selected.name}` : 'Add Deal'} onClose={() => setAddDealOpen(false)}>
            <div className="space-y-4">
              <Field label="Deal Title *"><input value={newDeal.title} onChange={e => setNewDeal(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Seed Round — Sarah Chen" className={inputClass} style={inputStyle} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Value ($)"><input type="number" value={newDeal.value} onChange={e => setNewDeal(p => ({ ...p, value: e.target.value }))} placeholder="0" className={inputClass} style={inputStyle} /></Field>
                <Field label="Stage">
                  <select value={newDeal.stage} onChange={e => setNewDeal(p => ({ ...p, stage: e.target.value as DealStage }))} className={inputClass} style={inputStyle}>
                    {ALL_STAGES.map(s => <option key={s} value={s} className="bg-gray-900">{STAGE_CONFIG[s].label}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Probability (%)"><input type="number" min="0" max="100" value={newDeal.probability} onChange={e => setNewDeal(p => ({ ...p, probability: e.target.value }))} placeholder="e.g. 60" className={inputClass} style={inputStyle} /></Field>
                <Field label="Expected Close"><input type="date" value={newDeal.expectedCloseDate} onChange={e => setNewDeal(p => ({ ...p, expectedCloseDate: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
              </div>
              <Field label="Notes"><input value={newDeal.notes} onChange={e => setNewDeal(p => ({ ...p, notes: e.target.value }))} placeholder="Any context…" className={inputClass} style={inputStyle} /></Field>
              <ModalFooter onCancel={() => setAddDealOpen(false)} onConfirm={createDeal} saving={saving} label="Add Deal" />
            </div>
          </Modal>
        )}

        {/* Edit Deal */}
        {editDealOpen && editDealTarget && (
          <Modal title={`Edit Deal — ${editDealTarget.title}`} onClose={() => { setEditDealOpen(false); setEditDealTarget(null) }}>
            <div className="space-y-4">
              <Field label="Deal Title *"><input value={editDealForm.title} onChange={e => setEditDealForm(p => ({ ...p, title: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Value ($)"><input type="number" value={editDealForm.value} onChange={e => setEditDealForm(p => ({ ...p, value: e.target.value }))} placeholder="0" className={inputClass} style={inputStyle} /></Field>
                <Field label="Stage">
                  <select value={editDealForm.stage} onChange={e => setEditDealForm(p => ({ ...p, stage: e.target.value as DealStage }))} className={inputClass} style={inputStyle}>
                    {ALL_STAGES.map(s => <option key={s} value={s} className="bg-gray-900">{STAGE_CONFIG[s].label}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Probability (%)"><input type="number" min="0" max="100" value={editDealForm.probability} onChange={e => setEditDealForm(p => ({ ...p, probability: e.target.value }))} placeholder="e.g. 60" className={inputClass} style={inputStyle} /></Field>
                <Field label="Expected Close"><input type="date" value={editDealForm.expectedCloseDate} onChange={e => setEditDealForm(p => ({ ...p, expectedCloseDate: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
              </div>
              <Field label="Notes"><input value={editDealForm.notes} onChange={e => setEditDealForm(p => ({ ...p, notes: e.target.value }))} placeholder="Any context…" className={inputClass} style={inputStyle} /></Field>
              <ModalFooter onCancel={() => { setEditDealOpen(false); setEditDealTarget(null) }} onConfirm={saveEditDeal} saving={saving} label="Save Changes" icon={<Pencil size={12} />} />
            </div>
          </Modal>
        )}

        {/* Log Note */}
        {logNoteOpen && selected && (
          <Modal title={`Log — ${selected.name}`} onClose={() => setLogNoteOpen(false)}>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Field label="Type">
                  <select value={newNote.type} onChange={e => setNewNote(p => ({ ...p, type: e.target.value as InteractionType }))} className={inputClass} style={inputStyle}>
                    {(['note','call','meeting','email_sent','email_received'] as InteractionType[]).map(t => <option key={t} value={t} className="bg-gray-900">{t.replace('_', ' ')}</option>)}
                  </select>
                </Field>
                <Field label="Subject"><input value={newNote.subject} onChange={e => setNewNote(p => ({ ...p, subject: e.target.value }))} placeholder="Brief subject" className={inputClass} style={inputStyle} /></Field>
              </div>
              <Field label="Content *">
                <textarea value={newNote.content} onChange={e => setNewNote(p => ({ ...p, content: e.target.value }))} placeholder="What happened, what was discussed, any commitments…" rows={4} className="w-full bg-transparent border outline-none text-sm p-2.5 rounded-lg resize-none placeholder:opacity-30" style={{ borderColor: 'rgba(200,160,72,0.15)', color: 'var(--color-espresso-light)' }} />
              </Field>
              {/* Calendar integration — only for meetings */}
              {newNote.type === 'meeting' && (
                <div className="space-y-3 pt-1 border-t" style={{ borderColor: 'rgba(200,160,72,0.1)' }}>
                  <button type="button" onClick={() => setNewNote(p => ({ ...p, createCalendarEvent: !p.createCalendarEvent }))}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all"
                    style={newNote.createCalendarEvent
                      ? { background: 'rgba(80,180,120,0.12)', border: '1px solid rgba(80,180,120,0.3)', color: '#50B478' }
                      : { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(130,160,200,0.4)' }}
                  >📅 {newNote.createCalendarEvent ? 'Add to Calendar ✓' : 'Add to Google Calendar'}</button>
                  {newNote.createCalendarEvent && (
                    <div className="grid grid-cols-2 gap-4">
                      <Field label="Start Time"><input type="time" value={newNote.startTime} onChange={e => setNewNote(p => ({ ...p, startTime: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
                      <Field label="End Time"><input type="time" value={newNote.endTime} onChange={e => setNewNote(p => ({ ...p, endTime: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
                    </div>
                  )}
                </div>
              )}
              <ModalFooter onCancel={() => setLogNoteOpen(false)} onConfirm={logNote} saving={saving} label="Log Interaction" />
            </div>
          </Modal>
        )}

        {/* Send Email */}
        {emailOpen && (
          <Modal title={`Email${selected ? ` — ${selected.name}` : ''}`} onClose={() => setEmailOpen(false)}>
            <div className="space-y-4">
              <Field label="To *"><input value={emailForm.to} onChange={e => setEmailForm(p => ({ ...p, to: e.target.value }))} placeholder="recipient@example.com" className={inputClass} style={inputStyle} /></Field>
              <Field label="Subject *"><input value={emailForm.subject} onChange={e => setEmailForm(p => ({ ...p, subject: e.target.value }))} placeholder="Email subject" className={inputClass} style={inputStyle} /></Field>
              <Field label="Body *">
                <textarea value={emailForm.body} onChange={e => setEmailForm(p => ({ ...p, body: e.target.value }))} placeholder="Email body…" rows={6} className="w-full bg-transparent border outline-none text-sm p-2.5 rounded-lg resize-none placeholder:opacity-30" style={{ borderColor: 'rgba(200,160,72,0.15)', color: 'var(--color-espresso-light)' }} />
              </Field>
              <ModalFooter onCancel={() => setEmailOpen(false)} onConfirm={sendEmail} saving={emailSending} label="Send Email" icon={<Send size={12} />} />
            </div>
          </Modal>
        )}

        {/* Edit Contact */}
        {editContactOpen && selected && (
          <Modal title={`Edit — ${selected.name}`} onClose={() => setEditContactOpen(false)}>
            <div className="space-y-4">
              <Field label="Name"><input value={editForm.name} onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Email"><input value={editForm.email} onChange={e => setEditForm(p => ({ ...p, email: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
                <Field label="Phone"><input value={editForm.phone} onChange={e => setEditForm(p => ({ ...p, phone: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Company"><input value={editForm.company} onChange={e => setEditForm(p => ({ ...p, company: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
                <Field label="Role">
                  <select value={editForm.role} onChange={e => setEditForm(p => ({ ...p, role: e.target.value as ContactRole }))} className={inputClass} style={inputStyle}>
                    {(['lead','investor','customer','partner','advisor','other'] as ContactRole[]).map(r => <option key={r} value={r} className="bg-gray-900 capitalize">{r}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Notes"><input value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
              {/* Referral */}
              <div className="flex items-center gap-3 pt-1">
                <button type="button" onClick={() => setEditForm(p => ({ ...p, isReferred: !p.isReferred, referredBy: p.isReferred ? '' : p.referredBy }))}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-all"
                  style={editForm.isReferred
                    ? { background: 'rgba(120,200,160,0.12)', border: '1px solid rgba(120,200,160,0.3)', color: '#78C8A0' }
                    : { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(130,160,200,0.4)' }}
                >🔗 {editForm.isReferred ? 'Referred ✓' : 'Mark as Referred'}</button>
                {editForm.isReferred && (
                  <input value={editForm.referredBy} onChange={e => setEditForm(p => ({ ...p, referredBy: e.target.value }))}
                    placeholder="Referred by (name)…" className={`flex-1 ${inputClass}`} style={inputStyle} />
                )}
              </div>
              <ModalFooter onCancel={() => setEditContactOpen(false)} onConfirm={saveEditContact} saving={saving} label="Save Changes" />
            </div>
          </Modal>
        )}

        {/* Set Reminder */}
        {reminderOpen && selected && (
          <Modal title={`Remind — ${selected.name}`} onClose={() => setReminderOpen(false)}>
            <div className="space-y-4">
              <Field label="Reminder Title *"><input value={newReminder.title} onChange={e => setNewReminder(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Follow up on proposal" className={inputClass} style={inputStyle} /></Field>
              <Field label="When *"><input type="datetime-local" value={newReminder.remindAt} onChange={e => setNewReminder(p => ({ ...p, remindAt: e.target.value }))} className={inputClass} style={inputStyle} /></Field>
              <Field label="Note"><input value={newReminder.note} onChange={e => setNewReminder(p => ({ ...p, note: e.target.value }))} placeholder="Optional context…" className={inputClass} style={inputStyle} /></Field>
              <ModalFooter onCancel={() => setReminderOpen(false)} onConfirm={createReminder} saving={saving} label="Set Reminder" icon={<Bell size={12} />} />
            </div>
          </Modal>
        )}

      </AnimatePresence>
    </motion.div>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, y: 8 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 8 }}
        transition={{ duration: 0.15 }}
        className="w-full max-w-md rounded-2xl p-5"
        style={{ background: '#0D1226', border: '1px solid rgba(200,160,72,0.18)', boxShadow: '0 20px 60px rgba(0,0,0,0.8)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold tracking-wide" style={{ color: '#C8A048' }}>{title}</h3>
          <button onClick={onClose} className="opacity-40 hover:opacity-80 transition-opacity"><X size={14} style={{ color: 'var(--color-espresso-muted)' }} /></button>
        </div>
        {children}
      </motion.div>
    </motion.div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[9px] font-bold tracking-widest uppercase block mb-1" style={{ color: 'rgba(200,160,72,0.45)' }}>{label}</label>
      {children}
    </div>
  )
}

function ModalFooter({ onCancel, onConfirm, saving, label, icon }: { onCancel: () => void; onConfirm: () => void; saving: boolean; label: string; icon?: React.ReactNode }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button onClick={onCancel} className="px-4 py-2 rounded-xl text-xs font-semibold opacity-40 hover:opacity-70 transition-opacity" style={{ color: 'var(--color-espresso-muted)' }}>Cancel</button>
      <button onClick={onConfirm} disabled={saving}
        className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold tracking-wider uppercase transition-all hover:scale-105 disabled:opacity-40"
        style={{ background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
      >
        {saving ? <Loader2 size={12} className="animate-spin" /> : icon}
        {label}
      </button>
    </div>
  )
}
