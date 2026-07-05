import { test, expect } from 'vitest'
import { resolveCapabilities, CAPABILITY_META } from './meta'
import { ALFRED_TOOLS } from '@/lib/alfred-tools'

test('resolveCapabilities returns only tools that are both granted and have meta', () => {
  const meta = {
    add_task: { label: 'Add a task', category: 'Planning', example: 'Add a task', icon: 'check' },
  }
  const caps = resolveCapabilities([{ name: 'add_task' }, { name: 'not_surfaced' }], meta)
  expect(caps).toEqual([{ toolName: 'add_task', label: 'Add a task', category: 'Planning', example: 'Add a task', icon: 'check' }])
})

test('resolveCapabilities preserves input order', () => {
  const meta = {
    a: { label: 'A', category: 'X', example: 'a', icon: 'i' },
    b: { label: 'B', category: 'X', example: 'b', icon: 'i' },
  }
  const caps = resolveCapabilities([{ name: 'b' }, { name: 'a' }], meta)
  expect(caps.map(c => c.toolName)).toEqual(['b', 'a'])
})

// DRIFT GUARD: the catalog can never reference a tool that doesn't exist.
test('every CAPABILITY_META key is a real ALFRED_TOOLS name', () => {
  const names = new Set((ALFRED_TOOLS as { name: string }[]).map(t => t.name))
  const orphans = Object.keys(CAPABILITY_META).filter(k => !names.has(k))
  expect(orphans).toEqual([])
})

test('every surfaced capability has non-empty label, example, category', () => {
  for (const [key, m] of Object.entries(CAPABILITY_META)) {
    expect(m.label.length, `${key}.label`).toBeGreaterThan(0)
    expect(m.example.length, `${key}.example`).toBeGreaterThan(0)
    expect(m.category.length, `${key}.category`).toBeGreaterThan(0)
  }
})
