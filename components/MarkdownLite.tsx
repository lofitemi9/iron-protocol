'use client'

import React from 'react'

/**
 * Dependency-free renderer for the small markdown subset AI responses emit:
 * #/##/### headings, **bold**, dash/star/dot bullets, 1. numbered lists, blank-line
 * paragraph spacing. Unmatched markers pass through as literal text, and plain
 * lines render one-per-line (same visual result as the old split('\n') + <br>).
 * Pass `accent` (e.g. SC gold) to tint headings and list markers; omit it on
 * personal surfaces to inherit the bubble's text color.
 */

type Props = {
  text: string
  accent?: string
  className?: string
}

function renderInline(line: string): React.ReactNode {
  const parts = line.split(/\*\*([^*]+)\*\*/g)
  if (parts.length === 1) return line
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  )
}

const HEADING_CLASS = ['text-[1.05em]', 'text-[1em]', 'text-[0.95em]']

export function MarkdownLite({ text, accent, className }: Props) {
  const accentStyle = accent ? { color: accent } : undefined
  const nodes: React.ReactNode[] = []

  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd()

    if (!line.trim()) {
      nodes.push(<div key={i} className="h-2" aria-hidden />)
      return
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/)
    if (heading) {
      nodes.push(
        <p
          key={i}
          className={`${HEADING_CLASS[heading[1].length - 1]} font-semibold mt-1`}
          style={accentStyle}
        >
          {renderInline(heading[2])}
        </p>
      )
      return
    }

    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    if (bullet) {
      nodes.push(
        <div key={i} className="flex gap-2 pl-1">
          <span className="select-none" style={accentStyle}>
            {'•'}
          </span>
          <span className="flex-1 min-w-0">{renderInline(bullet[1])}</span>
        </div>
      )
      return
    }

    const numbered = line.match(/^\s*(\d{1,3})[.)]\s+(.*)$/)
    if (numbered) {
      nodes.push(
        <div key={i} className="flex gap-2 pl-1">
          <span className="select-none tabular-nums" style={accentStyle}>
            {numbered[1]}.
          </span>
          <span className="flex-1 min-w-0">{renderInline(numbered[2])}</span>
        </div>
      )
      return
    }

    nodes.push(<p key={i}>{renderInline(line)}</p>)
  })

  return <div className={className}>{nodes}</div>
}
