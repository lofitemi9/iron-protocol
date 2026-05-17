'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search, LayoutDashboard, CheckSquare, Briefcase, TrendingUp, Dumbbell,
  ShoppingBasket, Brain, Shield, Heart, Clock, BookOpen, GraduationCap,
  Database, Bot, MessageCircle, Settings, Mic, Plus, FileUp, StickyNote, CircleHelp,
  Users, Bell, Radio, Video, ClipboardList, BarChart2, PieChart, Calculator,
} from 'lucide-react'

type CmdItem = {
  id: string
  label: string
  hint?: string
  icon: typeof Search
  action: () => void
  group: 'Navigate' | 'Anima' | 'Actions'
  /** Filter: show only if user has ANY of these module keys enabled. Omit = always shown. */
  moduleKey?: string
  /** Array form for items that match multiple modules (e.g. a shortcut to a sub-tab). */
  moduleKeys?: string[]
  /** Show only to users whose role === 'owner'. */
  ownerOnly?: boolean
}

type ModuleEntry = { moduleKey: string }

function useModuleAccess() {
  const [moduleKeys, setModuleKeys] = useState<string[] | null>(null)
  const [role, setRole] = useState<string>('client')

  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetch('/api/user/modules').then(r => r.ok ? r.json() : { modules: [] }),
      fetch('/api/user/config').then(r => r.ok ? r.json() : { role: 'client' }),
    ]).then(([modsData, cfgData]) => {
      if (cancelled) return
      const mods = (modsData.modules ?? []) as ModuleEntry[]
      setModuleKeys(mods.map(m => m.moduleKey))
      setRole(cfgData.role ?? 'client')
    }).catch(() => {
      if (cancelled) return
      setModuleKeys([])
    })
    return () => { cancelled = true }
  }, [])

  return { moduleKeys, role }
}

export default function CommandPalette() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([])
  const { moduleKeys, role } = useModuleAccess()

  const go = useCallback((path: string) => {
    setOpen(false)
    setQuery('')
    router.push(path)
  }, [router])

  const wakeAnima = useCallback(() => {
    setOpen(false)
    setQuery('')
    window.dispatchEvent(new CustomEvent('alfred:wake'))
  }, [])

  const openFounderNotepad = useCallback(() => {
    setOpen(false)
    setQuery('')
    try { sessionStorage.setItem('anima-founder-tab', 'notepad') } catch { /* ignore */ }
    router.push('/founder')
  }, [router])

  const openSettingsHelp = useCallback(() => {
    setOpen(false)
    setQuery('')
    try { sessionStorage.setItem('manifest-settings-tab', 'help') } catch { /* ignore */ }
    router.push('/settings')
  }, [router])

  const allItems: CmdItem[] = useMemo(() => [
    // ── Navigate: personal modules ────────────────────────────────────────────
    { id: 'home',      label: 'Dashboard',          icon: LayoutDashboard, group: 'Navigate', action: () => go('/') },
    { id: 'tasks',     label: 'Tasks',               icon: CheckSquare,    group: 'Navigate', action: () => go('/tasks'),      moduleKey: 'tasks' },
    { id: 'founder',   label: 'Founder OS',          icon: Briefcase,      group: 'Navigate', action: () => go('/founder'),    moduleKey: 'founder' },
    { id: 'finance',   label: 'Finance',             icon: TrendingUp,     group: 'Navigate', action: () => go('/finance'),    moduleKey: 'finance' },
    { id: 'fitness',   label: 'Gym',                 icon: Dumbbell,       group: 'Navigate', action: () => go('/fitness'),    moduleKey: 'fitness' },
    { id: 'nutrition', label: 'Nutrition',           icon: ShoppingBasket, group: 'Navigate', action: () => go('/nutrition'),  moduleKey: 'nutrition' },
    { id: 'braindump', label: 'Brain Dump',          icon: Brain,          group: 'Navigate', action: () => go('/braindump'), moduleKey: 'braindump' },
    { id: 'dopamine',  label: 'Detox',               icon: Shield,         group: 'Navigate', action: () => go('/dopamine'),  moduleKey: 'dopamine' },
    { id: 'wellness',  label: 'Wellness',            icon: Heart,          group: 'Navigate', action: () => go('/wellness'),  moduleKey: 'wellness' },
    { id: 'journal',   label: 'Journal',             icon: BookOpen,       group: 'Navigate', action: () => go('/journal'),   moduleKey: 'journal' },
    { id: 'classes',   label: 'Class Notes',         icon: GraduationCap,  group: 'Navigate', action: () => go('/class-notes'), moduleKey: 'class-notes' },
    { id: 'history',   label: 'History',             icon: Clock,          group: 'Navigate', action: () => go('/history'),   moduleKey: 'history' },
    { id: 'coach',     label: 'Chat (advice only)',  hint: '/coach — no voice tools', icon: MessageCircle, group: 'Navigate', action: () => go('/coach'), moduleKey: 'coach' },
    { id: 'memory',    label: 'Anima Memory',        icon: Database,       group: 'Navigate', action: () => go('/anima/memory'), moduleKey: 'anima-memory' },
    { id: 'agent',     label: 'Agent Tasks',         icon: Bot,            group: 'Navigate', action: () => go('/anima/tasks'),  moduleKey: 'anima-tasks' },

    // ── Navigate: SC modules ──────────────────────────────────────────────────
    { id: 'sc-today',     label: 'SC Today',         hint: 'Daily ops snapshot',        icon: LayoutDashboard, group: 'Navigate', action: () => go('/sc/today'),     moduleKey: 'sc-today' },
    { id: 'sc-clients',   label: 'Clients',          hint: 'Client CRM',                icon: Users,           group: 'Navigate', action: () => go('/sc/clients'),   moduleKey: 'sc-clients' },
    { id: 'sc-followups', label: 'Follow-ups',       hint: 'Follow-up queue',           icon: Bell,            group: 'Navigate', action: () => go('/sc/followups'), moduleKey: 'sc-followups' },
    { id: 'sc-broadcast', label: 'Broadcast',        hint: 'Mon/Fri broadcasts',        icon: Radio,           group: 'Navigate', action: () => go('/sc/broadcast'), moduleKey: 'sc-broadcast' },
    { id: 'sc-content',   label: 'Content',          hint: 'Content dashboard',         icon: Video,           group: 'Navigate', action: () => go('/sc/content'),   moduleKey: 'sc-content' },
    { id: 'sc-intake',    label: 'Client Intake',    hint: '16-slide intake form',      icon: ClipboardList,   group: 'Navigate', action: () => go('/sc/intake'),    moduleKey: 'sc-intake' },
    { id: 'sc-market',    label: 'Market',           hint: 'Market news & learning',    icon: BarChart2,       group: 'Navigate', action: () => go('/sc/market'),    moduleKey: 'sc-market' },
    { id: 'sc-analytics', label: 'Analytics',        hint: 'Business health metrics',   icon: PieChart,        group: 'Navigate', action: () => go('/sc/analytics'), moduleKey: 'sc-analytics' },
    { id: 'sc-advisor',   label: 'Advisor Chat',     hint: 'AI business advisor',       icon: MessageCircle,   group: 'Navigate', action: () => go('/sc/advisor'),   moduleKey: 'sc-advisor' },
    { id: 'sc-finance',   label: 'SC Finance',       hint: 'P&L, ledger, trends',       icon: TrendingUp,      group: 'Navigate', action: () => go('/sc/finance'),   moduleKey: 'sc-finance' },
    { id: 'sc-tools',     label: 'Financial Tools',  hint: 'Calculators — tax, FX…',   icon: Calculator,      group: 'Navigate', action: () => go('/sc/tools'),     moduleKey: 'sc-tools' },

    // ── Always-visible ────────────────────────────────────────────────────────
    { id: 'settings',     label: 'Settings',          icon: Settings,    group: 'Navigate', action: () => go('/settings') },

    // ── Anima group ───────────────────────────────────────────────────────────
    { id: 'wake',         label: 'Open AI voice',     hint: 'Wake word listener', icon: Mic, group: 'Anima', action: wakeAnima },

    // ── Actions ───────────────────────────────────────────────────────────────
    { id: 'import-bank',       label: 'Import bank statement',  hint: 'CSV or PDF on Finance', icon: FileUp,     group: 'Actions', action: () => go('/finance'),  moduleKey: 'finance', ownerOnly: true },
    { id: 'founder-notepad',   label: 'Founder Notepad',        hint: 'Venture notes tab',     icon: StickyNote, group: 'Actions', action: openFounderNotepad,    moduleKey: 'founder' },
    { id: 'settings-help',     label: 'Settings Help',          hint: 'How features connect',  icon: CircleHelp, group: 'Actions', action: openSettingsHelp },
    { id: 'new-idea',          label: 'New venture',            hint: 'Founder OS',            icon: Plus,       group: 'Actions', action: () => go('/founder'),  moduleKey: 'founder' },
  ], [go, wakeAnima, openFounderNotepad, openSettingsHelp])

  /** Items filtered to the current user's module access. Null moduleKeys = still loading = show all. */
  const items = useMemo(() => {
    if (moduleKeys === null) return allItems
    return allItems.filter(item => {
      if (item.ownerOnly && role !== 'owner') return false
      // Check single moduleKey
      if (item.moduleKey && !moduleKeys.includes(item.moduleKey)) return false
      // Check moduleKeys array (item must match at least one)
      if (item.moduleKeys && item.moduleKeys.length > 0) {
        if (!item.moduleKeys.some(k => moduleKeys.includes(k))) return false
      }
      return true
    })
  }, [allItems, moduleKeys, role])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(i =>
      i.label.toLowerCase().includes(q) ||
      i.hint?.toLowerCase().includes(q) ||
      i.group.toLowerCase().includes(q)
    )
  }, [items, query])

  useEffect(() => { setActiveIdx(0) }, [query])

  useEffect(() => {
    rowRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeIdx, filtered])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setOpen(v => !v)
        return
      }
      if (!open) return
      if (e.key === 'Escape') { setOpen(false); setQuery(''); return }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (activeIdx === filtered.length - 1) {
          if (listRef.current) listRef.current.scrollTop += 40
        } else {
          setActiveIdx(i => Math.min(i + 1, filtered.length - 1))
        }
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (activeIdx === 0) {
          if (listRef.current) listRef.current.scrollTop -= 40
        } else {
          setActiveIdx(i => Math.max(i - 1, 0))
        }
        return
      }
      if (e.key === 'Enter' && filtered[activeIdx]) { e.preventDefault(); filtered[activeIdx].action() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, filtered, activeIdx])

  const groups = ['Navigate', 'Anima', 'Actions'] as const

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200]"
            style={{ background: 'rgba(4,7,18,0.72)', backdropFilter: 'blur(6px)' }}
            onClick={() => { setOpen(false); setQuery('') }}
          />
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="fixed left-1/2 top-[12vh] z-[201] w-[min(520px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl overflow-hidden"
            style={{
              background: 'rgba(8,12,28,0.92)',
              backdropFilter: 'blur(18px)',
              border: '1px solid rgba(200,160,72,0.22)',
              boxShadow: '0 24px 64px rgba(0,0,0,0.65), 0 0 40px rgba(200,160,72,0.06)',
            }}
          >
            <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid rgba(80,120,200,0.15)' }}>
              <Search size={16} style={{ color: 'rgba(200,160,72,0.6)' }} />
              <input
                autoFocus
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Jump to a page or run an action…"
                className="flex-1 bg-transparent text-sm outline-none"
                style={{ color: 'var(--color-espresso-light)' }}
              />
              <kbd className="text-[10px] px-1.5 py-0.5 rounded font-mono" style={{ color: 'rgba(130,160,200,0.45)', border: '1px solid rgba(80,120,200,0.2)' }}>esc</kbd>
            </div>
            <div ref={listRef} className="max-h-[min(360px,50vh)] overflow-y-auto py-2">
              {filtered.length === 0 ? (
                <p className="text-center text-xs py-8" style={{ color: 'rgba(130,160,200,0.45)' }}>No matches</p>
              ) : (
                (() => {
                  let flatIdx = 0
                  return groups.map(group => {
                    const groupItems = filtered.filter(i => i.group === group)
                    if (!groupItems.length) return null
                    return (
                      <div key={group}>
                        <p className="px-4 py-1.5 text-[9px] font-bold tracking-[0.14em] uppercase" style={{ color: 'rgba(130,160,200,0.35)' }}>{group}</p>
                        {groupItems.map(item => {
                          const idx = flatIdx++
                          const Icon = item.icon
                          const active = idx === activeIdx
                          return (
                            <button
                              key={item.id}
                              ref={el => { rowRefs.current[idx] = el }}
                              onClick={item.action}
                              onMouseEnter={() => setActiveIdx(idx)}
                              className="w-full flex items-center gap-3 px-4 py-2.5 text-left transition-opacity"
                              style={{
                                background: active ? 'rgba(200,160,72,0.08)' : 'transparent',
                                opacity: active ? 1 : 0.85,
                              }}
                            >
                            <Icon size={15} style={{ color: active ? '#C8A048' : 'rgba(130,160,200,0.55)' }} />
                            <span className="flex-1 text-sm" style={{ color: active ? 'var(--color-espresso-light)' : 'rgba(180,200,220,0.85)' }}>{item.label}</span>
                            {item.hint && <span className="text-[10px]" style={{ color: 'rgba(130,160,200,0.4)' }}>{item.hint}</span>}
                          </button>
                          )
                        })}
                      </div>
                    )
                  })
                })()
              )}
            </div>
            <div className="px-4 py-2 flex items-center gap-3 text-[10px]" style={{ borderTop: '1px solid rgba(80,120,200,0.12)', color: 'rgba(130,160,200,0.35)' }}>
              <span>↑↓ navigate</span>
              <span>↵ select</span>
              <span className="ml-auto">Ctrl+K</span>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
