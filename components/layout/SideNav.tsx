'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext, useSortable, verticalListSortingStrategy, arrayMove,
} from '@dnd-kit/sortable'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { CSS } from '@dnd-kit/utilities'
import * as LucideIcons from 'lucide-react'
import { Settings, GripVertical, Eye, EyeOff, SlidersHorizontal, Sparkles } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

type ModuleEntry = {
  moduleKey: string
  label: string
  href: string
  icon: string
  sortOrder: number
}

const STORAGE_KEY = 'sidenav-hidden-v2'

function loadHidden(): string[] {
  try {
    const s = localStorage.getItem(STORAGE_KEY)
    return s ? (JSON.parse(s) as string[]) : []
  } catch { return [] }
}

function saveHidden(hidden: string[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(hidden)) } catch {}
}

function resolveIcon(name: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Icon = (LucideIcons as any)[name] as React.ComponentType<{ size?: number; strokeWidth?: number; style?: React.CSSProperties }> | undefined
  return Icon ?? LucideIcons.Circle
}

function NavItem({ mod, isActive, onNavStart }: { mod: ModuleEntry; isActive: boolean; onNavStart: () => void }) {
  const Icon = resolveIcon(mod.icon)
  return (
    <Link
      href={mod.href}
      onClick={onNavStart}
      data-tour={`nav-${mod.moduleKey}`}
      className="group relative flex items-center justify-center w-10 h-10 rounded-xl transition-all duration-150 active:scale-90"
      style={isActive ? {
        background: 'rgba(200,160,72,0.12)',
        border: '1px solid rgba(200,160,72,0.24)',
      } : { border: '1px solid transparent' }}
    >
      <Icon
        size={18}
        strokeWidth={isActive ? 2.5 : 1.7}
        style={isActive
          ? { color: 'var(--nav-active)', filter: 'drop-shadow(0 0 5px rgba(200,160,72,0.65))' }
          : { color: 'rgba(130,160,200,0.36)' }}
      />
      <span
        className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 px-2.5 py-1.5 rounded-lg whitespace-nowrap opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150"
        style={{
          background: 'rgba(4,7,18,0.97)',
          border: '1px solid rgba(200,160,72,0.13)',
          boxShadow: '0 4px 20px rgba(0,0,0,0.75)',
          zIndex: 60,
        }}
      >
        <span className="text-[11px] font-semibold tracking-wide" style={{ color: isActive ? 'var(--nav-active)' : 'rgba(200,220,240,0.78)' }}>
          {mod.label}
        </span>
      </span>
    </Link>
  )
}

function SortableRow({ mod, isHidden, onToggle }: { mod: ModuleEntry; isHidden: boolean; onToggle: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: mod.moduleKey })
  const Icon = resolveIcon(mod.icon)

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.3 : 1 }}
      className="flex items-center gap-2 px-1 py-1.5 rounded-lg group/row hover:bg-white/[0.03] transition-colors"
    >
      <button
        {...attributes}
        {...listeners}
        className="flex-shrink-0 p-1 cursor-grab active:cursor-grabbing touch-none opacity-20 hover:opacity-50 transition-opacity"
      >
        <GripVertical size={11} style={{ color: 'var(--nav-active)' }} />
      </button>
      <Icon size={13} strokeWidth={1.7} className="flex-shrink-0"
        style={{ color: isHidden ? 'rgba(130,160,200,0.18)' : 'rgba(130,160,200,0.55)' }} />
      <span className="flex-1 text-[11px] font-semibold truncate"
        style={{ color: isHidden ? 'rgba(200,220,240,0.18)' : 'rgba(200,220,240,0.65)' }}>
        {mod.label}
      </span>
      <button
        onClick={onToggle}
        className="flex-shrink-0 p-1 rounded opacity-0 group-hover/row:opacity-100 transition-opacity"
        title={isHidden ? 'Show' : 'Hide'}
      >
        {isHidden
          ? <EyeOff size={10} style={{ color: 'rgba(130,160,200,0.4)' }} />
          : <Eye size={10} style={{ color: 'rgba(130,160,200,0.6)' }} />}
      </button>
    </div>
  )
}

export default function SideNav() {
  const pathname = usePathname()
  const [modules, setModules] = useState<ModuleEntry[]>([])
  const [order, setOrder] = useState<string[]>([])
  const [hidden, setHidden] = useState<string[]>([])
  const [mounted, setMounted] = useState(false)
  const [customizing, setCustomizing] = useState(false)
  const [pendingHref, setPendingHref] = useState<string | null>(null)

  useEffect(() => { setPendingHref(null) }, [pathname])

  const fetchModules = useCallback(async () => {
    try {
      const res = await fetch('/api/user/modules')
      if (!res.ok) return
      const { modules: mods } = await res.json() as { modules: ModuleEntry[] }
      setModules(mods)
      setOrder(prev => {
        const keys = mods.map(m => m.moduleKey)
        // Preserve any saved local order, append new keys at the end
        const existing = prev.filter(k => keys.includes(k))
        const newKeys = keys.filter(k => !prev.includes(k))
        return [...existing, ...newKeys]
      })
    } catch {}
  }, [])

  useEffect(() => {
    const h = loadHidden()
    setHidden(h)
    fetchModules().then(() => setMounted(true))
  }, [fetchModules])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      setOrder(prev => arrayMove(prev, prev.indexOf(active.id as string), prev.indexOf(over.id as string)))
    }
  }

  const toggleHidden = (key: string) => {
    setHidden(prev => {
      const next = prev.includes(key) ? prev.filter(h => h !== key) : [...prev, key]
      saveHidden(next)
      return next
    })
  }

  const modByKey = Object.fromEntries(modules.map(m => [m.moduleKey, m]))
  const visibleMods = mounted
    ? order.filter(k => !hidden.includes(k)).map(k => modByKey[k]).filter(Boolean) as ModuleEntry[]
    : modules.slice(0, 8)

  const settingsActive = pendingHref ? pendingHref === '/settings' : pathname === '/settings'

  return (
    <>
      <aside
        data-tour="side-nav"
        className="sidenav-rail hidden md:flex fixed top-12 bottom-0 left-0 z-40 w-14 flex-col items-center pt-4 pb-4 gap-1"
        style={{
          background: 'rgba(3,5,14,0.82)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRight: '1px solid rgba(200,160,72,0.06)',
        }}
      >
        {/* Home lives in the TopNav brand ("manifest." → /); no duplicate here. */}
        {(() => {
          const askActive = pendingHref ? pendingHref === '/assistant' : pathname.startsWith('/assistant')
          return (
            <Link
              href="/assistant"
              onClick={() => setPendingHref('/assistant')}
              className="group relative flex items-center justify-center w-10 h-10 rounded-xl transition-all duration-150 active:scale-90"
              style={askActive ? { background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.24)' } : { border: '1px solid transparent' }}
            >
              <Sparkles size={18} strokeWidth={askActive ? 2.5 : 1.7}
                style={askActive ? { color: 'var(--nav-active)', filter: 'drop-shadow(0 0 5px rgba(200,160,72,0.65))' } : { color: 'rgba(130,160,200,0.36)' }} />
              <span className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 px-2.5 py-1.5 rounded-lg whitespace-nowrap opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150"
                style={{ background: 'rgba(4,7,18,0.97)', border: '1px solid rgba(200,160,72,0.13)', boxShadow: '0 4px 20px rgba(0,0,0,0.75)', zIndex: 60 }}>
                <span className="text-[11px] font-semibold tracking-wide" style={{ color: askActive ? 'var(--nav-active)' : 'rgba(200,220,240,0.78)' }}>Ask</span>
              </span>
            </Link>
          )
        })()}
        {visibleMods.map(mod => {
          const isActive = pendingHref
            ? pendingHref === mod.href
            : (pathname === mod.href || pathname.startsWith(mod.href + '/'))
          return (
            <NavItem
              key={mod.moduleKey}
              mod={mod}
              isActive={isActive}
              onNavStart={() => setPendingHref(mod.href)}
            />
          )
        })}

        <div className="flex-1" />
        <div className="w-6 h-px my-2 flex-shrink-0" style={{ background: 'rgba(200,160,72,0.14)' }} />

        <button
          onClick={() => setCustomizing(v => !v)}
          className="group relative flex items-center justify-center w-10 h-10 rounded-xl transition-all duration-150"
          style={customizing ? { background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.22)' } : { border: '1px solid transparent' }}
        >
          <SlidersHorizontal size={15} strokeWidth={1.7}
            style={{ color: customizing ? 'var(--nav-active)' : 'rgba(130,160,200,0.32)' }} />
          {!customizing && (
            <span
              className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 px-2.5 py-1.5 rounded-lg whitespace-nowrap opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150"
              style={{ background: 'rgba(4,7,18,0.97)', border: '1px solid rgba(200,160,72,0.13)', boxShadow: '0 4px 20px rgba(0,0,0,0.75)', zIndex: 60 }}
            >
              <span className="text-[11px] font-semibold tracking-wide" style={{ color: 'rgba(200,220,240,0.78)' }}>Customise</span>
            </span>
          )}
        </button>

        <Link
          href="/settings"
          onClick={() => setPendingHref('/settings')}
          className="group relative flex items-center justify-center w-10 h-10 rounded-xl transition-all duration-150 active:scale-90"
          style={settingsActive ? { background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.24)' } : { border: '1px solid transparent' }}
        >
          <Settings size={18} strokeWidth={settingsActive ? 2.5 : 1.7}
            style={settingsActive ? { color: 'var(--nav-active)', filter: 'drop-shadow(0 0 5px rgba(200,160,72,0.65))' } : { color: 'rgba(130,160,200,0.36)' }} />
          <span
            className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3 px-2.5 py-1.5 rounded-lg whitespace-nowrap opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150"
            style={{ background: 'rgba(4,7,18,0.97)', border: '1px solid rgba(200,160,72,0.13)', boxShadow: '0 4px 20px rgba(0,0,0,0.75)', zIndex: 60 }}
          >
            <span className="text-[11px] font-semibold tracking-wide" style={{ color: settingsActive ? 'var(--nav-active)' : 'rgba(200,220,240,0.78)' }}>Settings</span>
          </span>
        </Link>
      </aside>

      <AnimatePresence>
        {customizing && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="sidenav-backdrop hidden md:block fixed inset-0 z-[45]"
              style={{ background: 'rgba(2,4,12,0.45)', backdropFilter: 'blur(2px)' }}
              onClick={() => setCustomizing(false)}
            />
            <motion.div
              initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="sidenav-panel hidden md:flex fixed top-12 bottom-0 left-14 z-[46] w-52 flex-col"
              style={{
                background: 'rgba(4,7,18,0.97)',
                backdropFilter: 'blur(32px)',
                WebkitBackdropFilter: 'blur(32px)',
                borderRight: '1px solid rgba(200,160,72,0.10)',
                boxShadow: '4px 0 32px rgba(0,0,0,0.7)',
              }}
            >
              <div className="px-4 pt-4 pb-3" style={{ borderBottom: '1px solid rgba(200,160,72,0.08)' }}>
                <p className="text-[10px] font-bold tracking-[0.2em] uppercase" style={{ color: 'rgba(200,160,72,0.55)' }}>
                  Customise nav
                </p>
                <p className="text-[9px] mt-0.5" style={{ color: 'rgba(130,160,200,0.35)' }}>
                  Drag to reorder · click eye to hide
                </p>
              </div>

              <div className="flex-1 overflow-y-auto px-2 py-2">
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  modifiers={[restrictToVerticalAxis]}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext items={order} strategy={verticalListSortingStrategy}>
                    {order.map(key => {
                      const mod = modByKey[key]
                      if (!mod) return null
                      return (
                        <SortableRow
                          key={key}
                          mod={mod}
                          isHidden={hidden.includes(key)}
                          onToggle={() => toggleHidden(key)}
                        />
                      )
                    })}
                  </SortableContext>
                </DndContext>
              </div>

              <div className="px-3 py-3" style={{ borderTop: '1px solid rgba(200,160,72,0.08)' }}>
                <button
                  onClick={() => setCustomizing(false)}
                  className="w-full py-2 rounded-xl text-[11px] font-bold tracking-wide transition-all"
                  style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.22)', color: 'var(--nav-active)' }}
                >
                  Done
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
