import { NextResponse } from 'next/server'
import { getKimi, KIMI_MODEL } from '@/lib/ai/provider'

export async function POST(req: Request) {
  try {
    const { name, type } = await req.json()
    if (!name?.trim()) return NextResponse.json({ error: 'No meal name' }, { status: 400 })

    const kimi = getKimi()
    const response = await kimi.chat.completions.create({
      model: KIMI_MODEL,
      max_tokens: 256,
      temperature: 0,
      messages: [{
        role: 'user',
        content: `You are a precise nutrition database. Estimate macros for a typical home-cooked or restaurant portion of: "${name}" (meal type: ${type || 'meal'}).

Use real nutritional data. Be accurate — not rounded guesses.

Return ONLY valid JSON, no explanation:
{ "calories": number, "protein": number, "carbs": number, "fat": number }

Examples for reference:
- "chicken breast 200g + white rice 1 cup": {"calories":480,"protein":44,"carbs":42,"fat":6}
- "scrambled eggs 3 large + 2 slices toast": {"calories":380,"protein":22,"carbs":28,"fat":18}
- "Big Mac": {"calories":550,"protein":25,"carbs":46,"fat":30}
- "protein shake (whey, 1 scoop + milk 250ml)": {"calories":280,"protein":35,"carbs":20,"fat":6}`,
      }],
    })

    const raw = response.choices[0]?.message?.content || ''
    const match = raw.match(/\{[\s\S]*\}/)
    if (!match) return NextResponse.json({ error: 'parse_failed' }, { status: 500 })

    return NextResponse.json(JSON.parse(match[0]))
  } catch (e) {
    console.error('Estimate route error:', e)
    return NextResponse.json({ error: 'Estimation failed' }, { status: 500 })
  }
}
