'use client'

import { use, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Printer, RefreshCw, ArrowLeft, Loader2 } from 'lucide-react'
import { projectGrowth, type SnapshotData, type SnapshotNarrative } from '@/lib/sc/snapshot'

// Brand palette — independent of the app theme so the printed deck matches the
// Shoks Capital navy/gold template regardless of light/dark app mode.
const NAVY = '#0A1628'
const NAVY_CARD = '#0E2138'
const GOLD = '#C9A84C'
const PAPER = '#FFFFFF'
const INK = '#0B1A2E'
const MUTE = '#64748B'
const LINE = '#E2E8F0'
const BAR_COLORS = ['#0E2138', '#C9A84C', '#3B6CA8', '#7C6FB0', '#C16A4A', '#5A8A78']

export default function SnapshotPage({ params }: { params: Promise<{ contactId: string }> }) {
  const { contactId } = use(params)
  const router = useRouter()
  const [data, setData] = useState<SnapshotData | null>(null)
  const [narr, setNarr] = useState<SnapshotNarrative | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [regenerating, setRegenerating] = useState(false)

  useEffect(() => {
    fetch(`/api/sc/clients/${contactId}/snapshot`)
      .then(async r => {
        if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
        return r.json()
      })
      .then(d => { setData(d.data); setNarr(d.narrative) })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [contactId])

  const regenerate = async () => {
    setRegenerating(true)
    try {
      const r = await fetch(`/api/sc/clients/${contactId}/snapshot`, { method: 'POST' })
      const d = await r.json()
      if (r.ok) { setData(d.data); setNarr(d.narrative) }
    } finally { setRegenerating(false) }
  }

  if (loading) return <Centered><Loader2 size={20} className="animate-spin" style={{ color: GOLD }} /> <span>Building snapshot…</span></Centered>
  if (error || !data || !narr) return (
    <Centered>
      <p style={{ color: '#fff' }}>{error || 'No snapshot available.'}</p>
      <button onClick={() => router.push('/sc/clients')} className="underline" style={{ color: GOLD }}>Back to clients</button>
    </Centered>
  )

  const sym = data.symbol
  const money = (n: number) => `${sym}${Math.round(n).toLocaleString('en-US')}`
  const monthLabel = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase()

  const spendMax = Math.max(1, ...data.spending.map(c => c.amount))
  const acctMax = Math.max(1, ...data.accounts.map(a => a.amount))
  const debtMax = Math.max(1, ...data.debts.map(d => d.balance))

  // Growth projection
  const monthly = narr.recommendedMonthly || Math.max(0, Math.round(data.disposable))
  const advised = [10, 20, 30].map(y => ({ y, v: projectGrowth(monthly, y, 0.08) }))
  const alone = [10, 20, 30].map(y => ({ y, v: projectGrowth(monthly, y, 0.05) }))
  const projMax = Math.max(1, ...advised.map(a => a.v))

  return (
    <div className="snapshot-print" style={{ position: 'relative', zIndex: 50, background: '#06101D', minHeight: '100vh', padding: '24px 16px' }}>
      <style>{`
        @media print {
          @page { size: landscape; margin: 0; }
          body * { visibility: hidden !important; }
          .snapshot-print, .snapshot-print * { visibility: visible !important; }
          .snapshot-print { position: absolute !important; inset: 0 !important; padding: 0 !important; background: #fff !important; }
          .no-print { display: none !important; }
          .snap-slide { break-inside: avoid; page-break-after: always; box-shadow: none !important; }
        }
        .snap-slide { max-width: 1100px; margin: 0 auto 18px; border-radius: 16px; overflow: hidden; box-shadow: 0 18px 50px rgba(0,0,0,0.4); }
      `}</style>

      {/* Toolbar (screen only) */}
      <div className="no-print" style={{ maxWidth: 1100, margin: '0 auto 18px', display: 'flex', gap: 10, alignItems: 'center' }}>
        <button onClick={() => router.push('/sc/clients')} style={btn(false)}><ArrowLeft size={14} /> Clients</button>
        <div style={{ flex: 1 }} />
        <button onClick={regenerate} disabled={regenerating} style={btn(false)}>
          {regenerating ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Regenerate narrative
        </button>
        <button onClick={() => window.print()} style={btn(true)}><Printer size={14} /> Download / Print PDF</button>
      </div>

      {/* 1 — Cover */}
      <section className="snap-slide" style={{ background: NAVY, color: '#fff', aspectRatio: '16/9', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '48px 56px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Monogram />
          <div>
            <p style={{ fontWeight: 800, letterSpacing: 1, fontSize: 14 }}>SHOKS CAPITAL</p>
            <p style={{ color: GOLD, letterSpacing: 4, fontSize: 10 }}>FINANCIAL ADVISORY</p>
          </div>
        </div>
        <div>
          <p style={{ color: MUTE, letterSpacing: 6, fontSize: 11, marginBottom: 14 }}>PREPARED · {monthLabel}</p>
          <h1 style={{ fontSize: 46, fontWeight: 800, lineHeight: 1.05, margin: 0 }}>Client Financial<br />Snapshot</h1>
          <div style={{ width: 60, height: 3, background: GOLD, margin: '18px 0' }} />
          <p style={{ color: GOLD, letterSpacing: 4, fontSize: 11 }}>PREPARED FOR</p>
          <p style={{ fontSize: 26, fontWeight: 700 }}>{data.client.name}</p>
        </div>
        <p style={{ fontSize: 11, color: MUTE }}>
          <span style={{ background: GOLD, color: NAVY, fontWeight: 800, padding: '3px 8px', borderRadius: 4, letterSpacing: 1 }}>CONFIDENTIAL</span>
          &nbsp;&nbsp;Prepared by {data.client.advisor}
        </p>
      </section>

      {/* 2 — Stat cards */}
      <Slide title="Financial Snapshot" sub={data.client.name}>
        <p style={{ fontSize: 15, color: INK, fontWeight: 600, marginBottom: 18 }}>{narr.headline}</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12 }}>
          <Stat label="Monthly Income" value={money(data.monthlyIncome)} tint />
          <Stat label="Monthly Spend" value={money(data.monthlyExpenses)} tint />
          <Stat label="Cash Runway" value={data.cashRunwayMonths !== null ? `${data.cashRunwayMonths} mo` : '—'} tint accent={GOLD} />
          <Stat label="Disposable" value={money(data.disposable)} tint accent={data.disposable < 0 ? '#C0392B' : '#1E7A4C'} />
          <Stat label="Liquid Cash" value={money(data.liquidCash)} dark />
          <Stat label="Invested" value={money(data.invested)} dark accent={GOLD} />
          <Stat label="Total Assets" value={money(data.totalAssets)} dark accent="#4ED39B" />
          <Stat label="Total Debt" value={money(data.totalLiabilities)} dark accent="#E07A5F" />
        </div>
      </Slide>

      {/* 3 — Spending efficiency */}
      {data.spending.length > 0 && (
        <Slide title="Spending Efficiency" sub={data.client.name}>
          <p style={{ fontSize: 18, fontWeight: 700, color: INK }}>Where the {money(data.monthlyExpenses)}/month goes</p>
          <p style={{ fontSize: 12, color: MUTE, marginBottom: 18 }}>{narr.spendingNote}</p>
          <div style={{ display: 'flex', gap: 32 }}>
            <div style={{ flex: 1 }}>
              {data.spending.map((c, i) => (
                <Bar key={c.label} label={c.label} amount={money(c.amount)} pct={(c.amount / spendMax) * 100} pctLabel={`${Math.round((c.amount / data.monthlyExpenses) * 100)}%`} color={BAR_COLORS[i % BAR_COLORS.length]!} />
              ))}
            </div>
            <Donut center={money(data.monthlyExpenses)} caption="PER MONTH" />
          </div>
        </Slide>
      )}

      {/* 4 — Where money sits */}
      {data.accounts.length > 0 && (
        <Slide title="Where Your Money Sits" sub={data.client.name}>
          <p style={{ fontSize: 18, fontWeight: 700, color: INK }}>{money(data.totalAssets)} across {data.accounts.length} account{data.accounts.length > 1 ? 's' : ''}</p>
          <p style={{ fontSize: 12, color: MUTE, marginBottom: 18 }}>{narr.accountsNote}</p>
          <div style={{ display: 'flex', gap: 32 }}>
            <div style={{ flex: 1 }}>
              {data.accounts.map((a, i) => (
                <Bar key={a.label} label={a.label} amount={money(a.amount)} pct={(a.amount / acctMax) * 100}
                  pctLabel={`${Math.round((a.amount / Math.max(1, data.totalAssets)) * 100)}%`}
                  color={a.kind === 'cash' ? '#0E2138' : GOLD} />
              ))}
            </div>
            <InsightCard tag={narr.tension.tag} title={narr.tension.title} body={narr.tension.body} />
          </div>
        </Slide>
      )}

      {/* 5 — Debt picture */}
      {data.debts.length > 0 && (
        <Slide title="The Debt Picture" sub={data.client.name}>
          <p style={{ fontSize: 18, fontWeight: 700, color: INK }}>{money(data.totalLiabilities)} across {data.debts.length} balance{data.debts.length > 1 ? 's' : ''}</p>
          <p style={{ fontSize: 12, color: MUTE, marginBottom: 18 }}>{narr.debtNote}</p>
          {data.debts.map((d, i) => (
            <Bar key={d.name + i} label={d.name} amount={`${money(d.balance)}${d.rate ? ` · ${d.rate}%` : ''}`} pct={(d.balance / debtMax) * 100}
              pctLabel={d.payment ? `${money(d.payment)}/mo` : ''} color={i === 0 ? '#A23B2E' : '#C16A4A'} />
          ))}
          {data.topDebtRate !== null && (
            <p style={{ fontSize: 12, color: INK, marginTop: 14 }}>
              <strong>Priority:</strong> the {data.topDebtRate}% balance costs the most — when cash allows, every extra dollar targets the highest rate first (the avalanche method).
            </p>
          )}
        </Slide>
      )}

      {/* 6 — Priorities */}
      <Slide title="Your Priorities" sub={data.client.name}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 14 }}>
          {narr.priorities.map((p, i) => (
            <div key={i} style={{ background: '#F4F6F9', border: `1px solid ${LINE}`, borderRadius: 12, padding: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ background: BAR_COLORS[i % BAR_COLORS.length], color: '#fff', fontWeight: 800, fontSize: 11, borderRadius: 5, padding: '2px 7px' }}>{String(i + 1).padStart(2, '0')}</span>
                <span style={{ color: GOLD, fontWeight: 800, letterSpacing: 2, fontSize: 10, textTransform: 'uppercase' }}>{p.tag}</span>
              </div>
              <p style={{ fontWeight: 700, color: INK, fontSize: 15, marginBottom: 4 }}>{p.title}</p>
              <p style={{ fontSize: 12, color: MUTE, lineHeight: 1.5 }}>{p.body}</p>
            </div>
          ))}
        </div>
        {narr.sequence && (
          <div style={{ marginTop: 16, background: NAVY, color: '#fff', borderRadius: 12, padding: '14px 18px' }}>
            <p style={{ color: GOLD, fontWeight: 800, letterSpacing: 2, fontSize: 10 }}>THE SEQUENCE</p>
            <p style={{ fontSize: 13, marginTop: 4 }}>{narr.sequence}</p>
          </div>
        )}
      </Slide>

      {/* 7 — Value of guidance */}
      <section className="snap-slide" style={{ background: NAVY, color: '#fff', padding: '40px 48px' }}>
        <p style={{ color: GOLD, letterSpacing: 4, fontSize: 10 }}>THE VALUE OF GUIDANCE · {data.client.name.toUpperCase()}</p>
        <p style={{ fontSize: 22, fontWeight: 800, marginTop: 8 }}>Two futures for {money(monthly)}/month</p>
        <p style={{ fontSize: 12, color: MUTE, marginBottom: 22 }}>Projected portfolio value · invested monthly from today</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
          <ProjCard title="With Shoks Capital" sub={`${money(monthly)}/mo · ~8% avg return`} bars={advised} max={projMax} money={money} gold />
          <ProjCard title="Going It Alone" sub="Self-directed · ~5% drag" bars={alone} max={projMax} money={money} />
        </div>
        <div style={{ marginTop: 18, background: NAVY_CARD, borderRadius: 12, padding: '14px 18px', textAlign: 'center' }}>
          <p style={{ color: GOLD, fontSize: 18, fontWeight: 800 }}>
            {money(advised[2]!.v - alone[2]!.v)} difference over 30 years
          </p>
          <p style={{ fontSize: 12, color: MUTE, marginTop: 4 }}>{narr.guidanceNote}</p>
        </div>
      </section>

      {/* 8 — Footer */}
      <section className="snap-slide" style={{ background: NAVY, color: '#fff', padding: '40px 48px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <Monogram />
          <p style={{ fontSize: 22, fontWeight: 800, marginTop: 18 }}>Know anyone that needs this?</p>
          <p style={{ color: MUTE, fontSize: 12, marginTop: 6 }}>Referrals welcome — SHOKS CAPITAL</p>
        </div>
        <span style={{ background: GOLD, color: NAVY, fontWeight: 800, padding: '6px 12px', borderRadius: 6, letterSpacing: 1 }}>SHOKS CAPITAL</span>
      </section>
    </div>
  )
}

// ── Presentational helpers ─────────────────────────────────────────────────────
function btn(primary: boolean): React.CSSProperties {
  return {
    display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700,
    padding: '8px 14px', borderRadius: 10, cursor: 'pointer',
    background: primary ? GOLD : 'rgba(255,255,255,0.06)',
    color: primary ? NAVY : '#9FB0C2',
    border: `1px solid ${primary ? GOLD : 'rgba(255,255,255,0.12)'}`,
  }
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#9FB0C2' }}>{children}</div>
}

function Monogram() {
  return (
    <div style={{ width: 40, height: 40, borderRadius: '50%', border: `2px solid ${GOLD}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: GOLD, fontWeight: 800, fontSize: 13 }}>SC</div>
  )
}

function Slide({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="snap-slide" style={{ background: PAPER }}>
      <div style={{ background: NAVY, color: '#fff', padding: '12px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <span style={{ fontWeight: 800, letterSpacing: 3, fontSize: 11 }}>{title.toUpperCase()}</span>
        <span style={{ color: GOLD, fontWeight: 700, letterSpacing: 2, fontSize: 11 }}>{sub}</span>
      </div>
      <div style={{ padding: '28px 32px' }}>{children}</div>
    </section>
  )
}

function Stat({ label, value, tint, dark, accent }: { label: string; value: string; tint?: boolean; dark?: boolean; accent?: string }) {
  return (
    <div style={{
      borderRadius: 12, padding: '14px 16px',
      background: dark ? INK : tint ? '#F4F6F9' : '#fff',
      border: `1px solid ${dark ? 'transparent' : LINE}`,
      borderLeft: accent ? `3px solid ${accent}` : undefined,
    }}>
      <p style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1.5, color: dark ? '#7E92A8' : MUTE, textTransform: 'uppercase' }}>{label}</p>
      <p style={{ fontSize: 20, fontWeight: 800, marginTop: 4, color: accent ?? (dark ? '#fff' : INK) }}>{value}</p>
    </div>
  )
}

function Bar({ label, amount, pct, pctLabel, color }: { label: string; amount: string; pct: number; pctLabel?: string; color: string }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontWeight: 700, color: INK, fontSize: 13 }}>{label}</span>
        <span style={{ color: MUTE, fontSize: 12 }}>{amount}{pctLabel ? ` · ${pctLabel}` : ''}</span>
      </div>
      <div style={{ height: 9, borderRadius: 6, background: '#EEF1F5' }}>
        <div style={{ width: `${Math.max(3, pct)}%`, height: '100%', borderRadius: 6, background: color }} />
      </div>
    </div>
  )
}

function Donut({ center, caption }: { center: string; caption: string }) {
  return (
    <div style={{ width: 150, height: 150, borderRadius: '50%', background: NAVY, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <div style={{ width: 96, height: 96, borderRadius: '50%', background: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontWeight: 800, fontSize: 18, color: INK }}>{center}</span>
        <span style={{ fontSize: 8, letterSpacing: 2, color: MUTE }}>{caption}</span>
      </div>
    </div>
  )
}

function InsightCard({ tag, title, body }: { tag: string; title: string; body: string }) {
  return (
    <div style={{ width: 280, flexShrink: 0, border: `1px solid ${LINE}`, borderRadius: 12, padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ color: MUTE, fontWeight: 800, letterSpacing: 2, fontSize: 9, textTransform: 'uppercase' }}>The Tension</span>
        <span style={{ background: 'rgba(201,168,76,0.15)', color: '#9A7B16', fontWeight: 700, fontSize: 10, borderRadius: 6, padding: '2px 8px' }}>{tag}</span>
      </div>
      <p style={{ fontSize: 18, fontWeight: 800, color: INK }}>{title}</p>
      <p style={{ fontSize: 12, color: MUTE, marginTop: 6, lineHeight: 1.5 }}>{body}</p>
    </div>
  )
}

function ProjCard({ title, sub, bars, max, money, gold }: { title: string; sub: string; bars: { y: number; v: number }[]; max: number; money: (n: number) => string; gold?: boolean }) {
  return (
    <div style={{ background: gold ? NAVY_CARD : 'rgba(255,255,255,0.04)', borderRadius: 14, padding: '18px 20px' }}>
      <p style={{ fontWeight: 800, fontSize: 14 }}>{title}</p>
      <p style={{ color: gold ? GOLD : '#8497AB', fontSize: 11, marginBottom: 16 }}>{sub}</p>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 150 }}>
        {bars.map(b => (
          <div key={b.y} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: gold ? GOLD : '#9FB0C2', marginBottom: 4 }}>{money(b.v)}</span>
            <div style={{ width: '70%', height: `${Math.max(6, (b.v / max) * 120)}px`, borderRadius: 6, background: gold ? GOLD : '#5A6B80' }} />
            <span style={{ fontSize: 10, color: '#7E92A8', marginTop: 6 }}>{b.y} YRS</span>
          </div>
        ))}
      </div>
    </div>
  )
}
