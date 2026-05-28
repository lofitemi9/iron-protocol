'use client'

import { BMC_BLOCKS, type BmcData } from '@/lib/founder/canvas-structure'
import { canvasValueToPlain } from '@/components/founder/CanvasRichBlock'

type Props = {
  bmc: BmcData
  onOpen: () => void
}

export default function CanvasMiniPreview({ bmc, onOpen }: Props) {
  const filled = BMC_BLOCKS.filter(b => (bmc[b.key] ?? '').trim().length > 0).length

  return (
    <button
      type="button"
      onClick={onOpen}
      className="text-left w-full transition-opacity hover:opacity-95"
      title="Open Business Model Canvas"
    >
      <p className="text-[9px] font-bold tracking-widest uppercase mb-2" style={{ color: 'rgba(200,160,72,0.55)' }}>
        Canvas · {filled}/{BMC_BLOCKS.length} blocks
      </p>
      <div className="grid grid-cols-3 gap-0.5 rounded-lg overflow-hidden">
        {BMC_BLOCKS.map(block => {
          const text = canvasValueToPlain(bmc[block.key] ?? '')
          const has = text.length > 0
          return (
            <div
              key={block.key}
              className="px-1 py-1 min-h-[2rem]"
              style={{
                background: has ? 'rgba(200,160,72,0.14)' : 'rgba(80,120,200,0.06)',
                border: `1px solid ${has ? 'rgba(200,160,72,0.22)' : 'rgba(80,120,200,0.12)'}`,
              }}
            >
              <p className="text-[6px] font-bold uppercase truncate" style={{ color: 'rgba(200,160,72,0.5)' }}>{block.label}</p>
              <p className="text-[7px] leading-tight line-clamp-2" style={{ color: has ? 'rgba(180,200,220,0.85)' : 'rgba(130,160,200,0.2)' }}>
                {has ? text.slice(0, 40) : '—'}
              </p>
            </div>
          )
        })}
      </div>
      <p className="text-[8px] mt-1.5 flex items-center gap-1" style={{ color: 'rgba(130,160,200,0.45)' }}>
        <span>Open full BMC</span>
        <span>→</span>
      </p>
    </button>
  )
}
