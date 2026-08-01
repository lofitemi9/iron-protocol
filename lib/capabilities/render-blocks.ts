/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
// Closed set of generic, safe display primitives the assistant can emit.
// Phase A: table | stat_cards | draft. (chart, form → Phase B.)

export type TableBlock = { type: 'table'; title?: string; columns: string[]; rows: (string | number)[][] }
export type StatCard = { label: string; value: string | number; delta?: string }
export type StatCardsBlock = { type: 'stat_cards'; title?: string; cards: StatCard[] }
export type DraftBlock = { type: 'draft'; title?: string; body: string }
export type RenderBlock = TableBlock | StatCardsBlock | DraftBlock

const isStr = (x: unknown): x is string => typeof x === 'string'
const isStrOrNum = (x: unknown): x is string | number => typeof x === 'string' || typeof x === 'number'
const withTitle = (b: Record<string, unknown>) => (isStr(b.title) ? { title: b.title } : {})

/** Validate + normalize an untrusted block (from an LLM tool call). Returns null if malformed. */
export function validateRenderBlock(x: unknown): RenderBlock | null {
  if (!x || typeof x !== 'object') return null
  const b = x as Record<string, unknown>

  if (b.type === 'table') {
    if (!Array.isArray(b.columns) || !b.columns.every(isStr)) return null
    if (!Array.isArray(b.rows)) return null
    const rows: (string | number)[][] = []
    for (const r of b.rows) {
      if (!Array.isArray(r) || !r.every(isStrOrNum)) return null
      rows.push(r as (string | number)[])
    }
    return { type: 'table', ...withTitle(b), columns: b.columns as string[], rows }
  }

  if (b.type === 'stat_cards') {
    if (!Array.isArray(b.cards)) return null
    const cards: StatCard[] = []
    for (const c of b.cards) {
      if (!c || typeof c !== 'object') return null
      const cc = c as Record<string, unknown>
      if (!isStr(cc.label) || !isStrOrNum(cc.value)) return null
      cards.push({ label: cc.label, value: cc.value as string | number, ...(isStr(cc.delta) ? { delta: cc.delta } : {}) })
    }
    return { type: 'stat_cards', ...withTitle(b), cards }
  }

  if (b.type === 'draft') {
    if (!isStr(b.body)) return null
    return { type: 'draft', ...withTitle(b), body: b.body }
  }

  return null
}
