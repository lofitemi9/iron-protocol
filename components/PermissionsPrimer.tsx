'use client'

import { useEffect, useState } from 'react'
import { Mic, Bell, Check, X, ShieldCheck } from 'lucide-react'
import { subscribeToPush } from '@/lib/push-client'

const PRIMED_KEY = 'manifest-permissions-primed'

type PermState = 'unknown' | 'granted' | 'denied' | 'prompt'

async function queryPerm(name: string): Promise<PermState> {
  try {
    if (!('permissions' in navigator)) return 'unknown'
    const status = await navigator.permissions.query({ name: name as PermissionName })
    return status.state as PermState
  } catch {
    return 'unknown' // Safari doesn't support all permission names
  }
}

// First-run permissions primer: one elegant modal per device explaining what the
// assistant needs, requesting each permission only on an explicit tap. Shown once,
// only when logged in, and skipped entirely if everything is already granted.
export default function PermissionsPrimer() {
  const [open, setOpen] = useState(false)
  const [aiName, setAiName] = useState('Your assistant')
  const [micState, setMicState] = useState<PermState>('unknown')
  const [notifState, setNotifState] = useState<PermState>('unknown')
  const [busy, setBusy] = useState<'mic' | 'notif' | null>(null)

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      try {
        if (localStorage.getItem(PRIMED_KEY)) return
      } catch { return }

      // Only for logged-in users — config 401s on the login page
      let name = ''
      try {
        const res = await fetch('/api/user/config')
        if (!res.ok) return
        const cfg = await res.json()
        name = cfg.aiName || cfg.config?.aiName || ''
      } catch { return }

      const [mic, notif] = await Promise.all([
        queryPerm('microphone'),
        'Notification' in window
          ? Promise.resolve((Notification.permission === 'default' ? 'prompt' : Notification.permission) as PermState)
          : Promise.resolve('unknown' as PermState),
      ])
      if (cancelled) return

      if (mic === 'granted' && notif === 'granted') {
        try { localStorage.setItem(PRIMED_KEY, 'true') } catch { /* ignore */ }
        return
      }
      if (name) setAiName(name)
      setMicState(mic)
      setNotifState(notif)
      // small delay so the page settles before the modal fades in
      setTimeout(() => { if (!cancelled) setOpen(true) }, 900)
    }
    run()
    return () => { cancelled = true }
  }, [])

  const dismiss = () => {
    try { localStorage.setItem(PRIMED_KEY, 'true') } catch { /* ignore */ }
    setOpen(false)
  }

  const enableMic = async () => {
    setBusy('mic')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach(t => t.stop())
      setMicState('granted')
    } catch {
      setMicState('denied')
    } finally {
      setBusy(null)
    }
  }

  const enableNotifications = async () => {
    setBusy('notif')
    const result = await subscribeToPush()
    setNotifState(result === 'subscribed' ? 'granted' : result === 'denied' ? 'denied' : 'unknown')
    setBusy(null)
  }

  if (!open) return null

  const allDone = micState === 'granted' && notifState === 'granted'

  const Row = ({ icon, title, sub, state, onEnable, loading }: {
    icon: React.ReactNode; title: string; sub: string; state: PermState
    onEnable: () => void; loading: boolean
  }) => (
    <div className="flex items-center gap-3 rounded-2xl p-3.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
      <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.22)', color: '#C8A048' }}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold" style={{ color: 'rgba(235,240,248,0.92)' }}>{title}</p>
        <p className="text-[11px] leading-snug" style={{ color: 'rgba(148,163,184,0.75)' }}>{sub}</p>
        {state === 'denied' && (
          <p className="text-[10px] mt-0.5" style={{ color: 'rgba(239,68,68,0.75)' }}>
            Blocked — allow it in your browser&apos;s site settings, then try again.
          </p>
        )}
      </div>
      {state === 'granted' ? (
        <span className="flex items-center gap-1 text-[11px] font-bold flex-shrink-0" style={{ color: 'rgba(34,197,94,0.85)' }}>
          <Check size={13} /> On
        </span>
      ) : (
        <button
          onClick={onEnable}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-xl text-[11px] font-bold flex-shrink-0 transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ background: 'linear-gradient(135deg, rgba(200,160,72,0.25), rgba(200,160,72,0.12))', border: '1px solid rgba(200,160,72,0.4)', color: '#C8A048' }}
        >
          {loading ? '…' : 'Enable'}
        </button>
      )}
    </div>
  )

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-5" style={{ background: 'rgba(3,5,12,0.72)', backdropFilter: 'blur(6px)' }}>
      <div className="w-full max-w-sm rounded-3xl p-6 space-y-4 animate-in" style={{ background: 'linear-gradient(160deg, rgba(13,18,32,0.99), rgba(8,11,22,0.99))', border: '1px solid rgba(200,160,72,0.18)', boxShadow: '0 24px 80px rgba(0,0,0,0.6)' }}>
        <div className="flex items-start justify-between">
          <div className="w-11 h-11 rounded-2xl flex items-center justify-center" style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.25)', color: '#C8A048' }}>
            <ShieldCheck size={20} />
          </div>
          <button onClick={dismiss} className="p-1.5 rounded-lg transition-opacity hover:opacity-70" style={{ color: 'rgba(148,163,184,0.6)' }} aria-label="Not now">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-1">
          <h2 className="text-lg font-bold tracking-tight" style={{ color: 'rgba(240,244,250,0.95)' }}>
            Set up {aiName}
          </h2>
          <p className="text-[12px] leading-relaxed" style={{ color: 'rgba(148,163,184,0.8)' }}>
            Two quick permissions unlock the full experience. You stay in control — each one is asked for right here, nothing happens silently.
          </p>
        </div>

        <div className="space-y-2.5">
          <Row
            icon={<Mic size={16} />}
            title="Microphone"
            sub={`Talk to ${aiName} and use the wake word, hands-free.`}
            state={micState}
            onEnable={enableMic}
            loading={busy === 'mic'}
          />
          <Row
            icon={<Bell size={16} />}
            title="Notifications"
            sub={`${aiName} can reach this device with pings, reminders, and updates.`}
            state={notifState}
            onEnable={enableNotifications}
            loading={busy === 'notif'}
          />
        </div>

        <button
          onClick={dismiss}
          className="w-full py-2.5 rounded-xl text-[12px] font-bold transition-opacity hover:opacity-90"
          style={allDone
            ? { background: 'linear-gradient(135deg, rgba(200,160,72,0.3), rgba(200,160,72,0.15))', border: '1px solid rgba(200,160,72,0.45)', color: '#C8A048' }
            : { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: 'rgba(148,163,184,0.85)' }}
        >
          {allDone ? "All set — let's go" : 'Not now'}
        </button>
        <p className="text-[10px] text-center" style={{ color: 'rgba(148,163,184,0.45)' }}>
          You can change these anytime in Settings.
        </p>
      </div>
    </div>
  )
}
