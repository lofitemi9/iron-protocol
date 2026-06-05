'use client'

import { Brain, Dumbbell, TrendingUp, DollarSign, Flame, Moon, Droplets, Shield, Zap, Bot, Activity } from 'lucide-react'
import { AnimaStatCard, AnimaStatGrid } from '@/components/anima/AnimaStatCard'

// Realistic sparkline shapes
const SPARKLINES = {
  rising:      [42, 44, 41, 48, 50, 47, 53, 55, 58, 62],
  falling:     [70, 66, 68, 62, 60, 57, 55, 53, 50, 48],
  volatile:    [50, 62, 44, 58, 40, 68, 52, 60, 46, 56],
  flat:        [50, 51, 49, 52, 50, 51, 49, 50, 52, 51],
  stepUp:      [30, 30, 32, 32, 38, 38, 44, 44, 52, 52],
  recovering:  [80, 68, 54, 42, 38, 40, 46, 52, 60, 68],
}

export default function StatsDemo() {
  return (
    <div
      className="min-h-screen p-8 space-y-12"
    >
      <div>
        <h1 className="page-title text-3xl mb-1">AnimaStatCard</h1>
        <p className="text-sm" style={{ color: 'rgba(130,160,200,0.45)' }}>
          Component preview — all variants, accents, and combinations
        </p>
      </div>

      {/* ── Section 1: Default variant ── */}
      <section className="space-y-3">
        <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(130,160,200,0.4)' }}>
          variant=&quot;default&quot; — cold navy glass
        </p>
        <AnimaStatGrid cols={4}>
          <AnimaStatCard
            index={0}
            label="Discipline Score"
            value="847"
            sublabel="All-time high: 912"
            icon={Zap}
            trend={{ delta: 4.2, unit: '%', label: 'this week' }}
            sparkline={SPARKLINES.rising}
          />
          <AnimaStatCard
            index={1}
            label="Detox Streak"
            value="23 days"
            sublabel="Personal best: 31 days"
            icon={Shield}
            trend={{ delta: 0, unit: 'd', direction: 'neutral', label: 'steady' }}
            sparkline={SPARKLINES.stepUp}
          />
          <AnimaStatCard
            index={2}
            label="Sleep Avg"
            value="6.8h"
            sublabel="Target: 8h — deficit 1.2h"
            icon={Moon}
            trend={{ delta: -0.4, unit: 'h', label: 'vs last week' }}
            sparkline={SPARKLINES.falling}
          />
          <AnimaStatCard
            index={3}
            label="Protein Today"
            value="94g"
            sublabel="Target: 120g — 26g remaining"
            icon={Flame}
            trend={{ delta: 12, unit: 'g', label: 'vs yesterday' }}
            sparkline={SPARKLINES.volatile}
          />
        </AnimaStatGrid>
      </section>

      {/* ── Section 2: Amber variant ── */}
      <section className="space-y-3">
        <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(130,160,200,0.4)' }}>
          variant=&quot;amber&quot; — featured / active metric
        </p>
        <AnimaStatGrid cols={3}>
          <AnimaStatCard
            index={0}
            variant="amber"
            label="Monthly Net"
            value="$2,140"
            sublabel="Income $4,800 · Expenses $2,660"
            icon={DollarSign}
            trend={{ delta: 8.3, unit: '%', label: 'vs last month' }}
            sparkline={SPARKLINES.recovering}
          />
          <AnimaStatCard
            index={1}
            variant="amber"
            label="Agent Tasks"
            value="3"
            sublabel="1 running · 2 done this week"
            icon={Bot}
            trend={{ delta: 3, unit: ' tasks', direction: 'up', label: 'completed' }}
            sparkline={SPARKLINES.stepUp}
          />
          <AnimaStatCard
            index={2}
            variant="amber"
            label="Memory Files"
            value="5"
            sublabel="Last updated: today"
            icon={Brain}
            trend={{ delta: 5, unit: ' files', direction: 'up', label: 'total' }}
          />
        </AnimaStatGrid>
      </section>

      {/* ── Section 3: Muted variant ── */}
      <section className="space-y-3">
        <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(130,160,200,0.4)' }}>
          variant=&quot;muted&quot; — secondary / contextual
        </p>
        <AnimaStatGrid cols={4}>
          <AnimaStatCard
            index={0}
            variant="muted"
            label="Hydration"
            value="8 / 12"
            sublabel="glasses today"
            icon={Droplets}
          />
          <AnimaStatCard
            index={1}
            variant="muted"
            label="Habits Done"
            value="5 / 8"
            sublabel="62% completion rate"
          />
          <AnimaStatCard
            index={2}
            variant="muted"
            label="Focus Time"
            value="1h 40m"
            sublabel="2 deep work sessions"
          />
          <AnimaStatCard
            index={3}
            variant="muted"
            label="Day Rating"
            value="7 / 10"
            sublabel="Above baseline"
          />
        </AnimaStatGrid>
      </section>

      {/* ── Section 4: Custom accent colors ── */}
      <section className="space-y-3">
        <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(130,160,200,0.4)' }}>
          Custom accent colors — for business metrics
        </p>
        <AnimaStatGrid cols={4}>
          <AnimaStatCard
            index={0}
            label="MRR"
            value="$480"
            sublabel="Monthly recurring revenue"
            icon={TrendingUp}
            accent="#50B478"
            trend={{ delta: 14.5, unit: '%', label: 'MoM', direction: 'up' }}
            sparkline={SPARKLINES.rising}
          />
          <AnimaStatCard
            index={1}
            label="Active Users"
            value="134"
            sublabel="Trial: 42 · Paid: 92"
            icon={Activity}
            accent="#6BBDFF"
            trend={{ delta: 7, unit: '', label: 'new this week', direction: 'up' }}
            sparkline={SPARKLINES.stepUp}
          />
          <AnimaStatCard
            index={2}
            label="Workouts"
            value="14"
            sublabel="this month"
            icon={Dumbbell}
            accent="#A870C8"
            trend={{ delta: -2, unit: '', label: 'vs last month' }}
            sparkline={SPARKLINES.volatile}
          />
          <AnimaStatCard
            index={3}
            label="Savings Rate"
            value="44%"
            sublabel="$2,112 saved this month"
            icon={DollarSign}
            accent="#E8A040"
            trend={{ delta: 6, unit: '%', label: 'above target' }}
            sparkline={SPARKLINES.flat}
          />
        </AnimaStatGrid>
      </section>

      {/* ── Section 5: No sparkline, no trend — minimal ── */}
      <section className="space-y-3">
        <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(130,160,200,0.4)' }}>
          Minimal — value + label only
        </p>
        <AnimaStatGrid cols={4}>
          {[
            { label: 'Level',          value: '14',        icon: Zap      },
            { label: 'Streak Days',    value: '23',        icon: Flame    },
            { label: 'Tasks Today',    value: '4 / 9',     icon: undefined },
            { label: 'Weeks Clean',    value: '3 wks',     icon: Shield   },
          ].map((p, i) => (
            <AnimaStatCard
              key={p.label}
              index={i}
              label={p.label}
              value={p.value}
              icon={p.icon}
              variant="default"
            />
          ))}
        </AnimaStatGrid>
      </section>

      {/* ── Section 6: Clickable cards ── */}
      <section className="space-y-3">
        <p className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'rgba(130,160,200,0.4)' }}>
          Clickable — hover + focus state
        </p>
        <AnimaStatGrid cols={2}>
          <AnimaStatCard
            index={0}
            variant="amber"
            label="Run Research"
            value="Queue task →"
            sublabel="Tap to open agent task panel"
            icon={Bot}
            onClick={() => alert('queue task')}
          />
          <AnimaStatCard
            index={1}
            label="View Memory"
            value="5 files →"
            sublabel="Tap to open memory browser"
            icon={Brain}
            onClick={() => alert('open memory')}
          />
        </AnimaStatGrid>
      </section>

      {/* ── Usage code hint ── */}
      <section>
        <p className="text-[10px] uppercase tracking-widest font-bold mb-3" style={{ color: 'rgba(130,160,200,0.4)' }}>
          Import path
        </p>
        <pre
          className="p-4 rounded-xl text-xs leading-relaxed overflow-x-auto"
          style={{ background: 'rgba(4,7,18,0.8)', color: 'rgba(180,210,240,0.75)', border: '1px solid rgba(40,60,100,0.3)', fontFamily: 'var(--font-mono)' }}
        >{`import { AnimaStatCard, AnimaStatGrid } from '@/components/anima/AnimaStatCard'

<AnimaStatGrid cols={4}>
  <AnimaStatCard
    label="Discipline Score"
    value="847"
    sublabel="All-time high: 912"
    icon={Zap}
    trend={{ delta: 4.2, unit: '%', label: 'this week' }}
    sparkline={[42, 44, 48, 50, 53, 58, 62]}
    variant="default"   // 'default' | 'amber' | 'muted'
    accent="#C8A048"    // any hex — defaults to amber
    index={0}           // stagger delay
  />
</AnimaStatGrid>`}</pre>
      </section>
    </div>
  )
}
