'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, BookOpen } from 'lucide-react'
import { SETTINGS_HELP_SECTIONS, type HelpSection } from '@/lib/data/settings-help'

type UserConfig = {
  aiName: string
  role: string
}

function useUserData() {
  const [moduleKeys, setModuleKeys] = useState<string[] | null>(null)
  const [config, setConfig] = useState<UserConfig | null>(null)

  useEffect(() => {
    let cancelled = false

    Promise.all([
      fetch('/api/user/modules').then(r => r.ok ? r.json() : { modules: [] }),
      fetch('/api/user/config').then(r => r.ok ? r.json() : { aiName: 'Anima', role: 'client' }),
    ]).then(([modsData, cfgData]) => {
      if (cancelled) return
      const mods = (modsData.modules ?? []) as Array<{ moduleKey: string }>
      setModuleKeys(mods.map(m => m.moduleKey))
      setConfig({
        aiName: cfgData.aiName ?? 'Anima',
        role: cfgData.role ?? 'client',
      })
    }).catch(() => {
      if (cancelled) return
      setModuleKeys([])
      setConfig({ aiName: 'Anima', role: 'client' })
    })

    return () => { cancelled = true }
  }, [])

  return { moduleKeys, config }
}

function sectionVisible(section: HelpSection, moduleKeys: string[], role: string): boolean {
  if (section.ownerOnly && role !== 'owner') return false
  if (section.modules && section.modules.length > 0) {
    if (!section.modules.some(m => moduleKeys.includes(m))) return false
  }
  return true
}

function visibleItems(section: HelpSection, moduleKeys: string[], role: string) {
  return section.items.filter(item => {
    if (item.ownerOnly && role !== 'owner') return false
    if (item.modules && item.modules.length > 0) {
      if (!item.modules.some(m => moduleKeys.includes(m))) return false
    }
    return true
  })
}

/** Replace /\bAnima\b/g with the user's aiName (only when it differs). */
function substituteAiName(text: string, aiName: string): string {
  if (!aiName || aiName === 'Anima') return text
  return text.replace(/\bAnima\b/g, aiName)
}

function buildIntroCopy(visibleSections: HelpSection[]): string {
  const titles = visibleSections.map(s => s.title.replace(/^Founder — /, ''))
  if (titles.length === 0) return 'Expand a section below to learn about your features.'
  if (titles.length <= 3) return `Covers: ${titles.join(', ')}. Expand a section below.`
  return `${titles.slice(0, 3).join(', ')}, and more. Expand a section below.`
}

export default function SettingsHelp() {
  const { moduleKeys, config } = useUserData()
  const [openId, setOpenId] = useState<string>('')

  const aiName = config?.aiName ?? 'Anima'
  const role = config?.role ?? 'client'
  const isLoading = moduleKeys === null || config === null

  const visibleSections = useMemo(() => {
    if (isLoading) return []
    return SETTINGS_HELP_SECTIONS
      .map(section => ({
        section,
        items: visibleItems(section, moduleKeys, role),
      }))
      .filter(({ section, items }) =>
        sectionVisible(section, moduleKeys, role) && items.length > 0
      )
  }, [isLoading, moduleKeys, role])

  // Set first visible section open whenever visible list resolves
  useEffect(() => {
    if (visibleSections.length > 0 && openId === '') {
      setOpenId(visibleSections[0].section.id)
    }
  }, [visibleSections, openId])

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="card-warm p-4 animate-pulse" style={{ borderColor: 'rgba(200,160,72,0.18)', minHeight: 60 }} />
        <div className="flex flex-wrap gap-1.5">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="h-7 w-20 rounded-lg animate-pulse" style={{ background: 'rgba(255,255,255,0.04)' }} />
          ))}
        </div>
      </div>
    )
  }

  const introCopy = buildIntroCopy(visibleSections.map(v => v.section))

  return (
    <div className="space-y-4">
      <div className="card-warm p-4" style={{ borderColor: 'rgba(200,160,72,0.18)' }}>
        <div className="flex items-start gap-3">
          <BookOpen size={18} style={{ color: 'rgba(200,160,72,0.7)', marginTop: 2 }} />
          <div>
            <p className="text-sm font-semibold" style={{ color: 'var(--color-espresso-light)' }}>
              Features that aren&apos;t obvious from the UI alone
            </p>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--color-espresso-muted)' }}>
              {introCopy}
            </p>
          </div>
        </div>
      </div>

      <nav className="flex flex-wrap gap-1.5">
        {visibleSections.map(({ section: s }) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setOpenId(s.id)}
            className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold tracking-wider uppercase transition-opacity"
            style={
              openId === s.id
                ? { background: 'rgba(200,160,72,0.14)', border: '1px solid rgba(200,160,72,0.32)', color: '#C8A048' }
                : { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', color: 'rgba(130,160,200,0.5)' }
            }
          >
            {s.title.replace(/^Founder — /, '')}
          </button>
        ))}
      </nav>

      <div className="space-y-3">
        {visibleSections.map(({ section, items }) => {
          const isOpen = openId === section.id
          return (
            <div
              key={section.id}
              className="card-warm overflow-hidden"
              style={{ borderColor: isOpen ? 'rgba(200,160,72,0.22)' : 'rgba(80,120,200,0.12)' }}
            >
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? '' : section.id)}
                className="w-full flex items-center gap-2 px-4 py-3 text-left transition-opacity hover:opacity-90"
              >
                {isOpen ? (
                  <ChevronDown size={14} style={{ color: 'rgba(200,160,72,0.7)' }} />
                ) : (
                  <ChevronRight size={14} style={{ color: 'rgba(130,160,200,0.5)' }} />
                )}
                <span className="font-display text-sm font-semibold tracking-wide" style={{ color: isOpen ? '#C8A048' : 'var(--color-espresso-light)' }}>
                  {substituteAiName(section.title, aiName)}
                </span>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 space-y-3 border-t" style={{ borderColor: 'rgba(200,160,72,0.1)' }}>
                  {section.intro && (
                    <p className="text-xs leading-relaxed pt-3" style={{ color: 'var(--color-espresso-muted)' }}>
                      {substituteAiName(section.intro, aiName)}
                    </p>
                  )}
                  {items.map((item, i) => (
                    <div key={i} className="pl-3 border-l-2" style={{ borderColor: 'rgba(200,160,72,0.2)' }}>
                      <p className="text-xs font-semibold mb-0.5" style={{ color: 'rgba(200,160,72,0.85)' }}>
                        {substituteAiName(item.title, aiName)}
                      </p>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--color-espresso-light)' }}>
                        {substituteAiName(item.body, aiName)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
