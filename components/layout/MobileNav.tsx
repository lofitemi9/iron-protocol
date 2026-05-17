'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import * as LucideIcons from 'lucide-react'
import { MoreHorizontal, X } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

type NavItem = { href: string; icon: string; label: string }

// Fixed universal items (not modules) — every user gets these.
const HOME: NavItem = { href: '/', icon: 'LayoutDashboard', label: 'Home' }
const SETTINGS: NavItem = { href: '/settings', icon: 'Settings', label: 'Settings' }

// How many enabled modules sit in the bottom bar (alongside Home + More).
const PRIMARY_MODULE_COUNT = 3

function resolveIcon(name: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Icon = (LucideIcons as any)[name] as React.ComponentType<{ size?: number; strokeWidth?: number; style?: React.CSSProperties }> | undefined
  return Icon ?? LucideIcons.Circle
}

export default function MobileNav() {
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const [modules, setModules] = useState<NavItem[]>([])
  // false when the user's root '/' redirects to a module (e.g. SC users)
  const [showHome, setShowHome] = useState(true)

  const fetchModules = useCallback(async () => {
    try {
      const res = await fetch('/api/user/modules')
      if (!res.ok) return
      const { modules: mods } = await res.json() as { modules: NavItem[] }
      const filtered = mods.filter(m => m && m.href && m.href !== '/').map(m => ({ href: m.href, icon: m.icon, label: m.label }))
      setModules(filtered)
      // For SC users, '/' redirects to their dashboard module (e.g. /sc/today).
      // Suppress the hardcoded Home entry so it doesn't duplicate the first module.
      const firstHref = filtered[0]?.href ?? ''
      setShowHome(!firstHref.startsWith('/sc/'))
    } catch {}
  }, [])

  useEffect(() => { fetchModules() }, [fetchModules])

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : (pathname === href || pathname.startsWith(href + '/'))

  // Home is first unless the user's '/' redirects to a module (e.g. SC users whose first module is sc-today).
  // When Home is shown: bar = [Home, mod0, mod1, mod2] — overflow starts at mod3.
  // When Home is hidden: bar = [mod0, mod1, mod2, mod3] — overflow starts at mod4.
  const primarySliceEnd = showHome ? PRIMARY_MODULE_COUNT : PRIMARY_MODULE_COUNT + 1
  const primaryItems = showHome
    ? [HOME, ...modules.slice(0, PRIMARY_MODULE_COUNT)]
    : modules.slice(0, PRIMARY_MODULE_COUNT + 1)
  // Everything else (plus Settings) lives in the "More" sheet.
  const moreItems: NavItem[] = [...modules.slice(primarySliceEnd), SETTINGS]
  const moreActive = moreItems.some(n => isActive(n.href))

  return (
    <>
      {/* More sheet */}
      <AnimatePresence>
        {moreOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="md:hidden fixed inset-0 z-40"
              onClick={() => setMoreOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.15 }}
              className="md:hidden fixed bottom-[76px] left-3 right-3 z-50 rounded-2xl p-4"
              style={{
                background: 'rgba(3,6,14,0.97)',
                backdropFilter: 'blur(32px)',
                WebkitBackdropFilter: 'blur(32px)',
                border: '1px solid var(--nav-border)',
                boxShadow: '0 -8px 40px rgba(0,0,0,0.8)',
              }}
            >
              <div className="grid grid-cols-5 gap-1">
                {moreItems.map(({ href, icon, label }) => {
                  const Icon = resolveIcon(icon)
                  const active = isActive(href)
                  return (
                    <Link key={href} href={href} onClick={() => setMoreOpen(false)}>
                      <motion.div
                        whileTap={{ scale: 0.88 }}
                        className="flex flex-col items-center gap-1.5 py-3 rounded-xl"
                        style={active ? { background: 'var(--nav-active-bg)' } : {}}
                      >
                        <Icon
                          size={20}
                          strokeWidth={active ? 2.5 : 1.5}
                          style={active
                            ? { color: 'var(--nav-active)', filter: 'drop-shadow(0 0 5px var(--nav-active-glow))' }
                            : { color: 'rgba(130,160,200,0.45)' }}
                        />
                        <span
                          className="text-[10px] font-semibold tracking-wide text-center"
                          style={active
                            ? { color: 'var(--nav-active)', textShadow: '0 0 8px var(--nav-active-shadow)' }
                            : { color: 'rgba(130,160,200,0.35)' }}
                        >
                          {label}
                        </span>
                      </motion.div>
                    </Link>
                  )
                })}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Bottom nav bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 px-3 py-3 flex items-center justify-around"
        style={{
          background: 'rgba(3,6,14,0.96)',
          backdropFilter: 'blur(32px)',
          WebkitBackdropFilter: 'blur(32px)',
          borderTop: '1px solid var(--nav-border)',
          minHeight: '72px',
        }}
      >
        {primaryItems.map(({ href, icon, label }) => {
          const Icon = resolveIcon(icon)
          const active = isActive(href)
          return (
            <Link key={href} href={href}>
              <motion.div
                whileTap={{ scale: 0.88 }}
                className="flex flex-col items-center gap-1.5 px-3 py-2 rounded-xl min-w-[48px]"
                style={active ? { background: 'var(--nav-active-bg)' } : {}}
              >
                <Icon
                  size={22}
                  strokeWidth={active ? 2.5 : 1.5}
                  style={active
                    ? { color: 'var(--nav-active)', filter: 'drop-shadow(0 0 5px var(--nav-active-glow))' }
                    : { color: 'rgba(130,160,200,0.35)' }}
                />
                <span
                  className="text-[10px] font-semibold tracking-wide"
                  style={active
                    ? { color: 'var(--nav-active)', textShadow: '0 0 8px var(--nav-active-shadow)' }
                    : { color: 'rgba(130,160,200,0.30)' }}
                >
                  {label}
                </span>
              </motion.div>
            </Link>
          )
        })}

        {/* More button */}
        <motion.button
          whileTap={{ scale: 0.88 }}
          onClick={() => setMoreOpen(v => !v)}
          className="flex flex-col items-center gap-1.5 px-3 py-2 rounded-xl min-w-[48px]"
          style={(moreOpen || moreActive) ? { background: 'var(--nav-active-bg)' } : {}}
        >
          {moreOpen
            ? <X size={22} style={{ color: 'var(--nav-active)', filter: 'drop-shadow(0 0 5px var(--nav-active-glow))' }} />
            : <MoreHorizontal
                size={22}
                strokeWidth={moreActive ? 2.5 : 1.5}
                style={(moreOpen || moreActive)
                  ? { color: 'var(--nav-active)', filter: 'drop-shadow(0 0 5px var(--nav-active-glow))' }
                  : { color: 'rgba(130,160,200,0.35)' }}
              />
          }
          <span
            className="text-[10px] font-semibold tracking-wide"
            style={(moreOpen || moreActive)
              ? { color: 'var(--nav-active)', textShadow: '0 0 8px var(--nav-active-shadow)' }
              : { color: 'rgba(130,160,200,0.30)' }}
          >
            More
          </span>
        </motion.button>
      </nav>
    </>
  )
}
