import { prisma } from '@/lib/prisma'

interface TavilyResult {
  title: string
  url: string
  content: string
  score?: number
}

interface TavilyResponse {
  results: TavilyResult[]
  answer?: string
}

async function tavilySearch(
  query: string,
  opts: { searchDepth?: 'basic' | 'advanced'; maxResults?: number; topic?: string } = {},
): Promise<TavilyResponse> {
  const apiKey = process.env.TAVILY_API_KEY
  if (!apiKey) throw new Error('TAVILY_API_KEY not configured')

  const body: Record<string, unknown> = {
    query,
    api_key: apiKey,
    search_depth: opts.searchDepth ?? 'basic',
    max_results: opts.maxResults ?? 5,
    include_answer: true,
  }
  if (opts.topic) body.topic = opts.topic

  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Tavily API error ${res.status}: ${text}`)
  }
  return res.json() as Promise<TavilyResponse>
}

export async function executeWebSearch(input: Record<string, unknown>): Promise<string> {
  const query   = input.query as string
  const deep    = (input.search_depth as string | undefined) === 'advanced'
  const maxRes  = (input.max_results as number | undefined) ?? 5

  const data = await tavilySearch(query, {
    searchDepth: deep ? 'advanced' : 'basic',
    maxResults: maxRes,
  })

  prisma.apiUsage.upsert({
    where: { id: 'api_usage_primary' },
    update: { tavilyRequests: { increment: 1 } },
    create: { tavilyRequests: 1, claudeInputTokens: 0, claudeOutputTokens: 0, claudeRequests: 0, groqRequests: 0, geminiRequests: 0 },
  }).catch(() => {})

  const lines: string[] = []
  if (data.answer) lines.push(`Summary: ${data.answer}\n`)
  lines.push(`Results for "${query}":`)
  for (const r of data.results.slice(0, maxRes)) {
    lines.push(`\n[${r.title}](${r.url})\n${r.content.slice(0, 600)}${r.content.length > 600 ? '…' : ''}`)
  }
  return lines.join('\n')
}

// Lightweight search returning only the Tavily AI answer — used by live watch trigger.
// topic:'news' forces fresh results; falls back to first result snippet if no answer.
export async function searchLiveSummary(query: string): Promise<string> {
  const data = await tavilySearch(query, { searchDepth: 'basic', maxResults: 3, topic: 'news' })
  const answer = (data.answer ?? '').trim()
  if (answer) return answer.slice(0, 500)
  const first = data.results[0]
  return first ? `${first.title}: ${first.content.slice(0, 300)}` : ''
}

export async function executeWebFetch(input: Record<string, unknown>): Promise<string> {
  const url     = input.url as string
  const extract = (input.extract as string | undefined) ?? ''

  const res = await fetch(url, {
    headers: { 'User-Agent': 'Anima-Research-Bot/1.0' },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) return `Fetch failed: HTTP ${res.status} from ${url}`

  const contentType = res.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const json = await res.json()
    return `JSON from ${url}:\n${JSON.stringify(json, null, 2).slice(0, 3000)}`
  }

  const html  = await res.text()
  const clean = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()

  const snippet = clean.slice(0, 4000)
  const suffix  = clean.length > 4000 ? `\n…(truncated at 4000 chars of ${clean.length} total)` : ''

  return `Content from ${url}${extract ? ` (looking for: ${extract})` : ''}:\n${snippet}${suffix}`
}

export async function executeWebResearch(input: Record<string, unknown>): Promise<string> {
  const topic    = input.topic as string
  const queries  = (input.queries as string[]) || [topic]
  const maxPerQ  = 3

  const allResults: string[] = [`# Research: ${topic}\n`]

  for (const q of queries.slice(0, 4)) {
    try {
      const data = await tavilySearch(q, { searchDepth: 'advanced', maxResults: maxPerQ })
      prisma.apiUsage.upsert({
        where: { id: 'api_usage_primary' },
        update: { tavilyRequests: { increment: 1 } },
        create: { tavilyRequests: 1, claudeInputTokens: 0, claudeOutputTokens: 0, claudeRequests: 0, groqRequests: 0, geminiRequests: 0 },
      }).catch(() => {})

      allResults.push(`## Query: ${q}`)
      if (data.answer) allResults.push(`Answer: ${data.answer}`)
      for (const r of data.results) {
        allResults.push(`### ${r.title}\nURL: ${r.url}\n${r.content.slice(0, 500)}`)
      }
    } catch (e) {
      allResults.push(`## Query: ${q}\nError: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return allResults.join('\n\n')
}
