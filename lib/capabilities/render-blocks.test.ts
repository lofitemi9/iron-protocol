import { test, expect } from 'vitest'
import { validateRenderBlock } from './render-blocks'

test('accepts a valid table', () => {
  const b = validateRenderBlock({ type: 'table', columns: ['Name', 'Value'], rows: [['A', 1], ['B', 2]] })
  expect(b).toEqual({ type: 'table', columns: ['Name', 'Value'], rows: [['A', 1], ['B', 2]] })
})

test('accepts stat_cards with optional delta', () => {
  const b = validateRenderBlock({ type: 'stat_cards', cards: [{ label: 'MRR', value: '$5k', delta: '+3%' }, { label: 'Clients', value: 12 }] })
  expect(b).toEqual({ type: 'stat_cards', cards: [{ label: 'MRR', value: '$5k', delta: '+3%' }, { label: 'Clients', value: 12 }] })
})

test('accepts a draft and keeps the title', () => {
  const b = validateRenderBlock({ type: 'draft', title: 'Friday email', body: 'Hi all, ...' })
  expect(b).toEqual({ type: 'draft', title: 'Friday email', body: 'Hi all, ...' })
})

test('rejects unknown type', () => {
  expect(validateRenderBlock({ type: 'chart', series: [] })).toBeNull()
})

test('rejects a table with non-array rows', () => {
  expect(validateRenderBlock({ type: 'table', columns: ['A'], rows: 'nope' })).toBeNull()
})

test('rejects a table row with an object cell', () => {
  expect(validateRenderBlock({ type: 'table', columns: ['A'], rows: [[{ x: 1 }]] })).toBeNull()
})

test('rejects non-objects', () => {
  expect(validateRenderBlock(null)).toBeNull()
  expect(validateRenderBlock('table')).toBeNull()
})
