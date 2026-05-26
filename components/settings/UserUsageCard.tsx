'use client'

import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import Card from '@/components/ui/Card'

interface UsageData {
  month: string
  role: string
  voiceSessions: number
  voiceLimit: number
  textMessages: number
  textLimit: number
  claudeInputTokens: number
  claudeOutputTokens: number
  deepgramMinutes: number
  elevenLabsChars: number
}

export default function UserUsageCard() {
  const [data, setData] = useState<UsageData | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/user/usage')
      if (res.ok) setData(await res.json())
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const isOwner = data?.role === 'owner'

  const Bar = ({ used, cap, label }: { used: number; cap: number; label: string }) => {
    const pct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0
    const hot = pct >= 85
    return (
      <div>
        <div className="flex justify-between text-xs mb-1.5">
          <span className="text-espresso-muted">{label}</span>
          {isOwner
            ? <span className="font-semibold" style={{ color: '#C8A048' }}>{used.toLocaleString()} · Unlimited (owner)</span>
            : <span className="font-semibold text-espresso">{used}/{cap}</span>
          }
        </div>
        {!isOwner && (
          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(200,160,72,0.10)', border: '1px solid rgba(200,160,72,0.12)' }}>
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: hot ? '#C86070' : '#C8A048' }} />
          </div>
        )}
      </div>
    )
  }

  return (
    <Card>
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="font-semibold text-espresso">Your Usage</p>
          <p className="text-xs text-espresso-muted">{data ? `${data.month} · resets monthly` : 'Loading…'}</p>
        </div>
        <button onClick={load} className="text-xs text-espresso-muted hover:text-espresso transition-colors">
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-espresso-muted text-sm">
          <RefreshCw size={14} className="animate-spin" /> Loading…
        </div>
      ) : data ? (
        <div className="space-y-4">
          <Bar used={data.voiceSessions} cap={data.voiceLimit} label="Voice sessions" />
          <Bar used={data.textMessages} cap={data.textLimit} label="Messages" />
          <p className="text-[10px] text-espresso-muted">
            ~{Math.round((data.claudeInputTokens + data.claudeOutputTokens) / 1000)}K tokens used this month
          </p>
        </div>
      ) : (
        <p className="text-sm text-espresso-muted">Usage data unavailable.</p>
      )}
    </Card>
  )
}
