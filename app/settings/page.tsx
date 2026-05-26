'use client'

import { useEffect, useState, useRef } from 'react'
import { CheckCircle2, XCircle, ExternalLink, Trash2, Calendar, Mail, RefreshCw, LayoutGrid, Activity, Volume2, Play, Pause, Brain, CircleHelp, Plug, Palette, Check, Plus } from 'lucide-react'
import Card from '@/components/ui/Card'
import dynamic from 'next/dynamic'
const WakeWordTrainer = dynamic(() => import('@/components/anima/WakeWordTrainer'), { ssr: false })
import SettingsHelp from '@/components/settings/SettingsHelp'
import UserUsageCard from '@/components/settings/UserUsageCard'
import Button from '@/components/ui/Button'
import { WALLPAPERS, getWallpaperValue, applyScUiTheme } from '@/components/providers/UserThemeApplicator'
import { SC_THEME_PACKS, DEFAULT_SC_UI_THEME } from '@/lib/sc-theme-packs'
import { subscribeToPush } from '@/lib/push-client'

type SettingsTab = 'integrations' | 'appearance' | 'help'

interface GoogleStatus {
  connected: boolean
  email?: string
  expiresAt?: string
  reason?: string
}

interface MiroStatus {
  connected: boolean
  boardId?: string
  boardName?: string
  miroUserId?: string
  reason?: string
}

interface MiroBoard {
  id: string
  name: string
}

interface UsageData {
  claude: { inputTokens: number; outputTokens: number; requests: number; estimatedCostUSD: number; model: string }
  groq: { requests: number; model: string }
  gemini: { requests: number; model: string; configured: boolean }
  deepgram: { requests: number; configured: boolean }
  elevenLabs: { connected: boolean; reason?: string; characterCount?: number; characterLimit?: number; tier?: string; pct?: number }
}

export default function SettingsPage() {
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('integrations')

  const [google, setGoogle] = useState<GoogleStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [disconnecting, setDisconnecting] = useState(false)

  // PWA install prompt
  const [deferredPrompt, setDeferredPrompt] = useState<{ prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null)
  const [pushStatus, setPushStatus] = useState('')
  const [isIOS, setIsIOS] = useState(false)

  useEffect(() => {
    try {
      const tab = sessionStorage.getItem('manifest-settings-tab') as SettingsTab | null
      if (tab === 'help' || tab === 'integrations') {
        sessionStorage.removeItem('manifest-settings-tab')
        setSettingsTab(tab)
      }
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    setIsIOS(/iPad|iPhone|iPod/.test(navigator.userAgent))
    const handler = (e: Event) => {
      e.preventDefault()
      setDeferredPrompt(e as unknown as { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> })
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const [miro, setMiro] = useState<MiroStatus | null>(null)
  const [miroLoading, setMiroLoading] = useState(true)
  const [miroDisconnecting, setMiroDisconnecting] = useState(false)
  const [miroError, setMiroError] = useState<string | null>(null)
  const [boards, setBoards] = useState<MiroBoard[]>([])
  const [boardsLoading, setBoardsLoading] = useState(false)
  const [savingBoard, setSavingBoard] = useState(false)
  const [usage, setUsage] = useState<UsageData | null>(null)
  const [usageLoading, setUsageLoading] = useState(true)

  interface ProactivitySettings {
    alfred_proactive_enabled: string
    alfred_quiet_start: string
    alfred_quiet_end: string
    alfred_calendar_alerts: string
    alfred_stat_alerts: string
    alfred_briefing_alerts: string
    alfred_streak_alerts: string
  }
  const [proactivity, setProactivity] = useState<ProactivitySettings | null>(null)
  const [savingProactivity, setSavingProactivity] = useState(false)

  interface VoiceSample { id: string; name: string; label: string; file: string }
  const [voiceSamples, setVoiceSamples] = useState<VoiceSample[]>([])
  const [playingVoice, setPlayingVoice] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  // Appearance
  const [userConfig, setUserConfig] = useState<{ aiName: string; accentColor: string; businessName: string; theme: { wallpaper?: string; wallpaperUrl?: string; dashboardLayout?: string }; role?: string; templateId?: string } | null>(null)
  const isOwner = userConfig?.role === 'owner'
  const [selectedUiTheme, setSelectedUiTheme] = useState(DEFAULT_SC_UI_THEME)
  const [selectedWallpaper, setSelectedWallpaper] = useState('theme-default')
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState('')
  const [selectedLayout, setSelectedLayout] = useState<'stacked' | 'two-col'>('stacked')
  const [wallpaperError, setWallpaperError] = useState('')
  const [selectedAccent, setSelectedAccent] = useState('#C9A84C')
  const [selectedAiName, setSelectedAiName] = useState('Anima')
  const [socials, setSocials] = useState<{ linkedin: string; instagram: string; tiktok: string; displayHandle: string; tagline: string }>({
    linkedin: '', instagram: '', tiktok: '', displayHandle: '', tagline: '',
  })
  const [savingAppearance, setSavingAppearance] = useState(false)
  const [appearanceSaved, setAppearanceSaved] = useState(false)

  const AI_NAMES = ['Anima', 'Alfred', 'Aria', 'Atlas', 'Sage', 'Nova', 'Echo', 'Cipher'] as const

  const ACCENT_PRESETS = [
    { label: 'Gold', value: '#C9A84C' },
    { label: 'Amber', value: '#F59E0B' },
    { label: 'Sky', value: '#38BDF8' },
    { label: 'Emerald', value: '#34D399' },
    { label: 'Rose', value: '#FB7185' },
    { label: 'Violet', value: '#A78BFA' },
    { label: 'White', value: '#E2E8F0' },
  ]

  useEffect(() => {
    fetch('/api/user/config').then(r => r.ok ? r.json() : null).then(cfg => {
      if (!cfg) return
      setUserConfig(cfg)
      setSelectedAccent(cfg.accentColor ?? '#C9A84C')
      setSelectedAiName(cfg.aiName ?? 'Anima')
      setSelectedUiTheme((cfg.theme as { uiTheme?: string })?.uiTheme ?? DEFAULT_SC_UI_THEME)
      setSelectedWallpaper((cfg.theme as { wallpaper?: string })?.wallpaper ?? 'theme-default')
      setCustomWallpaperUrl((cfg.theme as { wallpaperUrl?: string })?.wallpaperUrl ?? '')
      setSelectedLayout((cfg.theme as { dashboardLayout?: string })?.dashboardLayout === 'two-col' ? 'two-col' : 'stacked')
      const s = (cfg.theme as { socials?: Partial<typeof socials> })?.socials
      if (s) setSocials(prev => ({ ...prev, ...s }))
    }).catch(() => {})
  }, [])

  // Downscale an uploaded image to a capped data URL (no object-storage infra needed yet).
  const handleWallpaperFile = (file: File) => {
    setWallpaperError('')
    const reader = new FileReader()
    reader.onload = () => {
      const img = new window.Image()
      img.onload = () => {
        const maxW = 1600
        const scale = Math.min(1, maxW / img.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
        if (dataUrl.length > 1_400_000) {
          setWallpaperError('Image is too large even after compression — try a smaller one.')
          return
        }
        setCustomWallpaperUrl(dataUrl)
        setSelectedWallpaper('custom')
      }
      img.onerror = () => setWallpaperError('Could not read that image.')
      img.src = reader.result as string
    }
    reader.readAsDataURL(file)
  }

  const saveAppearance = async () => {
    setSavingAppearance(true)
    const isCustom = selectedWallpaper === 'custom'
    const theme = {
      ...(userConfig?.theme ?? {}),
      uiTheme: selectedUiTheme,
      wallpaper: selectedWallpaper,
      dashboardLayout: selectedLayout,
      socials,
      ...(isCustom ? { wallpaperUrl: customWallpaperUrl } : {}),
    }
    const res = await fetch('/api/user/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accentColor: selectedAccent, theme, aiName: selectedAiName }),
    })
    if (!res.ok) {
      setWallpaperError('Could not save — the image may be too large.')
      setSavingAppearance(false)
      return
    }
    // Apply instantly — full pack (tokens + effects + wallpaper precedence)
    document.documentElement.style.setProperty('--user-accent', selectedAccent)
    if (document.body.dataset.userTheme === 'sc') {
      applyScUiTheme(selectedUiTheme, { wallpaper: selectedWallpaper, wallpaperUrl: isCustom ? customWallpaperUrl : undefined })
    } else if (isCustom && customWallpaperUrl) {
      document.documentElement.style.setProperty('--sc-wallpaper', `linear-gradient(rgba(5,8,16,0.55), rgba(5,8,16,0.72)), url("${customWallpaperUrl}") center/cover no-repeat fixed`)
    } else if (selectedWallpaper !== 'theme-default') {
      document.documentElement.style.setProperty('--sc-wallpaper', getWallpaperValue(selectedWallpaper))
    }
    document.body.dataset.wallpaper = selectedWallpaper
    setSavingAppearance(false)
    setAppearanceSaved(true)
    setTimeout(() => setAppearanceSaved(false), 2500)
  }

  const checkStatus = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/google/status')
      const data = await res.json()
      setGoogle(data)
    } catch {
      setGoogle({ connected: false, reason: 'error' })
    } finally {
      setLoading(false)
    }
  }

  const checkMiroStatus = async () => {
    setMiroLoading(true)
    try {
      const res = await fetch('/api/miro/status')
      const data = await res.json() as MiroStatus
      setMiro(data)
      if (data.connected) loadBoards()
    } catch {
      setMiro({ connected: false, reason: 'error' })
    } finally {
      setMiroLoading(false)
    }
  }

  const loadBoards = async () => {
    setBoardsLoading(true)
    try {
      const res = await fetch('/api/miro/boards')
      if (res.ok) setBoards(await res.json() as MiroBoard[])
    } finally {
      setBoardsLoading(false)
    }
  }

  const selectBoard = async (boardId: string, boardName: string) => {
    setSavingBoard(true)
    await fetch('/api/miro/status', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boardId, boardName }),
    })
    setMiro(prev => prev ? { ...prev, boardId, boardName } : prev)
    setSavingBoard(false)
  }

  const loadUsage = async () => {
    setUsageLoading(true)
    try {
      const res = await fetch('/api/settings/usage')
      if (res.ok) setUsage(await res.json() as UsageData)
    } finally {
      setUsageLoading(false)
    }
  }

  useEffect(() => {
    if (!userConfig || userConfig.role !== 'owner') return
    fetch('/api/alfred/proactivity')
      .then(r => r.ok ? r.json() : null)
      .then((d: ProactivitySettings | null) => { if (d) setProactivity(d) })
      .catch(() => {})
  }, [userConfig?.role])

  const saveProactivity = async (updates: Partial<ProactivitySettings>) => {
    if (!proactivity) return
    const updated = { ...proactivity, ...updates }
    setProactivity(updated)
    setSavingProactivity(true)
    await fetch('/api/alfred/proactivity', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    }).catch(() => {})
    setSavingProactivity(false)
  }

  useEffect(() => {
    if (!userConfig || userConfig.role !== 'owner') return
    fetch('/voice-samples/manifest.json')
      .then(r => r.ok ? r.json() : null)
      .then((data: VoiceSample[] | null) => { if (data) setVoiceSamples(data) })
      .catch(() => {})
  }, [userConfig?.role])

  const playVoiceSample = (file: string, name: string) => {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null }
    if (playingVoice === name) { setPlayingVoice(null); return }
    const a = new Audio(file)
    a.onended = () => setPlayingVoice(null)
    a.play().catch(() => setPlayingVoice(null))
    audioRef.current = a
    setPlayingVoice(name)
  }

  useEffect(() => {
    if (!userConfig) return
    checkStatus() // Google is per-user — everyone sees their own connection
    if (userConfig.role === 'owner') {
      checkMiroStatus()
      loadUsage()
    }
    const params = new URLSearchParams(window.location.search)
    if (params.get('miro') === 'error') {
      setMiroError(params.get('reason') || 'unknown')
    }
    if (params.get('google') === 'connected' || params.get('miro') === 'connected' || params.get('miro') === 'error') {
      window.history.replaceState({}, '', '/settings')
    }
  }, [userConfig?.role])

  const disconnect = async () => {
    setDisconnecting(true)
    await fetch('/api/google/status', { method: 'DELETE' })
    await checkStatus()
    setDisconnecting(false)
  }

  const disconnectMiro = async () => {
    setMiroDisconnecting(true)
    await fetch('/api/miro/status', { method: 'DELETE' })
    setMiro({ connected: false })
    setBoards([])
    setMiroDisconnecting(false)
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="page-title text-3xl">Settings</h1>
        <p className="text-espresso-muted text-sm mt-1">
          {settingsTab === 'help' ? 'How features connect — voice, notepad, pitch, and more' : 'Integrations and configuration'}
        </p>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {([
          { id: 'integrations' as const, label: 'Integrations', icon: Plug },
          { id: 'appearance' as const, label: 'Appearance', icon: Palette },
          { id: 'help' as const, label: 'Help', icon: CircleHelp },
        ]).map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSettingsTab(t.id)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold tracking-wider uppercase transition-all"
            style={
              settingsTab === t.id
                ? { background: 'rgba(200,160,72,0.14)', border: '1px solid rgba(200,160,72,0.32)', color: '#C8A048', boxShadow: '0 0 12px rgba(200,160,72,0.12)' }
                : { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', color: 'rgba(130,160,200,0.45)' }
            }
          >
            <t.icon size={13} />
            {t.label}
          </button>
        ))}
      </div>

      {settingsTab === 'help' && <SettingsHelp />}

      {settingsTab === 'appearance' && (
        <div className="space-y-8 max-w-2xl">

          {/* Interface Theme — full UI re-skin (SC pages only) */}
          {userConfig?.templateId === 'shoks_capital' && (
          <Card>
            <h2 className="font-semibold text-base mb-1" style={{ color: 'rgba(226,232,240,0.9)' }}>Interface Theme</h2>
            <p className="text-xs mb-4" style={{ color: 'rgba(148,163,184,0.55)' }}>
              Completely changes the look — colors, typography, shapes, and effects across every page
            </p>
            <div className="grid grid-cols-2 gap-3">
              {SC_THEME_PACKS.map(pack => {
                const on = selectedUiTheme === pack.id
                return (
                  <button
                    key={pack.id}
                    onClick={() => {
                      setSelectedUiTheme(pack.id)
                      setSelectedWallpaper('theme-default')
                    }}
                    className="text-left rounded-xl overflow-hidden border-2 transition-all"
                    style={{
                      borderColor: on ? pack.preview.accent : 'rgba(255,255,255,0.06)',
                      boxShadow: on ? `0 0 14px ${pack.preview.accent}40` : 'none',
                    }}
                  >
                    {/* Mini mock — bg + fake cards in the pack's own language */}
                    <div className="relative h-20 p-2.5 space-y-1.5" style={{ background: pack.preview.bg }}>
                      <div className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: pack.preview.accent }} />
                        <span className="h-1 w-12" style={{ background: pack.preview.accent, opacity: 0.5, borderRadius: pack.preview.radius }} />
                      </div>
                      <div className="flex gap-1.5">
                        <div className="flex-1 h-7" style={{ background: pack.preview.surface, border: `1px solid ${pack.preview.accent}40`, borderRadius: pack.preview.radius }} />
                        <div className="flex-1 h-7" style={{ background: pack.preview.surface, border: `1px solid ${pack.preview.accent}40`, borderRadius: pack.preview.radius }} />
                      </div>
                      <div className="h-1.5 w-3/4" style={{ background: pack.preview.surface, borderRadius: pack.preview.radius }} />
                      {on && (
                        <div className="absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center" style={{ background: pack.preview.accent }}>
                          <Check size={11} color="#000" strokeWidth={3} />
                        </div>
                      )}
                    </div>
                    <div className="px-3 py-2.5" style={{ background: 'rgba(255,255,255,0.025)' }}>
                      <p className="text-xs font-bold" style={{ color: on ? pack.preview.accent : 'rgba(226,232,240,0.85)', fontFamily: pack.preview.fontVar }}>
                        {pack.label}
                      </p>
                      <p className="text-[10px] mt-0.5 leading-snug" style={{ color: 'rgba(148,163,184,0.55)' }}>{pack.description}</p>
                    </div>
                  </button>
                )
              })}
            </div>
          </Card>
          )}

          {/* Wallpaper */}
          <Card>
            <h2 className="font-semibold text-base mb-1" style={{ color: 'rgba(226,232,240,0.9)' }}>Background</h2>
            <p className="text-xs mb-4" style={{ color: 'rgba(148,163,184,0.55)' }}>Theme default, a preset, or your own image</p>
            <div className="grid grid-cols-3 gap-3">
              {/* Theme default tile — use the selected pack's own backdrop */}
              <button
                onClick={() => setSelectedWallpaper('theme-default')}
                className="rounded-xl overflow-hidden border-2 transition-all flex flex-col items-center gap-2 p-0"
                style={{
                  borderColor: selectedWallpaper === 'theme-default' ? selectedAccent : 'rgba(255,255,255,0.06)',
                  boxShadow: selectedWallpaper === 'theme-default' ? `0 0 12px ${selectedAccent}40` : 'none',
                }}
              >
                <div className="w-full h-14 relative" style={{ background: SC_THEME_PACKS.find(p => p.id === selectedUiTheme)?.preview.bg ?? '#070D18' }}>
                  {selectedWallpaper === 'theme-default' && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-5 h-5 rounded-full flex items-center justify-center" style={{ background: selectedAccent }}>
                        <Check size={11} color="#000" strokeWidth={3} />
                      </div>
                    </div>
                  )}
                </div>
                <span className="text-[10px] font-medium pb-2" style={{ color: 'rgba(148,163,184,0.65)' }}>Theme default</span>
              </button>

              {WALLPAPERS.map(w => (
                <button
                  key={w.id}
                  onClick={() => setSelectedWallpaper(w.id)}
                  className="rounded-xl overflow-hidden border-2 transition-all flex flex-col items-center gap-2 p-0"
                  style={{
                    borderColor: selectedWallpaper === w.id ? selectedAccent : 'rgba(255,255,255,0.06)',
                    boxShadow: selectedWallpaper === w.id ? `0 0 12px ${selectedAccent}40` : 'none',
                  }}
                >
                  <div
                    className="w-full h-14 relative"
                    style={{ background: w.preview }}
                  >
                    {selectedWallpaper === w.id && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-5 h-5 rounded-full flex items-center justify-center" style={{ background: selectedAccent }}>
                          <Check size={11} color="#000" strokeWidth={3} />
                        </div>
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] font-medium pb-2" style={{ color: 'rgba(148,163,184,0.65)' }}>{w.label}</span>
                </button>
              ))}

              {/* Custom image tile */}
              <button
                onClick={() => setSelectedWallpaper('custom')}
                className="rounded-xl overflow-hidden border-2 transition-all flex flex-col items-center gap-2 p-0"
                style={{
                  borderColor: selectedWallpaper === 'custom' ? selectedAccent : 'rgba(255,255,255,0.06)',
                  boxShadow: selectedWallpaper === 'custom' ? `0 0 12px ${selectedAccent}40` : 'none',
                }}
              >
                <div className="w-full h-14 relative flex items-center justify-center"
                  style={customWallpaperUrl
                    ? { backgroundImage: `url("${customWallpaperUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' }
                    : { background: 'rgba(255,255,255,0.04)' }}>
                  {selectedWallpaper === 'custom' ? (
                    <div className="w-5 h-5 rounded-full flex items-center justify-center" style={{ background: selectedAccent }}>
                      <Check size={11} color="#000" strokeWidth={3} />
                    </div>
                  ) : !customWallpaperUrl ? (
                    <Plus size={16} style={{ color: 'rgba(148,163,184,0.6)' }} />
                  ) : null}
                </div>
                <span className="text-[10px] font-medium pb-2" style={{ color: 'rgba(148,163,184,0.65)' }}>Your image</span>
              </button>
            </div>

            {/* Custom image controls */}
            {selectedWallpaper === 'custom' && (
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    className="cursor-pointer px-3 py-2 rounded-lg text-xs font-semibold transition-opacity hover:opacity-80"
                    style={{ background: `${selectedAccent}1A`, border: `1px solid ${selectedAccent}40`, color: selectedAccent }}
                  >
                    Upload image
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => { const f = e.target.files?.[0]; if (f) handleWallpaperFile(f) }}
                    />
                  </label>
                  <span className="text-[11px]" style={{ color: 'rgba(148,163,184,0.5)' }}>or paste an image URL</span>
                </div>
                <input
                  type="text"
                  value={customWallpaperUrl.startsWith('data:') ? '' : customWallpaperUrl}
                  onChange={e => setCustomWallpaperUrl(e.target.value)}
                  placeholder="https://…/image.jpg"
                  className="w-full bg-transparent outline-none text-xs rounded-lg px-3 py-2 font-mono"
                  style={{ border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(226,232,240,0.8)' }}
                />
                {wallpaperError && <p className="text-[11px]" style={{ color: '#FB7185' }}>{wallpaperError}</p>}
                {customWallpaperUrl && (
                  <div className="rounded-xl h-24 w-full" style={{ backgroundImage: `url("${customWallpaperUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center', border: '1px solid rgba(255,255,255,0.08)' }} />
                )}
              </div>
            )}
          </Card>

          {/* Dashboard layout */}
          <Card>
            <h2 className="font-semibold text-base mb-1" style={{ color: 'rgba(226,232,240,0.9)' }}>Dashboard Layout</h2>
            <p className="text-xs mb-4" style={{ color: 'rgba(148,163,184,0.55)' }}>How the Today dashboard arranges its cards</p>
            <div className="grid grid-cols-2 gap-3 max-w-sm">
              {([
                { id: 'stacked' as const, label: 'Stacked', desc: 'Single column', rows: [[1], [1], [1]] },
                { id: 'two-col' as const, label: 'Two-column', desc: 'Balanced grid (desktop)', rows: [[1, 1], [1, 1]] },
              ]).map(opt => (
                <button
                  key={opt.id}
                  onClick={() => setSelectedLayout(opt.id)}
                  className="rounded-xl p-3 border-2 transition-all text-left"
                  style={{
                    borderColor: selectedLayout === opt.id ? selectedAccent : 'rgba(255,255,255,0.06)',
                    boxShadow: selectedLayout === opt.id ? `0 0 12px ${selectedAccent}40` : 'none',
                    background: 'rgba(255,255,255,0.02)',
                  }}
                >
                  <div className="space-y-1 mb-2">
                    {opt.rows.map((row, ri) => (
                      <div key={ri} className="flex gap-1">
                        {row.map((_, ci) => (
                          <div key={ci} className="h-3 rounded-sm flex-1" style={{ background: selectedLayout === opt.id ? `${selectedAccent}55` : 'rgba(148,163,184,0.18)' }} />
                        ))}
                      </div>
                    ))}
                  </div>
                  <p className="text-xs font-semibold" style={{ color: 'rgba(226,232,240,0.85)' }}>{opt.label}</p>
                  <p className="text-[10px]" style={{ color: 'rgba(148,163,184,0.5)' }}>{opt.desc}</p>
                </button>
              ))}
            </div>
          </Card>

          {/* Accent color */}
          <Card>
            <h2 className="font-semibold text-base mb-1" style={{ color: 'rgba(226,232,240,0.9)' }}>Accent Colour</h2>
            <p className="text-xs mb-4" style={{ color: 'rgba(148,163,184,0.55)' }}>Used for highlights, buttons, and active states</p>
            <div className="flex flex-wrap gap-3">
              {ACCENT_PRESETS.map(p => (
                <button
                  key={p.value}
                  onClick={() => setSelectedAccent(p.value)}
                  title={p.label}
                  className="w-10 h-10 rounded-xl border-2 transition-all flex items-center justify-center"
                  style={{
                    background: p.value,
                    borderColor: selectedAccent === p.value ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.08)',
                    boxShadow: selectedAccent === p.value ? `0 0 12px ${p.value}60` : 'none',
                  }}
                >
                  {selectedAccent === p.value && <Check size={14} color="#000" strokeWidth={3} />}
                </button>
              ))}
              {/* Custom hex input */}
              <div className="flex items-center gap-2 px-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div className="w-4 h-4 rounded-md flex-shrink-0" style={{ background: selectedAccent }} />
                <input
                  type="text"
                  value={selectedAccent}
                  onChange={e => setSelectedAccent(e.target.value)}
                  className="bg-transparent outline-none text-xs w-20 font-mono"
                  style={{ color: 'rgba(226,232,240,0.7)' }}
                  placeholder="#C9A84C"
                />
              </div>
            </div>

            {/* Live preview */}
            <div className="mt-4 rounded-xl p-4 flex items-center gap-3" style={{ background: `${selectedAccent}10`, border: `1px solid ${selectedAccent}25` }}>
              <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: selectedAccent }} />
              <span className="text-xs font-semibold" style={{ color: selectedAccent }}>Preview — accent active</span>
            </div>
          </Card>

          {/* Voice AI Name */}
          <Card>
            <h2 className="font-semibold text-base mb-1" style={{ color: 'rgba(226,232,240,0.9)' }}>Voice AI Name</h2>
            <p className="text-xs mb-4" style={{ color: 'rgba(148,163,184,0.55)' }}>The name your voice agent responds to — used as the wake word</p>
            <div className="flex flex-wrap gap-2">
              {AI_NAMES.map(name => (
                <button
                  key={name}
                  onClick={() => setSelectedAiName(name)}
                  className="px-4 py-2 rounded-xl text-xs font-bold tracking-wider uppercase transition-all"
                  style={
                    selectedAiName === name
                      ? { background: `${selectedAccent}20`, border: `1px solid ${selectedAccent}60`, color: selectedAccent, boxShadow: `0 0 10px ${selectedAccent}30` }
                      : { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(148,163,184,0.6)' }
                  }
                >
                  {name}
                </button>
              ))}
            </div>
          </Card>

          {/* Social profiles */}
          <Card>
            <h2 className="font-semibold text-base mb-1" style={{ color: 'rgba(226,232,240,0.9)' }}>Social Profiles</h2>
            <p className="text-xs mb-4" style={{ color: 'rgba(148,163,184,0.55)' }}>
              Used by the content tools — the LinkedIn image generator pulls your handle and tagline from here
            </p>
            <div className="space-y-3">
              {([
                ['displayHandle', 'Display handle', '@yourname'],
                ['tagline', 'Tagline', 'e.g. Wealth Strategy · Client Education'],
                ['linkedin', 'LinkedIn URL', 'https://www.linkedin.com/in/…'],
                ['instagram', 'Instagram handle', '@yourhandle'],
                ['tiktok', 'TikTok handle', '@yourhandle'],
              ] as const).map(([key, label, placeholder]) => (
                <div key={key}>
                  <label className="text-[10px] font-bold tracking-[0.15em] uppercase block mb-1" style={{ color: 'rgba(148,163,184,0.5)' }}>{label}</label>
                  <input
                    type="text"
                    value={socials[key]}
                    onChange={e => setSocials(p => ({ ...p, [key]: e.target.value }))}
                    placeholder={placeholder}
                    className="w-full bg-transparent outline-none text-sm rounded-lg px-3 py-2"
                    style={{ border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(226,232,240,0.85)' }}
                  />
                </div>
              ))}
            </div>
          </Card>

          {/* Save */}
          <div className="flex items-center gap-3">
            <button
              onClick={saveAppearance}
              disabled={savingAppearance}
              className="px-5 py-2.5 rounded-xl text-sm font-bold tracking-wider transition-all disabled:opacity-40 hover:opacity-80"
              style={{
                background: `${selectedAccent}20`,
                border: `1px solid ${selectedAccent}40`,
                color: selectedAccent,
              }}
            >
              {savingAppearance ? 'Saving…' : 'Save appearance'}
            </button>
            {appearanceSaved && (
              <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: '#34D399' }}>
                <Check size={13} /> Saved
              </span>
            )}
          </div>
        </div>
      )}

      {settingsTab === 'integrations' && (
      <div className="space-y-8 max-w-2xl">

      {/* Per-user usage — visible to all */}
      <UserUsageCard />

      {/* Google Integration — per-user: every account links its own Google */}
      <div data-tour="google-connect">
      <Card>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl bg-sand/60 flex items-center justify-center flex-shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
          </div>
          <div>
            <p className="font-semibold text-espresso">Google Integration</p>
            <p className="text-xs text-espresso-muted">Calendar + Gmail access for {userConfig?.aiName ?? 'your assistant'}</p>
          </div>
          {!loading && (
            <div className="ml-auto">
              {google?.connected
                ? <span className="flex items-center gap-1.5 text-xs text-olive font-medium"><CheckCircle2 size={14} /> Connected</span>
                : <span className="flex items-center gap-1.5 text-xs text-espresso-muted font-medium"><XCircle size={14} /> Not connected</span>}
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-espresso-muted text-sm">
            <RefreshCw size={14} className="animate-spin" /> Checking status…
          </div>
        ) : google?.connected ? (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-sand/40 space-y-1.5 text-sm">
              <p className="text-espresso-muted"><span className="font-medium text-espresso">Account:</span> {google.email}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center gap-2 p-3 rounded-xl border border-sand/60">
                <Calendar size={15} className="text-terracotta flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-espresso">Calendar</p>
                  <p className="text-xs text-espresso-muted">Read + create events</p>
                </div>
                <CheckCircle2 size={13} className="text-olive ml-auto flex-shrink-0" />
              </div>
              <div className="flex items-center gap-2 p-3 rounded-xl border border-sand/60">
                <Mail size={15} className="text-terracotta flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-espresso">Gmail</p>
                  <p className="text-xs text-espresso-muted">Read + send emails</p>
                </div>
                <CheckCircle2 size={13} className="text-olive ml-auto flex-shrink-0" />
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={checkStatus}>
                <RefreshCw size={13} /> Refresh
              </Button>
              <Button variant="ghost" size="sm" onClick={disconnect} disabled={disconnecting}>
                <Trash2 size={13} /> {disconnecting ? 'Disconnecting…' : 'Disconnect'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-espresso-muted leading-relaxed">
              Connect your Google account to give {userConfig?.aiName ?? 'your assistant'} access to your Calendar and Gmail.
              {userConfig?.aiName ?? 'Your assistant'} will be able to tell you upcoming events, add appointments, summarize emails,
              and send emails on your behalf — always asking for confirmation before sending.
            </p>

            {!process.env.NEXT_PUBLIC_GOOGLE_CONFIGURED && (
              <div className="p-3 rounded-xl bg-sand/40 border border-sand text-sm space-y-2">
                <p className="font-semibold text-espresso">Setup required</p>
                <p className="text-espresso-muted text-xs leading-relaxed">
                  Set these environment variables first:
                  <br /><code className="font-mono text-terracotta">GOOGLE_CLIENT_ID</code>,{' '}
                  <code className="font-mono text-terracotta">GOOGLE_CLIENT_SECRET</code>,{' '}
                  <code className="font-mono text-terracotta">GOOGLE_REDIRECT_URI</code>
                  <br />See the setup guide below.
                </p>
              </div>
            )}

            <Button onClick={() => window.location.href = '/api/google/auth'}>
              <ExternalLink size={14} /> Connect Google Account
            </Button>
          </div>
        )}
      </Card>
      </div>

      {/* Miro Integration — owner only */}
      {isOwner && <Card>
        <div className="flex items-center gap-3 mb-5">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,208,47,0.12)', border: '1px solid rgba(255,208,47,0.2)' }}>
            <LayoutGrid size={17} style={{ color: '#FFD02F' }} />
          </div>
          <div>
            <p className="font-semibold text-espresso">Miro Integration</p>
            <p className="text-xs text-espresso-muted">Visual boards + cards for Anima</p>
          </div>
          {!miroLoading && (
            <div className="ml-auto">
              {miro?.connected
                ? <span className="flex items-center gap-1.5 text-xs text-olive font-medium"><CheckCircle2 size={14} /> Connected</span>
                : <span className="flex items-center gap-1.5 text-xs text-espresso-muted font-medium"><XCircle size={14} /> Not connected</span>}
            </div>
          )}
        </div>

        {miroLoading ? (
          <div className="flex items-center gap-2 text-espresso-muted text-sm">
            <RefreshCw size={14} className="animate-spin" /> Checking status…
          </div>
        ) : miro?.connected ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-espresso">Active Board</p>
              {boardsLoading ? (
                <p className="text-xs text-espresso-muted">Loading boards…</p>
              ) : boards.length === 0 ? (
                <p className="text-xs text-espresso-muted">No boards found. Create one in Miro first, then refresh.</p>
              ) : (
                <select
                  value={miro.boardId || ''}
                  onChange={e => {
                    const board = boards.find(b => b.id === e.target.value)
                    if (board) selectBoard(board.id, board.name)
                  }}
                  disabled={savingBoard}
                  className="w-full text-sm rounded-xl px-3 py-2 outline-none transition-opacity"
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,208,47,0.2)',
                    color: 'var(--color-espresso)',
                    opacity: savingBoard ? 0.6 : 1,
                  }}
                >
                  <option value="">Select a board…</option>
                  {boards.map(board => (
                    <option key={board.id} value={board.id}>{board.name}</option>
                  ))}
                </select>
              )}
              {miro.boardName && (
                <p className="text-xs text-espresso-muted">
                  Anima writes to: <span className="font-medium text-espresso">{miro.boardName}</span>
                </p>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={checkMiroStatus}>
                <RefreshCw size={13} /> Refresh
              </Button>
              <Button variant="ghost" size="sm" onClick={disconnectMiro} disabled={miroDisconnecting}>
                <Trash2 size={13} /> {miroDisconnecting ? 'Disconnecting…' : 'Disconnect'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-espresso-muted leading-relaxed">
              Connect your Miro workspace so Anima can create visual cards and sticky notes on your boards —
              ideal for goals, plans, and brain dump ideas that deserve a spatial layout.
            </p>
            {miroError && (
              <div className="p-3 rounded-xl text-sm" style={{ background: 'rgba(200,96,112,0.08)', border: '1px solid rgba(200,96,112,0.2)' }}>
                <p className="font-medium text-espresso">OAuth failed</p>
                <p className="text-espresso-muted text-xs mt-0.5">Reason: <code className="font-mono">{miroError}</code></p>
                <p className="text-espresso-muted text-xs mt-1">Verify your redirect URI is registered in the Miro developer app settings.</p>
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={() => window.location.href = '/api/miro/auth'}>
                <ExternalLink size={14} /> Connect Miro
              </Button>
              <Button variant="ghost" size="sm" onClick={checkMiroStatus} disabled={miroLoading}>
                <RefreshCw size={13} className={miroLoading ? 'animate-spin' : ''} /> Recheck
              </Button>
            </div>
          </div>
        )}
      </Card>}

      {/* Miro Setup Guide — owner only */}
      {isOwner && !miro?.connected && (
        <Card>
          <p className="font-semibold text-espresso mb-4">Miro Setup Guide</p>
          <ol className="space-y-3 text-sm text-espresso-muted list-none">
            {[
              { n: 1, text: 'Go to miro.com → click your avatar (top right) → Profile settings → Your apps → Build apps → Create new app.' },
              { n: 2, text: 'Name it "Manifest". Under "Redirect URI for OAuth 2.0", add: https://[your-railway-url]/api/miro/callback' },
              { n: 3, text: 'Under "Permissions", enable: boards:read and boards:write.' },
              { n: 4, text: 'Install the app to your team. Copy the Client ID and Client Secret.' },
              { n: 5, text: 'In Railway, set environment variables: MIRO_CLIENT_ID, MIRO_CLIENT_SECRET, MIRO_REDIRECT_URI (your app URL + /api/miro/callback).' },
              { n: 6, text: 'Redeploy, return here, click "Connect Miro", then select your active board from the dropdown.' },
            ].map(({ n, text }) => (
              <li key={n} className="flex gap-3">
                <span className="w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5" style={{ background: 'rgba(255,208,47,0.12)', color: '#FFD02F' }}>{n}</span>
                <span className="leading-relaxed">{text}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {/* Google Cloud Setup Guide — owner only */}
      {isOwner && !google?.connected && (
        <Card>
          <p className="font-semibold text-espresso mb-4">Google Cloud Setup Guide</p>
          <ol className="space-y-3 text-sm text-espresso-muted list-none">
            {[
              { n: 1, text: 'Go to console.cloud.google.com and create a new project named "Manifest".' },
              { n: 2, text: 'Navigate to APIs & Services → Library. Enable "Gmail API" and "Google Calendar API".' },
              { n: 3, text: 'Go to APIs & Services → OAuth consent screen. Choose External. Fill in app name "Manifest", support email your Gmail. Add scope: .../auth/gmail.readonly, gmail.send, gmail.modify, calendar.readonly, calendar.events. Add yourself as a test user.' },
              { n: 4, text: 'Go to APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID. Application type: Web application. Add authorized redirect URI: https://[your-railway-url]/api/google/callback and http://localhost:3000/api/google/callback.' },
              { n: 5, text: 'Copy the Client ID and Client Secret. In Railway, set: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI (your prod URL /api/google/callback), NEXT_PUBLIC_APP_URL (your Railway app URL).' },
              { n: 6, text: 'Redeploy. Then come back here and click "Connect Google Account".' },
            ].map(({ n, text }) => (
              <li key={n} className="flex gap-3">
                <span className="w-5 h-5 rounded-full bg-terracotta/15 text-terracotta text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">{n}</span>
                <span className="leading-relaxed">{text}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {/* Global API Usage — owner only */}
      {isOwner && <Card>
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.18)' }}>
              <Activity size={16} style={{ color: '#C8A048' }} />
            </div>
            <div>
              <p className="font-semibold text-espresso">API Usage</p>
              <p className="text-xs text-espresso-muted">Token and character consumption across services</p>
            </div>
          </div>
          <button onClick={loadUsage} className="text-xs text-espresso-muted hover:text-espresso transition-colors flex items-center gap-1">
            <RefreshCw size={12} className={usageLoading ? 'animate-spin' : ''} />
          </button>
        </div>

        {usageLoading ? (
          <div className="flex items-center gap-2 text-espresso-muted text-sm"><RefreshCw size={14} className="animate-spin" /> Loading…</div>
        ) : usage ? (
          <div className="space-y-5">

            {/* Claude */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold uppercase tracking-widest" style={{ color: '#C8A048' }}>Claude Sonnet 4.6</p>
                <span className="text-xs font-semibold" style={{ color: '#C8A048' }}>${usage.claude.estimatedCostUSD.toFixed(4)} USD est.</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: 'Requests', val: usage.claude.requests.toLocaleString() },
                  { label: 'Input tokens', val: (usage.claude.inputTokens / 1000).toFixed(1) + 'K' },
                  { label: 'Output tokens', val: (usage.claude.outputTokens / 1000).toFixed(1) + 'K' },
                ].map(({ label, val }) => (
                  <div key={label} className="p-2.5 rounded-xl text-center" style={{ background: 'rgba(200,160,72,0.06)', border: '1px solid rgba(200,160,72,0.12)' }}>
                    <p className="font-display text-lg font-bold text-espresso">{val}</p>
                    <p className="text-[10px] text-espresso-muted mt-0.5">{label}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-espresso-muted mt-2">$3/M input · $15/M output · Cumulative all-time</p>
            </div>

            {/* ElevenLabs */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold uppercase tracking-widest" style={{ color: '#5A90B0' }}>ElevenLabs TTS</p>
                {usage.elevenLabs.connected && usage.elevenLabs.tier && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-medium capitalize" style={{ background: 'rgba(90,144,176,0.12)', color: '#5A90B0', border: '1px solid rgba(90,144,176,0.25)' }}>{usage.elevenLabs.tier}</span>
                )}
              </div>
              {usage.elevenLabs.connected ? (
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-espresso-muted">{(usage.elevenLabs.characterCount ?? 0).toLocaleString()} chars used</span>
                    <span className="font-semibold text-espresso">{usage.elevenLabs.pct ?? 0}% of {((usage.elevenLabs.characterLimit ?? 0) / 1000).toFixed(0)}K</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(90,144,176,0.12)', border: '1px solid rgba(90,144,176,0.15)' }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, usage.elevenLabs.pct ?? 0)}%`, background: (usage.elevenLabs.pct ?? 0) > 85 ? '#C86070' : '#5A90B0' }} />
                  </div>
                  <p className="text-[10px] text-espresso-muted mt-1.5">{((usage.elevenLabs.characterLimit ?? 0) - (usage.elevenLabs.characterCount ?? 0)).toLocaleString()} chars remaining · Resets monthly</p>
                </div>
              ) : (
                <p className="text-xs text-espresso-muted">
                  {usage.elevenLabs.reason === 'no_key'
                    ? 'API key not set.'
                    : usage.elevenLabs.reason?.startsWith('http_')
                    ? `ElevenLabs rejected the key (${usage.elevenLabs.reason.replace('http_', '')}). Key may be invalid or expired.`
                    : 'Unreachable — timeout or network error.'}
                </p>
              )}
            </div>

            {/* Groq */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: '#6A8AAA' }}>Groq STT (Whisper)</p>
              <div className="flex items-center gap-3 p-3 rounded-xl" style={{ background: 'rgba(106,138,170,0.06)', border: '1px solid rgba(106,138,170,0.12)' }}>
                <CheckCircle2 size={14} className="text-olive flex-shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-espresso">{usage.groq.requests.toLocaleString()} transcriptions</p>
                  <p className="text-[10px] text-espresso-muted">{usage.groq.model} · Free tier tracked locally</p>
                </div>
              </div>
            </div>

            {/* Gemini */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: '#5A9A7A' }}>Gemini (STT fallback)</p>
              <div className="flex items-center gap-3 p-3 rounded-xl" style={{ background: 'rgba(60,160,100,0.05)', border: '1px solid rgba(60,160,100,0.12)' }}>
                {usage.gemini.configured
                  ? <CheckCircle2 size={14} style={{ color: '#5ABF8A' }} className="flex-shrink-0" />
                  : <div className="w-3.5 h-3.5 rounded-full flex-shrink-0" style={{ background: 'rgba(200,80,60,0.4)', border: '1px solid rgba(200,80,60,0.5)' }} />
                }
                <div>
                  <p className="text-sm font-semibold text-espresso">
                    {usage.gemini.configured
                      ? `${usage.gemini.requests.toLocaleString()} fallback transcriptions`
                      : 'GEMINI_API_KEY not set'}
                  </p>
                  <p className="text-[10px] text-espresso-muted">
                    {usage.gemini.configured
                      ? `${usage.gemini.model} · 3rd/4th fallback after Groq`
                      : 'Add GEMINI_API_KEY to your environment variables'}
                  </p>
                </div>
              </div>
            </div>

            {/* Deepgram */}
            <div>
              <p className="text-xs font-bold uppercase tracking-widest mb-2" style={{ color: '#7A6AAA' }}>Deepgram (STT fallback)</p>
              <div className="flex items-center gap-3 p-3 rounded-xl" style={{ background: 'rgba(122,106,170,0.05)', border: '1px solid rgba(122,106,170,0.12)' }}>
                {usage.deepgram.configured
                  ? <CheckCircle2 size={14} style={{ color: '#9B7EC8' }} className="flex-shrink-0" />
                  : <div className="w-3.5 h-3.5 rounded-full flex-shrink-0" style={{ background: 'rgba(200,80,60,0.4)', border: '1px solid rgba(200,80,60,0.5)' }} />
                }
                <div>
                  <p className="text-sm font-semibold text-espresso">
                    {usage.deepgram.configured
                      ? `${usage.deepgram.requests.toLocaleString()} fallback transcriptions`
                      : 'DEEPGRAM_API_KEY not set'}
                  </p>
                  <p className="text-[10px] text-espresso-muted">
                    {usage.deepgram.configured
                      ? 'nova-2 · 5th fallback · 12,000 free min/year · no daily cap'
                      : 'Add DEEPGRAM_API_KEY to your environment variables'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-espresso-muted">Usage data unavailable.</p>
        )}
      </Card>}

      {/* Alfred Proactivity — owner only */}
      {isOwner && <Card>
        <div className="flex items-center gap-2 mb-4">
          <Activity size={15} className="text-espresso-muted" />
          <p className="font-semibold text-espresso">{selectedAiName} Proactivity</p>
          {proactivity && (
            <button
              onClick={() => saveProactivity({ alfred_proactive_enabled: proactivity.alfred_proactive_enabled === 'true' ? 'false' : 'true' })}
              className="ml-auto px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all"
              style={{
                background: proactivity.alfred_proactive_enabled === 'true' ? 'rgba(200,160,72,0.12)' : 'rgba(255,255,255,0.04)',
                border: proactivity.alfred_proactive_enabled === 'true' ? '1px solid rgba(200,160,72,0.3)' : '1px solid rgba(255,255,255,0.08)',
                color: proactivity.alfred_proactive_enabled === 'true' ? '#C8A048' : 'rgba(255,255,255,0.25)',
              }}
            >
              {proactivity.alfred_proactive_enabled === 'true' ? 'Active' : 'Off'}
            </button>
          )}
        </div>

        {proactivity ? (
          <div className="space-y-3">
            <p className="text-xs text-espresso-muted">{selectedAiName} will speak unprompted when the app is open — calendar alerts, stat thresholds, briefings, and streak milestones.</p>

            {/* Quiet hours */}
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <p className="text-xs font-medium text-espresso mb-1">Quiet hours</p>
                <div className="flex items-center gap-2">
                  <select
                    value={proactivity.alfred_quiet_start}
                    onChange={e => saveProactivity({ alfred_quiet_start: e.target.value })}
                    className="text-xs rounded-lg px-2 py-1.5 outline-none"
                    style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(200,160,72,0.15)', color: 'var(--color-espresso)' }}
                  >
                    {Array.from({ length: 24 }, (_, i) => <option key={i} value={String(i)}>{String(i).padStart(2,'0')}:00</option>)}
                  </select>
                  <span className="text-xs text-espresso-muted">→</span>
                  <select
                    value={proactivity.alfred_quiet_end}
                    onChange={e => saveProactivity({ alfred_quiet_end: e.target.value })}
                    className="text-xs rounded-lg px-2 py-1.5 outline-none"
                    style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(200,160,72,0.15)', color: 'var(--color-espresso)' }}
                  >
                    {Array.from({ length: 24 }, (_, i) => <option key={i} value={String(i)}>{String(i).padStart(2,'0')}:00</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Category toggles */}
            <div className="grid grid-cols-2 gap-2">
              {[
                { key: 'alfred_calendar_alerts' as const,  label: 'Calendar alerts' },
                { key: 'alfred_stat_alerts' as const,      label: 'Stat thresholds' },
                { key: 'alfred_briefing_alerts' as const,  label: 'Morning / evening' },
                { key: 'alfred_streak_alerts' as const,    label: 'Streak milestones' },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => saveProactivity({ [key]: proactivity[key] === 'true' ? 'false' : 'true' })}
                  className="flex items-center gap-2 p-2.5 rounded-xl text-left transition-all"
                  style={{
                    background: proactivity[key] === 'true' ? 'rgba(200,160,72,0.08)' : 'rgba(255,255,255,0.02)',
                    border: `1px solid ${proactivity[key] === 'true' ? 'rgba(200,160,72,0.2)' : 'rgba(255,255,255,0.06)'}`,
                  }}
                >
                  <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: proactivity[key] === 'true' ? '#C8A048' : 'rgba(255,255,255,0.1)' }} />
                  <span className="text-[11px] font-medium" style={{ color: proactivity[key] === 'true' ? 'var(--color-espresso)' : 'var(--color-espresso-muted)' }}>{label}</span>
                </button>
              ))}
            </div>

            {savingProactivity && <p className="text-[10px] text-espresso-muted">Saving…</p>}
          </div>
        ) : (
          <p className="text-sm text-espresso-muted">Loading…</p>
        )}
      </Card>}

      {/* Voice A/B — owner only */}
      {isOwner && <Card>
        <div className="flex items-center gap-2 mb-4">
          <Volume2 size={16} className="text-espresso-muted" />
          <p className="font-semibold text-espresso">{selectedAiName} Voice</p>
          <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ background: 'rgba(90,144,176,0.12)', color: '#5A90B0', border: '1px solid rgba(90,144,176,0.2)' }}>eleven_flash_v2_5</span>
        </div>

        {voiceSamples.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs text-espresso-muted mb-3">Click to compare voice candidates. Update <code className="text-espresso bg-sand/40 px-1 py-0.5 rounded text-[11px]">ELEVENLABS_VOICE_ID</code> in Railway to change {selectedAiName}&apos;s voice.</p>
            {voiceSamples.map(v => (
              <button
                key={v.name}
                onClick={() => playVoiceSample(v.file, v.name)}
                className="w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all"
                style={{
                  background: playingVoice === v.name ? 'rgba(90,144,176,0.12)' : 'rgba(200,160,72,0.04)',
                  border: `1px solid ${playingVoice === v.name ? 'rgba(90,144,176,0.3)' : 'rgba(200,160,72,0.1)'}`,
                }}
              >
                <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: playingVoice === v.name ? 'rgba(90,144,176,0.2)' : 'rgba(200,160,72,0.08)' }}>
                  {playingVoice === v.name
                    ? <Pause size={13} style={{ color: '#5A90B0' }} />
                    : <Play size={13} className="text-espresso-muted" />}
                </div>
                <div>
                  <p className="text-sm font-medium text-espresso">{v.label}</p>
                  <p className="text-[10px] text-espresso-muted">ID: {v.id}</p>
                </div>
                {playingVoice === v.name && (
                  <span className="ml-auto text-[10px] font-medium" style={{ color: '#5A90B0' }}>▶ playing</span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-espresso-muted">No voice samples generated yet. Run the evaluator to compare candidates:</p>
            <div className="p-3 rounded-xl font-mono text-xs" style={{ background: 'rgba(200,160,72,0.06)', border: '1px solid rgba(200,160,72,0.12)', color: 'var(--color-espresso)' }}>
              npx tsx scripts/eval-voices.ts
            </div>
            <p className="text-[11px] text-espresso-muted">Saves .mp3 files to <code className="bg-sand/40 px-1 rounded">public/voice-samples/</code> — refresh this page to load the A/B player.</p>
          </div>
        )}
      </Card>}

      {/* PWA Install */}
      <Card>
        <div className="flex items-center gap-2 mb-4">
          <LayoutGrid size={15} className="text-espresso-muted" />
          <p className="font-semibold text-espresso">Install {selectedAiName}</p>
        </div>
        <p className="text-sm text-espresso-muted mb-4">Install as a standalone app on your home screen for native-style access and background push notifications.</p>
        <div className="space-y-3">

          {/* Add to home screen */}
          {deferredPrompt ? (
            <button
              onClick={async () => {
                deferredPrompt.prompt()
                await deferredPrompt.userChoice
                setDeferredPrompt(null)
              }}
              className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all"
              style={{ background: 'linear-gradient(135deg, rgba(200,160,72,0.22), rgba(200,160,72,0.10))', border: '1px solid rgba(200,160,72,0.4)', color: '#C8A048' }}
            >
              ＋ Add to home screen
            </button>
          ) : (
            <div className="p-3 rounded-xl space-y-1.5" style={{ background: 'rgba(200,160,72,0.04)', border: '1px solid rgba(200,160,72,0.12)' }}>
              <p className="text-[11px] font-semibold" style={{ color: 'rgba(200,160,72,0.65)' }}>Add to home screen</p>
              {isIOS ? (
                <p className="text-[11px] text-espresso-muted leading-relaxed">
                  On iPhone/iPad: tap the <strong>Share</strong> button <span style={{ fontFamily: 'monospace' }}>⎙</span> in Safari, then tap <strong>Add to Home Screen</strong>.
                </p>
              ) : (
                <p className="text-[11px] text-espresso-muted leading-relaxed">
                  Open this page in <strong>Chrome</strong> on Android — tap the menu <strong>⋮</strong> → <strong>Add to Home Screen</strong>. On desktop: click the install icon in the address bar.
                </p>
              )}
            </div>
          )}

          {/* Push notifications */}
          <button
            onClick={async () => {
              setPushStatus('Requesting…')
              const result = await subscribeToPush()
              setPushStatus(
                result === 'subscribed' ? `Enabled — ${selectedAiName} can reach this device even when the app is closed.`
                : result === 'denied' ? 'Notifications are blocked for this site — allow them in your browser settings, then try again.'
                : result === 'unsupported' ? 'This browser does not support push notifications.'
                : 'Something went wrong — try again.'
              )
            }}
            className="w-full py-2.5 rounded-xl text-sm font-medium transition-all"
            style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.25)', color: '#C8A048' }}
          >
            Enable push notifications
          </button>
          {pushStatus && <p className="text-[11px] text-espresso-muted">{pushStatus}</p>}
        </div>
      </Card>

      {/* Wake Word Trainer */}
      <Card>
        <div className="flex items-center gap-2 mb-4">
          <Brain size={15} className="text-espresso-muted" />
          <p className="font-semibold text-espresso">Wake Word Training</p>
          <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ background: 'rgba(200,160,72,0.10)', color: '#C8A048', border: '1px solid rgba(200,160,72,0.2)' }}>TF.js · on-device</span>
        </div>
        <WakeWordTrainer />
      </Card>

      {/* App Info */}
      <Card>
        <p className="font-semibold text-espresso mb-3">App</p>
        <div className="space-y-1.5 text-sm text-espresso-muted">
          <p><span className="font-medium text-espresso">Name:</span> manifest. — {userConfig?.businessName || (userConfig?.templateId === 'shoks_capital' ? 'shoks capital' : 'iron protocol')}</p>
          <p><span className="font-medium text-espresso">Assistant:</span> {selectedAiName}</p>
          <p><span className="font-medium text-espresso">Voice:</span> ElevenLabs (eleven_flash_v2_5)</p>
          <p><span className="font-medium text-espresso">STT:</span> Deepgram Nova-3</p>
          {isOwner && <p><span className="font-medium text-espresso">Database:</span> Railway PostgreSQL + Prisma v7</p>}
        </div>
        <button
          type="button"
          onClick={() => setSettingsTab('help')}
          className="mt-4 text-[11px] font-bold tracking-wider uppercase transition-opacity hover:opacity-80"
          style={{ color: '#C8A048' }}
        >
          Open feature guide →
        </button>
      </Card>
      </div>
      )}

      {/* Sign Out — always visible below all tabs */}
      <div className="max-w-2xl pt-2 pb-6">
        <button
          type="button"
          onClick={async () => {
            await fetch('/api/auth/login', { method: 'DELETE' })
            window.location.replace('/login')
          }}
          className="px-5 py-2.5 rounded-xl text-sm font-bold tracking-wider uppercase transition-all hover:opacity-80"
          style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: 'rgba(239,68,68,0.75)' }}
        >
          Sign Out
        </button>
      </div>
    </div>
  )
}
