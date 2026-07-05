import { NextResponse } from 'next/server'
import { getCapabilitiesForUser } from '@/lib/capabilities'

/** GET /api/capabilities — the current user's surfaced capability catalog. */
export async function GET() {
  try {
    const capabilities = await getCapabilitiesForUser()
    return NextResponse.json({ capabilities })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
