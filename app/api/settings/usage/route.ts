import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireOwner } from '@/lib/authz'

export async function GET() {
  try {
    await requireOwner()
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    const msg = e instanceof Error ? e.message : ''
    if (name === 'OwnerOnlyError') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (msg === 'Unauthenticated' || msg === 'Invalid session') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const [usage, elevenLabs] = await Promise.all([
    prisma.apiUsage.findUnique({ where: { id: 'api_usage_primary' } }),
    fetchElevenLabsUsage(),
  ])

  // Claude Sonnet 4.6 pricing (per million tokens)
  const INPUT_COST_PER_M = 3.0
  const OUTPUT_COST_PER_M = 15.0
  const claudeInputCost = ((usage?.claudeInputTokens ?? 0) / 1_000_000) * INPUT_COST_PER_M
  const claudeOutputCost = ((usage?.claudeOutputTokens ?? 0) / 1_000_000) * OUTPUT_COST_PER_M

  return NextResponse.json({
    claude: {
      inputTokens: usage?.claudeInputTokens ?? 0,
      outputTokens: usage?.claudeOutputTokens ?? 0,
      requests: usage?.claudeRequests ?? 0,
      estimatedCostUSD: +(claudeInputCost + claudeOutputCost).toFixed(4),
      model: 'claude-sonnet-4-6',
    },
    groq: {
      requests: usage?.groqRequests ?? 0,
      model: 'whisper-large-v3-turbo',
    },
    gemini: {
      requests: usage?.geminiRequests ?? 0,
      model: 'gemini-2.0-flash-lite / gemini-2.0-flash',
      configured: !!process.env.GEMINI_API_KEY,
    },
    deepgram: {
      requests: usage?.deepgramRequests ?? 0,
      configured: !!process.env.DEEPGRAM_API_KEY,
    },
    elevenLabs: elevenLabs,
  })
}

async function fetchElevenLabsUsage() {
  const apiKey = process.env.ELEVENLABS_API_KEY
  if (!apiKey) return { connected: false, reason: 'no_key' }
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': apiKey },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return { connected: false, reason: `http_${res.status}` }
    const sub = await res.json() as { character_count?: number; character_limit?: number; tier?: string }
    return {
      connected: true,
      characterCount: sub.character_count ?? 0,
      characterLimit: sub.character_limit ?? 0,
      tier: sub.tier ?? 'free',
      pct: sub.character_limit ? Math.round(((sub.character_count ?? 0) / sub.character_limit) * 100) : 0,
    }
  } catch (e) {
    console.error('ElevenLabs fetch error:', e)
    return { connected: false, reason: 'timeout_or_network' }
  }
}
