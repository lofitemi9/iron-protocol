import { AnimaMemoryBackend } from '@/lib/anima/memory-backend'

/** Files injected into every voice/chat turn when ANIMA_MEMORY_ENABLED=true. */
export const CORE_MEMORY_INJECT: Array<{ path: string; maxChars: number }> = [
  { path: '/memories/profile.md', maxChars: 1200 },
  { path: '/memories/bio.md', maxChars: 4500 },
  { path: '/memories/preferences.md', maxChars: 1000 },
  { path: '/memories/goals.md', maxChars: 1000 },
  { path: '/memories/businesses.md', maxChars: 900 },
]

export function isAnimaMemoryEnabled(): boolean {
  return process.env.ANIMA_MEMORY_ENABLED === 'true'
}

/** Build system-prompt memory block from core files (profile, bio.md, preferences, goals, businesses). */
export async function buildInjectedMemoryContext(userId: string): Promise<string> {
  const mem = new AnimaMemoryBackend(userId)
  const all = await mem.listAll()
  const byPath = new Map(all.map(f => [f.path, f]))

  const parts: string[] = []
  for (const { path, maxChars } of CORE_MEMORY_INJECT) {
    const file = byPath.get(path)
    const text = file?.content?.trim()
    if (text) parts.push(`${path}:\n${text.slice(0, maxChars)}`)
  }

  if (!parts.length) return ''

  const loadedPaths = new Set(CORE_MEMORY_INJECT.map(c => c.path))
  const extra = all.filter(f => !loadedPaths.has(f.path)).length
  const footer =
    extra > 0
      ? `\n\n(${all.length} files in /memories/ — ${extra} more available via memory tool, e.g. research-notes.md.)`
      : ''

  return (
    `\n\n[Persistent Memory — auto-loaded]\n` +
    parts.join('\n\n---\n\n') +
    footer +
    `\n\nWhen Temi asks what you know about them, answer from profile.md and bio.md above — do not say you lack information if those files are present.`
  )
}
