import Link from 'next/link'
import { Lock } from 'lucide-react'

export const metadata = { title: 'No access' }

export default function UnauthorizedPage() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-6">
      <div
        className="max-w-md w-full rounded-2xl p-8 text-center space-y-4"
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(200,160,72,0.18)',
        }}
      >
        <div
          className="mx-auto w-12 h-12 rounded-full flex items-center justify-center"
          style={{ background: 'rgba(200,160,72,0.12)' }}
        >
          <Lock size={20} style={{ color: 'rgba(200,160,72,0.8)' }} />
        </div>
        <h1 className="text-lg font-bold tracking-tight">This module isn&apos;t part of your dashboard</h1>
        <p className="text-sm leading-relaxed" style={{ color: 'rgba(160,175,200,0.7)' }}>
          You don&apos;t have access to this section. If you think this is a mistake, ask the
          platform owner to enable it for your account.
        </p>
        <Link
          href="/"
          className="inline-block mt-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-opacity hover:opacity-90"
          style={{ background: 'rgba(200,160,72,0.9)', color: '#0a0e1a' }}
        >
          Back to my dashboard
        </Link>
      </div>
    </div>
  )
}
