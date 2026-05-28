'use client'

import { format } from 'date-fns'
import { Mic, CheckSquare } from 'lucide-react'
import CanvasMiniPreview from '@/components/founder/CanvasMiniPreview'
import { followVentureRef, resolveVentureRef, type VentureRefContext } from '@/lib/venture-note-refs'
import type { BmcData } from '@/lib/founder/canvas-structure'
import { useRouter } from 'next/navigation'

type Props = {
  ctx: VentureRefContext
  bmc: BmcData
  onInsertRef?: (insert: string) => void
}

export default function VentureQuickLinks({ ctx, bmc, onInsertRef }: Props) {
  const router = useRouter()
  const latestPitch = ctx.pitches[0]
  const pitchRef = resolveVentureRef('@pitch:latest', ctx)
  const canvasRef = resolveVentureRef('@canvas', ctx)
  const tasksRef = resolveVentureRef('@tasks', ctx)

  const go = (href: string) => followVentureRef(href, router)

  return (
    <div
      className="px-3 py-3 border-b space-y-2"
      style={{ borderColor: 'rgba(200,160,72,0.1)', background: 'rgba(4,8,20,0.35)' }}
    >
      <p className="text-[9px] font-bold tracking-widest uppercase" style={{ color: 'rgba(200,160,72,0.5)' }}>
        Quick links — click to jump, or type @ in the note
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          className="venture-quick-card text-left"
          disabled={!pitchRef}
          onClick={() => pitchRef && go(pitchRef.href)}
        >
          <div className="flex items-center gap-2 mb-1">
            <Mic size={12} style={{ color: '#C8A048' }} />
            <span className="text-[9px] font-bold uppercase tracking-wide" style={{ color: 'rgba(200,160,72,0.6)' }}>Latest pitch</span>
          </div>
          {latestPitch ? (
            <>
              <p className="text-lg font-brand leading-none" style={{ color: '#C8A048' }}>{latestPitch.score}/10</p>
              <p className="text-[10px] mt-0.5" style={{ color: 'rgba(130,160,200,0.55)' }}>
                {format(new Date(latestPitch.createdAt), 'MMM d, yyyy')}
              </p>
            </>
          ) : (
            <p className="text-[10px]" style={{ color: 'rgba(130,160,200,0.4)' }}>No pitch yet — open Pitch tab to record</p>
          )}
        </button>

        <div className="venture-quick-card p-2">
          <CanvasMiniPreview
            bmc={bmc}
            onOpen={() => canvasRef && go(canvasRef.href)}
          />
        </div>

        <button
          type="button"
          className="venture-quick-card text-left"
          onClick={() => tasksRef && go(tasksRef.href)}
        >
          <div className="flex items-center gap-2 mb-1">
            <CheckSquare size={12} style={{ color: '#C8A048' }} />
            <span className="text-[9px] font-bold uppercase tracking-wide" style={{ color: 'rgba(200,160,72,0.6)' }}>Venture tasks</span>
          </div>
          <p className="text-lg font-brand leading-none" style={{ color: '#C8A048' }}>{ctx.tasks.length}</p>
          <ul className="mt-1 space-y-0.5">
            {ctx.tasks.slice(0, 3).map(t => (
              <li key={t.id} className="text-[9px] truncate" style={{ color: 'rgba(180,200,220,0.75)' }}>{t.title}</li>
            ))}
            {ctx.tasks.length === 0 && (
              <li className="text-[9px]" style={{ color: 'rgba(130,160,200,0.4)' }}>No tasks linked yet</li>
            )}
          </ul>
        </button>
      </div>
      {onInsertRef && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {['@pitch:latest', '@canvas', '@tasks', '@plan', '@crm'].map(token => {
            const r = resolveVentureRef(token, ctx)
            if (!r) return null
            return (
              <button
                key={token}
                type="button"
                className="venture-ref text-[10px]"
                onClick={() => onInsertRef(token)}
              >
                + {r.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
