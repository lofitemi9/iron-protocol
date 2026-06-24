'use client'

import { useRef, useLayoutEffect, type TextareaHTMLAttributes } from 'react'

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number }

/**
 * Drop-in <textarea> that grows with its content instead of staying a fixed
 * height (which made long notes scroll inside a tiny box and feel like they
 * "shrank" while typing). It never collapses below `minRows` — an empty box
 * keeps its full starting height. Style/className pass straight through so
 * callers keep their existing look; only the height is managed here.
 */
export default function AutoTextarea({ value, minRows = 2, style, ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const minHeight = useRef(0)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // Capture the natural height the browser gives `rows={minRows}` once, before
    // we ever set an explicit height — this becomes the floor so the box doesn't
    // collapse to a single line when empty.
    if (!minHeight.current) minHeight.current = el.clientHeight
    el.style.height = 'auto'
    el.style.height = `${Math.max(el.scrollHeight, minHeight.current)}px`
  }, [value, minRows])

  return (
    <textarea
      ref={ref}
      value={value}
      rows={minRows}
      style={{ resize: 'none', overflow: 'hidden', ...style }}
      {...rest}
    />
  )
}
