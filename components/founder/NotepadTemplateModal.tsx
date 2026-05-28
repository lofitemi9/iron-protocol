'use client'

import { useEffect, useState } from 'react'
import Modal from '@/components/ui/Modal'
import Button from '@/components/ui/Button'

export type NotepadTemplate = {
  id: string
  slug: string | null
  title: string
  content: string
  sortOrder: number
}

type Props = {
  open: boolean
  onClose: () => void
  template: NotepadTemplate | null
  onSaved: () => void
}

export default function NotepadTemplateModal({ open, onClose, template, onSaved }: Props) {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setTitle(template?.title ?? '')
    setContent(template?.content ?? '<p></p>')
    setError('')
  }, [open, template])

  const save = async () => {
    if (!title.trim()) {
      setError('Title is required')
      return
    }
    setSaving(true)
    setError('')
    try {
      const isEdit = !!template?.id
      const res = await fetch('/api/notepad-templates', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isEdit
            ? { id: template.id, title: title.trim(), content }
            : { title: title.trim(), content },
        ),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({})) as { error?: string }
        setError(d.error ?? 'Save failed')
        return
      }
      onSaved()
      onClose()
    } catch {
      setError('Save failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={template ? 'Edit template' : 'New template'}
      width="max-w-2xl"
    >
      <div className="space-y-4">
        <div>
          <label className="text-[10px] font-bold tracking-widest uppercase block mb-1.5" style={{ color: 'rgba(200,160,72,0.55)' }}>
            Template name
          </label>
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="e.g. Interview questions"
            className="w-full px-3 py-2 rounded-lg text-sm outline-none"
            style={{ background: 'rgba(8,14,32,0.6)', border: '1px solid rgba(80,120,200,0.2)', color: 'var(--color-espresso-light)' }}
          />
        </div>
        <div>
          <label className="text-[10px] font-bold tracking-widest uppercase block mb-1.5" style={{ color: 'rgba(200,160,72,0.55)' }}>
            Body (HTML)
          </label>
          <p className="text-[10px] mb-2" style={{ color: 'var(--color-espresso-muted)' }}>
            Same format as the notepad editor: <code>&lt;h2&gt;</code>, <code>&lt;ol&gt;</code>, <code>&lt;p&gt;</code>, <code>@pitch:latest</code> in text.
          </p>
          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            rows={14}
            className="w-full px-3 py-2 rounded-lg text-xs font-mono outline-none resize-y min-h-[200px]"
            style={{ background: 'rgba(8,14,32,0.6)', border: '1px solid rgba(80,120,200,0.2)', color: 'var(--color-espresso-light)' }}
          />
        </div>
        {error && <p className="text-xs" style={{ color: '#C86070' }}>{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save template'}</Button>
        </div>
      </div>
    </Modal>
  )
}
