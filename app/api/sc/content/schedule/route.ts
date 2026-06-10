import { NextResponse } from 'next/server'
import { getCurrentUserId } from '@/lib/auth'
import { getModuleConfig, setModuleConfig } from '@/lib/module-config'

type ContentType = 'instagram-reel' | 'tiktok' | 'linkedin' | 'rest'
const VALID: ContentType[] = ['instagram-reel', 'tiktok', 'linkedin', 'rest']
const DEFAULT_SCHEDULE: Record<string, ContentType> = {
  '0': 'rest',            // Sun
  '1': 'instagram-reel', // Mon
  '2': 'tiktok',         // Tue
  '3': 'linkedin',       // Wed
  '4': 'instagram-reel', // Thu
  '5': 'linkedin',       // Fri
  '6': 'tiktok',         // Sat
}

/** GET /api/sc/content/schedule — the user's weekly content cadence (day-of-week → type). */
export async function GET() {
  try {
    const userId = await getCurrentUserId()
    const cfg = await getModuleConfig(userId, 'sc-content')
    const schedule = { ...DEFAULT_SCHEDULE, ...((cfg.schedule as Record<string, ContentType>) ?? {}) }
    return NextResponse.json({ schedule })
  } catch {
    return NextResponse.json({ schedule: DEFAULT_SCHEDULE }, { status: 401 })
  }
}

/** PATCH /api/sc/content/schedule — persist the weekly cadence. Body: { schedule: { '0'..'6': type } } */
export async function PATCH(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const { schedule } = await req.json() as { schedule?: Record<string, string> }
    if (!schedule) return NextResponse.json({ error: 'schedule required' }, { status: 400 })

    // Sanitize: only keep valid day keys (0-6) and valid types; reject invalid types with 400
    const clean: Record<string, ContentType> = {}
    for (let d = 0; d < 7; d++) {
      const v = schedule[String(d)]
      if (v !== undefined && !(VALID as string[]).includes(v)) {
        return NextResponse.json(
          { error: `Invalid type "${v}" for day ${d}. Must be one of: ${VALID.join(', ')}` },
          { status: 400 }
        )
      }
      clean[String(d)] = (v && (VALID as string[]).includes(v)) ? v as ContentType : DEFAULT_SCHEDULE[String(d)]!
    }
    await setModuleConfig(userId, 'sc-content', { schedule: clean })
    return NextResponse.json({ schedule: clean })
  } catch {
    return NextResponse.json({ error: 'Failed to save schedule' }, { status: 500 })
  }
}
