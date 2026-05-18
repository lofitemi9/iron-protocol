'use client'

import { useEffect } from 'react'
import { getScThemePack, DEFAULT_SC_UI_THEME } from '@/lib/sc-theme-packs'

type UserConfig = {
  accentColor?: string
  businessName?: string
  theme?: { wallpaper?: string; wallpaperUrl?: string }
}

// Wallpaper definitions — id maps to a CSS background value
export const WALLPAPERS: { id: string; label: string; preview: string; value: string }[] = [
  {
    id: 'gradient-navy',
    label: 'Midnight Navy',
    preview: 'linear-gradient(145deg, #050810, #070D18)',
    value: 'linear-gradient(145deg, #050810 0%, #07101E 50%, #050810 100%)',
  },
  {
    id: 'gradient-forest',
    label: 'Deep Forest',
    preview: 'linear-gradient(145deg, #050F0A, #091408)',
    value: 'linear-gradient(145deg, #050F0A 0%, #091408 50%, #050E09 100%)',
  },
  {
    id: 'gradient-slate',
    label: 'Carbon Slate',
    preview: 'linear-gradient(145deg, #080912, #0E1020)',
    value: 'linear-gradient(145deg, #080912 0%, #0D1020 50%, #080912 100%)',
  },
  {
    id: 'gradient-warm',
    label: 'Espresso',
    preview: 'linear-gradient(145deg, #0F0A05, #180E06)',
    value: 'linear-gradient(145deg, #0F0A05 0%, #180E07 50%, #0F0A05 100%)',
  },
  {
    id: 'gradient-purple',
    label: 'Deep Violet',
    preview: 'linear-gradient(145deg, #08060F, #100818)',
    value: 'linear-gradient(145deg, #08060F 0%, #0F0818 50%, #08060F 100%)',
  },
  {
    id: 'gradient-ocean',
    label: 'Deep Ocean',
    preview: 'linear-gradient(145deg, #04080F, #07131E)',
    value: 'linear-gradient(145deg, #04080F 0%, #07131E 50%, #050A12 100%)',
  },
  {
    id: 'gradient-crimson',
    label: 'Oxblood',
    preview: 'linear-gradient(145deg, #0F0608, #1A0A0C)',
    value: 'linear-gradient(145deg, #0F0608 0%, #1A0A0C 50%, #0F0607 100%)',
  },
  {
    id: 'gradient-graphite',
    label: 'Graphite',
    preview: 'linear-gradient(145deg, #0A0B0D, #131519)',
    value: 'linear-gradient(145deg, #0A0B0D 0%, #131519 50%, #0A0B0D 100%)',
  },
  {
    id: 'solid-black',
    label: 'Pure Black',
    preview: '#050505',
    value: '#050505',
  },
]

/** The "use your own image" option — value is filled in at runtime from theme.wallpaperUrl. */
export const CUSTOM_WALLPAPER_ID = 'custom'

export const DEFAULT_WALLPAPER = WALLPAPERS[0]!

export function getWallpaperValue(id: string): string {
  return WALLPAPERS.find(w => w.id === id)?.value ?? DEFAULT_WALLPAPER.value
}

/**
 * Apply an SC interface theme pack (Phase 8 — full UI re-skin).
 * Sets every --sc-* token, marks body[data-sc-ui], and resolves the wallpaper
 * with precedence: user custom image > user-picked wallpaper > pack default.
 * Exported so Settings can apply a switch instantly without a reload.
 */
export function applyScUiTheme(
  packId: string,
  themeCfg?: { wallpaper?: string; wallpaperUrl?: string } | null,
) {
  const pack = getScThemePack(packId)

  for (const [name, value] of Object.entries(pack.vars)) {
    document.documentElement.style.setProperty(name, value)
  }
  document.body.dataset.scUi = pack.id

  const wallpaperId = themeCfg?.wallpaper
  const customUrl = themeCfg?.wallpaperUrl
  if (wallpaperId === CUSTOM_WALLPAPER_ID && customUrl) {
    document.documentElement.style.setProperty(
      '--sc-wallpaper',
      `linear-gradient(rgba(5,8,16,0.55), rgba(5,8,16,0.72)), url("${customUrl}") center/cover no-repeat fixed`,
    )
  } else if (wallpaperId && wallpaperId !== 'theme-default') {
    document.documentElement.style.setProperty('--sc-wallpaper', getWallpaperValue(wallpaperId))
  } else {
    document.documentElement.style.setProperty('--sc-wallpaper', pack.wallpaper)
  }
}

export default function UserThemeApplicator() {
  useEffect(() => {
    fetch('/api/user/config')
      .then(r => r.ok ? r.json() : null)
      .then((cfg: UserConfig | null) => {
        if (!cfg) return

        const accent = cfg.accentColor ?? '#C8A048'
        const theme = (cfg.theme ?? null) as { wallpaper?: string; wallpaperUrl?: string; uiTheme?: string } | null
        const isSC = !!(cfg.businessName && cfg.businessName.trim() !== '' && cfg.businessName.toLowerCase() !== 'iron protocol')

        // Apply accent color
        document.documentElement.style.setProperty('--user-accent', accent)

        // Per-tenant window/tab title (the installed PWA titlebar follows document.title)
        document.title = `manifest. — ${(cfg.businessName || 'iron protocol').toLowerCase()}`

        // Apply user theme type
        document.body.dataset.userTheme = isSC ? 'sc' : 'anima'

        // SC users get a full interface theme pack (tokens + wallpaper + effects)
        if (isSC) {
          document.body.dataset.wallpaper = theme?.wallpaper ?? 'theme-default'
          applyScUiTheme(theme?.uiTheme ?? DEFAULT_SC_UI_THEME, theme)
        }
      })
      .catch(() => {})
  }, [])

  return null
}
