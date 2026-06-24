/**
 * Shoks Capital client lifecycle stages (single source of truth).
 *
 *  outreach   → prospect, initial contact
 *  follow-up  → in active follow-up
 *  active     → signed / current client (revenue-generating; was "closed")
 *  archived   → out of the pipeline, not interested (hidden from the main board)
 */
export const CLIENT_STATUSES = ['outreach', 'follow-up', 'active', 'archived'] as const
export type ClientStatus = typeof CLIENT_STATUSES[number]

export const CLIENT_STATUS_META: Record<ClientStatus, { label: string; color: string; dot: string }> = {
  outreach:    { label: 'Outreach',      color: 'rgba(99,102,241,0.75)', dot: '#818CF8' },
  'follow-up': { label: 'Follow Up',     color: 'rgba(245,158,11,0.75)', dot: '#F59E0B' },
  active:      { label: 'Active Client', color: 'rgba(34,197,94,0.75)',  dot: '#22C55E' },
  archived:    { label: 'Archived',      color: 'rgba(148,163,184,0.55)', dot: '#94A3B8' },
}

/** Signed / current clients (revenue-generating) — the "active clients" count. */
export const SIGNED_STATUS: ClientStatus = 'active'

/** Stages that sit OUTSIDE the active outreach pipeline (signed or dead). */
export const PIPELINE_EXCLUDED: readonly ClientStatus[] = ['active', 'archived']
