'use client'

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'

export type ToastVariant = 'success' | 'error' | 'info'

export interface ToastOptions {
  variant?: ToastVariant
  /** Auto-dismiss after N ms. Defaults to 3200. Pass 0 to require manual dismiss. */
  duration?: number
}

interface ToastItem {
  id: number
  message: string
  variant: ToastVariant
}

interface ToastContextValue {
  /** Fire a toast. Convenience: pass a string + optional variant. */
  showToast: (message: string, opts?: ToastOptions | ToastVariant) => void
  success: (message: string, opts?: ToastOptions) => void
  error: (message: string, opts?: ToastOptions) => void
  info: (message: string, opts?: ToastOptions) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const VARIANT_META: Record<ToastVariant, { color: string; bg: string; border: string; Icon: typeof Info }> = {
  success: { color: '#C8A048', bg: 'rgba(200,160,72,0.14)', border: 'rgba(200,160,72,0.34)', Icon: CheckCircle2 },
  error:   { color: '#C86070', bg: 'rgba(200,96,112,0.14)', border: 'rgba(200,96,112,0.34)', Icon: AlertTriangle },
  info:    { color: '#6A8AAA', bg: 'rgba(74,106,138,0.16)', border: 'rgba(74,106,138,0.34)', Icon: Info },
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const idRef = useRef(0)

  const dismiss = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const push = useCallback((message: string, variant: ToastVariant, duration: number) => {
    const id = ++idRef.current
    setToasts(prev => [...prev, { id, message, variant }])
    if (duration > 0) setTimeout(() => dismiss(id), duration)
  }, [dismiss])

  const showToast = useCallback((message: string, opts?: ToastOptions | ToastVariant) => {
    const o: ToastOptions = typeof opts === 'string' ? { variant: opts } : (opts ?? {})
    push(message, o.variant ?? 'success', o.duration ?? 3200)
  }, [push])

  const value = useMemo<ToastContextValue>(() => ({
    showToast,
    success: (m, o) => push(m, 'success', o?.duration ?? 3200),
    error:   (m, o) => push(m, 'error',   o?.duration ?? 4200),
    info:    (m, o) => push(m, 'info',    o?.duration ?? 3200),
  }), [showToast, push])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map(t => {
            const m = VARIANT_META[t.variant]
            const Icon = m.Icon
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: 20, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                className="pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-medium max-w-[90vw]"
                style={{
                  background: m.bg,
                  border: `1px solid ${m.border}`,
                  color: m.color,
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                  boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
                }}
              >
                <Icon size={15} className="flex-shrink-0" />
                <span className="leading-snug">{t.message}</span>
                <button
                  onClick={() => dismiss(t.id)}
                  className="ml-1 -mr-1 opacity-50 hover:opacity-90 transition-opacity flex-shrink-0"
                  aria-label="Dismiss"
                >
                  <X size={13} />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

/**
 * Access the global toast API. Must be used under <ToastProvider>.
 * Falls back to a no-op + console in the unlikely case the provider is missing.
 */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    const noop = (m: string) => { if (typeof console !== 'undefined') console.warn('[toast] no provider:', m) }
    return { showToast: noop, success: noop, error: noop, info: noop }
  }
  return ctx
}

export default ToastProvider
