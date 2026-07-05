'use client'

import type { RenderBlock as RenderBlockT } from '@/lib/capabilities/render-blocks'

export default function RenderBlock({ block }: { block: RenderBlockT }) {
  if (block.type === 'table') {
    return (
      <div className="my-2 overflow-x-auto rounded-lg border border-white/10">
        {block.title && <div className="px-3 py-2 text-sm font-medium text-white/80">{block.title}</div>}
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-white/60">
              {block.columns.map((c, i) => <th key={i} className="px-3 py-2 font-medium">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, ri) => (
              <tr key={ri} className="border-b border-white/5 last:border-0">
                {row.map((cell, ci) => <td key={ci} className="px-3 py-2 text-white/85">{String(cell)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  if (block.type === 'stat_cards') {
    return (
      <div className="my-2">
        {block.title && <div className="mb-2 text-sm font-medium text-white/80">{block.title}</div>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {block.cards.map((c, i) => (
            <div key={i} className="rounded-lg border border-white/10 bg-white/[0.03] p-3">
              <div className="text-xs text-white/55">{c.label}</div>
              <div className="mt-1 text-lg font-semibold text-white/90">{String(c.value)}</div>
              {c.delta && <div className="mt-0.5 text-xs text-emerald-400/80">{c.delta}</div>}
            </div>
          ))}
        </div>
      </div>
    )
  }

  // draft
  return (
    <div className="my-2 rounded-lg border border-white/10 bg-white/[0.03] p-3">
      {block.title && <div className="mb-1 text-sm font-medium text-white/80">{block.title}</div>}
      <textarea
        defaultValue={block.body}
        rows={Math.min(12, Math.max(4, block.body.split('\n').length + 1))}
        className="w-full resize-y rounded-md border border-white/10 bg-transparent p-2 text-sm text-white/85 outline-none focus:border-white/25"
      />
    </div>
  )
}
