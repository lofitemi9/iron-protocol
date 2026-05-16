'use client'

import { Suspense, useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { Loader2, Lock } from 'lucide-react'

function LoginForm() {
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)
  const searchParams = useSearchParams()
  const rawRedirect  = searchParams.get('r') || '/'
  // Only allow same-origin absolute paths. Reject protocol-relative (//evil.com),
  // backslash-tricked (/\evil.com), and scheme URIs (javascript:, https://…) so a
  // crafted ?r= can't turn the post-login hard navigation into an open redirect / XSS.
  const redirect = (rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') && !rawRedirect.startsWith('/\\'))
    ? rawRedirect
    : '/'

  // Hard navigation (not router.replace): a full document load guarantees the
  // freshly set iron_auth cookie is sent on the request and bypasses Next's
  // client router cache, which may hold a logged-out redirect it prefetched
  // for the target route. A soft navigation here races the cookie and bounces
  // back to /login.
  const go = (to: string) => { window.location.replace(to) }

  // Dev mode auto-login (no SITE_PASSWORD set)
  useEffect(() => {
    fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: '' }),
    })
      .then(r => { if (r.ok) go(redirect) })
      .catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const body = email.trim()
        ? { email: email.trim(), password }
        : { password }
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.ok) {
        go(redirect)
      } else {
        setError('Wrong credentials.')
        setPassword('')
      }
    } catch {
      setError('Connection error — try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="text-[9px] font-bold tracking-[0.25em] uppercase block mb-2" style={{ color: 'rgba(200,160,72,0.45)' }}>
          Email
        </label>
        <input
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="email@example.com"
          className="w-full bg-transparent outline-none text-sm font-mono py-2 px-0 mb-4"
          style={{
            borderBottom: '1px solid rgba(200,160,72,0.15)',
            color: 'rgba(200,220,240,0.9)',
            caretColor: '#C8A048',
          }}
        />
      </div>

      <div>
        <label className="text-[9px] font-bold tracking-[0.25em] uppercase block mb-2" style={{ color: 'rgba(200,160,72,0.45)' }}>
          Access Code
        </label>
        <input
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Enter passphrase…"
          autoFocus
          className="w-full bg-transparent outline-none text-sm font-mono py-2 px-0"
          style={{
            borderBottom: '1px solid rgba(200,160,72,0.25)',
            color: 'rgba(200,220,240,0.9)',
            caretColor: '#C8A048',
          }}
        />
      </div>

      {error && (
        <p className="text-[11px] text-center" style={{ color: '#C86070' }}>{error}</p>
      )}

      <button
        type="submit"
        disabled={loading || !password}
        className="w-full py-3 rounded-xl text-xs font-bold tracking-[0.2em] uppercase transition-all hover:scale-[1.02] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        style={{ background: 'rgba(200,160,72,0.12)', border: '1px solid rgba(200,160,72,0.3)', color: '#C8A048' }}
      >
        {loading ? <Loader2 size={14} className="animate-spin" /> : null}
        {loading ? 'Authenticating…' : 'Enter'}
      </button>
    </form>
  )
}

export default function LoginPage() {
  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ background: 'radial-gradient(ellipse at 50% 30%, rgba(20,30,60,1) 0%, rgba(6,8,18,1) 70%)' }}
    >
      <div
        className="fixed inset-0 opacity-[0.03]"
        style={{
          backgroundImage: 'linear-gradient(rgba(80,120,200,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(80,120,200,0.5) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <div
        className="relative w-full max-w-sm rounded-2xl p-8 space-y-6"
        style={{
          background: 'rgba(8,12,28,0.85)',
          border: '1px solid rgba(200,160,72,0.18)',
          backdropFilter: 'blur(20px)',
          boxShadow: '0 25px 80px rgba(0,0,0,0.8)',
        }}
      >
        <div className="text-center space-y-1">
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center mx-auto mb-3"
            style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.25)' }}
          >
            <Lock size={20} style={{ color: '#C8A048' }} />
          </div>
          <h1
            className="text-2xl font-bold tracking-widest uppercase"
            style={{ fontFamily: 'var(--font-bebas)', color: '#C8A048', letterSpacing: '0.15em' }}
          >
            MANIFEST
          </h1>
          <p className="text-[11px] tracking-[0.3em] uppercase" style={{ color: 'rgba(130,160,200,0.45)' }}>
            Secure Access
          </p>
        </div>

        <div style={{ borderTop: '1px solid rgba(200,160,72,0.10)' }} />

        <Suspense fallback={<div className="h-24 flex items-center justify-center"><Loader2 size={16} className="animate-spin" style={{ color: 'rgba(200,160,72,0.4)' }} /></div>}>
          <LoginForm />
        </Suspense>

        <p className="text-center text-[9px] tracking-widest uppercase" style={{ color: 'rgba(130,160,200,0.2)' }}>
          MANIFEST · SECURE CHANNEL
        </p>
      </div>
    </div>
  )
}
