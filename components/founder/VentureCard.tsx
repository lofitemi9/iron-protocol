'use client'

import { motion } from 'framer-motion'
import { Archive, Check, File, Mic, MoreVertical, Settings2, Target, Trash2 } from 'lucide-react'
import { format } from 'date-fns'

export type VenturePriority = 'focus' | 'active' | 'parked' | 'killed'

export interface VentureCardData {
  id: string
  name: string
  description?: string
  stage: string
  emoji: string
  priority?: string
  conviction?: number | null
  fileCount: number
  pitchCount: number
  avgPitchScore: number | null
  createdAt: string
}

const PRIORITY_META: Record<VenturePriority, { label: string; color: string }> = {
  focus:  { label: 'Focus',  color: '#C8A048' },
  active: { label: 'Active', color: 'rgba(130,160,200,0.55)' },
  parked: { label: 'Parked', color: 'rgba(130,150,170,0.7)' },
  killed: { label: 'Killed', color: 'rgba(200,90,90,0.7)' },
}

const STAGE_COLORS: Record<string, string> = {
  idea: 'rgba(130,160,200,0.85)',
  validation: 'rgba(200,160,72,0.85)',
  building: 'rgba(90,160,200,0.85)',
  launched: 'rgba(80,200,120,0.85)',
  paused: 'rgba(130,150,170,0.7)',
}

function StageBadge({ stage }: { stage: string }) {
  const color = STAGE_COLORS[stage] || STAGE_COLORS.idea
  return (
    <span
      className="text-[9px] font-bold tracking-widest uppercase px-2 py-0.5 rounded-full"
      style={{ color, background: `${color.replace('0.85', '0.12')}`, border: `1px solid ${color.replace('0.85', '0.28')}` }}
    >
      {stage}
    </span>
  )
}

interface VentureCardProps {
  biz: VentureCardData
  compareMode?: boolean
  inCompare?: boolean
  menuOpen?: boolean
  onOpen: () => void
  onToggleCompare?: () => void
  onMenuToggle: (e: React.MouseEvent) => void
  onEdit: () => void
  onArchive: () => void
  onDelete: () => void
  index?: number
}

export default function VentureCard({
  biz, compareMode, inCompare, menuOpen, onOpen, onToggleCompare, onMenuToggle,
  onEdit, onArchive, onDelete, index = 0,
}: VentureCardProps) {
  const pr = PRIORITY_META[(biz.priority || 'active') as VenturePriority] || PRIORITY_META.active

  return (
    <motion.div
      onClick={compareMode ? onToggleCompare : onOpen}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04 }}
      whileHover={{ scale: 1.015 }}
      className="card-warm p-5 text-left space-y-3 transition-all relative overflow-hidden"
      style={{ cursor: 'pointer', borderColor: inCompare ? 'rgba(200,160,72,0.45)' : undefined }}
    >
      {/* Ambient glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 right-0 w-24 h-24 rounded-full"
        style={{ background: 'radial-gradient(circle, rgba(200,160,72,0.08) 0%, transparent 70%)', transform: 'translate(30%, -30%)' }}
      />

      <div className="flex items-start justify-between gap-3 relative">
        <div className="flex items-center gap-3 min-w-0">
          {compareMode && (
            <div
              className="flex items-center justify-center w-4 h-4 rounded flex-shrink-0"
              style={{
                border: `1.5px solid ${inCompare ? '#C8A048' : 'rgba(130,160,200,0.4)'}`,
                background: inCompare ? 'rgba(200,160,72,0.25)' : 'transparent',
              }}
            >
              {inCompare && <Check size={10} style={{ color: '#C8A048' }} />}
            </div>
          )}
          <span className="text-2xl leading-none flex-shrink-0">{biz.emoji}</span>
          <div className="min-w-0">
            <p className="text-base font-bold leading-tight truncate" style={{ color: 'var(--color-espresso-light)' }}>{biz.name}</p>
            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
              <StageBadge stage={biz.stage} />
              {biz.priority && biz.priority !== 'active' && (
                <span
                  className="text-[8px] font-bold tracking-widest uppercase px-1.5 py-0.5 rounded-full"
                  style={{ color: pr.color, background: 'rgba(255,255,255,0.04)', border: `1px solid ${pr.color}` }}
                >
                  {pr.label}
                </span>
              )}
            </div>
          </div>
        </div>

        {!compareMode && (
          <div className="relative flex-shrink-0">
            <button
              onClick={onMenuToggle}
              className="p-1.5 rounded-lg transition-opacity hover:opacity-80"
              style={{ color: 'rgba(130,160,200,0.5)' }}
            >
              <MoreVertical size={15} />
            </button>
            {menuOpen && (
              <div
                onClick={e => e.stopPropagation()}
                className="absolute right-0 top-8 z-20 w-44 rounded-xl overflow-hidden py-1"
                style={{ background: 'rgba(16,22,36,0.98)', border: '1px solid rgba(200,160,72,0.18)', boxShadow: '0 12px 32px rgba(0,0,0,0.5)' }}
              >
                <button onClick={onEdit} className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left hover:opacity-90" style={{ color: 'var(--color-espresso-light)' }}>
                  <Settings2 size={12} style={{ color: 'rgba(200,160,72,0.7)' }} />Edit details
                </button>
                <button onClick={onArchive} className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left hover:opacity-90" style={{ color: 'var(--color-espresso-light)' }}>
                  <Archive size={12} style={{ color: 'rgba(130,160,200,0.7)' }} />Archive
                </button>
                <button onClick={onDelete} className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left hover:opacity-90" style={{ color: '#C86070' }}>
                  <Trash2 size={12} />Delete permanently
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {biz.description && (
        <p className="text-xs leading-relaxed line-clamp-2 relative" style={{ color: 'var(--color-espresso-muted)' }}>{biz.description}</p>
      )}

      <div className="flex items-center gap-4 pt-1 relative" style={{ borderTop: '1px solid rgba(200,160,72,0.08)' }}>
        <div className="flex items-center gap-1.5">
          <File size={10} style={{ color: 'rgba(200,160,72,0.5)' }} />
          <span className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>{biz.fileCount} file{biz.fileCount !== 1 ? 's' : ''}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Mic size={10} style={{ color: 'rgba(200,160,72,0.5)' }} />
          <span className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>{biz.pitchCount} pitch{biz.pitchCount !== 1 ? 'es' : ''}</span>
        </div>
        {biz.avgPitchScore !== null && (
          <span className="text-[10px] font-bold" style={{ color: biz.avgPitchScore >= 75 ? '#50B478' : biz.avgPitchScore >= 50 ? '#C8A048' : '#C86070' }}>
            avg {biz.avgPitchScore}
          </span>
        )}
        {typeof biz.conviction === 'number' && biz.conviction > 0 && (
          <div className="flex items-center gap-1">
            <Target size={10} style={{ color: 'rgba(200,160,72,0.5)' }} />
            <span className="text-[10px]" style={{ color: 'var(--color-espresso-muted)' }}>{biz.conviction}/10</span>
          </div>
        )}
        <span className="ml-auto text-[10px]" style={{ color: 'rgba(200,160,72,0.4)' }}>
          {format(new Date(biz.createdAt), 'MMM yyyy')}
        </span>
      </div>
    </motion.div>
  )
}
