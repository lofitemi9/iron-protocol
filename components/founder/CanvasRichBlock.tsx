'use client'

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { Bold, Highlighter } from 'lucide-react'
import { stripUnsafeHtml } from '@/lib/venture-note-refs'

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Plain-text canvas values → HTML; already-HTML passes through. */
/** Strip tags for previews and plain-text fallbacks. */
export function canvasValueToPlain(value: string): string {
  const v = value?.trim() ?? ''
  if (!v) return ''
  if (!/<[a-z][\s\S]*>/i.test(v)) return v
  return v
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function canvasValueToHtml(value: string): string {
  const v = value?.trim() ?? ''
  if (!v) return '<p><br></p>'
  if (/<[a-z][\s\S]*>/i.test(v)) return v
  return v
    .split('\n')
    .map(line => {
      const t = escapeHtml(line)
      return t ? `<p>${t}</p>` : '<p><br></p>'
    })
    .join('')
}

type Props = {
  label: string
  hint: string
  value: string
  onChange: (v: string) => void
  color: string
  border: string
  minH?: number
}

export default function CanvasRichBlock({ label, hint, value, onChange, color, border, minH = 72 }: Props) {
  const editorRef = useRef<HTMLDivElement>(null)
  const minEditorH = Math.max(48, minH - 52)

  const adjustHeight = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(minEditorH, el.scrollHeight)}px`
  }, [minEditorH])

  const emitChange = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    onChange(stripUnsafeHtml(el.innerHTML))
    adjustHeight()
  }, [onChange, adjustHeight])

  useLayoutEffect(() => {
    const el = editorRef.current
    if (!el) return
    el.innerHTML = canvasValueToHtml(value)
    adjustHeight()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, [])

  useEffect(() => {
    const el = editorRef.current
    if (!el || document.activeElement === el) return
    el.innerHTML = canvasValueToHtml(value)
    adjustHeight()
  }, [value, adjustHeight])

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.focus()
    document.execCommand(cmd, false, val)
    emitChange()
  }

  const applyHighlight = () => {
    editorRef.current?.focus()
    const sel = window.getSelection()
    if (!sel?.rangeCount || sel.isCollapsed) return
    const range = sel.getRangeAt(0)
    if (!editorRef.current?.contains(range.commonAncestorContainer)) return
    const mark = document.createElement('mark')
    mark.className = 'canvas-highlight'
    try {
      range.surroundContents(mark)
    } catch {
      document.execCommand('hiliteColor', false, 'rgba(200,160,72,0.38)')
    }
    emitChange()
  }

  return (
    <div
      className="flex flex-col rounded-xl h-full"
      style={{ background: color, border: `1px solid ${border}`, minHeight: minH }}
    >
      <div className="px-3 pt-2 pb-1 flex items-center justify-between gap-2 flex-shrink-0">
        <p className="text-[9px] font-bold tracking-widest uppercase" style={{ color: border }}>{label}</p>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Bold"
            onMouseDown={e => { e.preventDefault(); exec('bold') }}
            className="p-1 rounded transition-opacity hover:opacity-80"
            style={{ color: 'rgba(200,160,72,0.75)' }}
          >
            <Bold size={12} />
          </button>
          <button
            type="button"
            title="Highlight"
            onMouseDown={e => { e.preventDefault(); applyHighlight() }}
            className="p-1 rounded transition-opacity hover:opacity-80"
            style={{ color: 'rgba(200,160,72,0.75)' }}
          >
            <Highlighter size={12} />
          </button>
        </div>
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={hint}
        onInput={emitChange}
        onBlur={emitChange}
        className="canvas-rich-block-editor outline-none px-3 pb-3 text-xs leading-relaxed w-full overflow-hidden"
        style={{ color: 'var(--color-espresso-light)', minHeight: minEditorH }}
      />
    </div>
  )
}
