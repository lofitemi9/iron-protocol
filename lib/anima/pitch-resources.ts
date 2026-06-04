/** Curated pitch tutorials by coach dimension — surfaced when web_search is slow or unavailable. */

export type PitchResource = { title: string; url: string }

const BY_DIMENSION: Record<string, PitchResource[]> = {
  hook: [
    { title: 'How to write a startup hook (Y Combinator)', url: 'https://www.youtube.com/watch?v=7PzZg52j-0s' },
    { title: 'Opening lines that land (Harvard i-lab)', url: 'https://www.youtube.com/watch?v=H8ajpqGsZ8E' },
  ],
  'value prop': [
    { title: 'Value proposition in 60 seconds', url: 'https://www.youtube.com/watch?v=7PzZg52j-0s' },
  ],
  clarity: [
    { title: 'Explain your startup simply', url: 'https://www.youtube.com/watch?v=VKsQWAGu_5c' },
  ],
  confidence: [
    { title: 'Pitch delivery and presence', url: 'https://www.youtube.com/watch?v=H8ajpqGsZ8E' },
  ],
  'call to action': [
    { title: 'Strong startup CTAs', url: 'https://www.youtube.com/watch?v=VKsQWAGu_5c' },
  ],
}

export function resourcesForDimension(label: string): PitchResource[] {
  const key = label.toLowerCase().replace(/\s+/g, ' ')
  for (const [dim, links] of Object.entries(BY_DIMENSION)) {
    if (key.includes(dim) || dim.includes(key)) return links.slice(0, 2)
  }
  return [
    { title: 'Startup pitch structure (YC)', url: 'https://www.youtube.com/watch?v=VKsQWAGu_5c' },
    { title: 'Elevator pitch basics', url: 'https://www.youtube.com/watch?v=H8ajpqGsZ8E' },
  ]
}

/** Parse weakest dimension label from get_pitch_feedback tool output. */
export function parseWeakestDimensionFromPitchTool(result: string): string | null {
  const m = result.match(/Weakest dimension:\s*([^(]+)/i)
  return m ? m[1].trim() : null
}
