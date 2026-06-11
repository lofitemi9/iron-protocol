import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { provisionUserFromTemplate, TEMPLATES } from '@/lib/templates'

/**
 * POST /api/admin/create-client
 * Provisions a new client from a template in one call.
 * Guarded by ADMIN_SECRET env var (Bearer token).
 *
 * Body: { email, password, slug, name, templateId, businessName? }
 * Returns: { ok, userId, modules, habitsSeeded, goalsSeeded }
 */
export async function POST(req: Request) {
  const authHeader = req.headers.get('authorization') ?? ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!token || token !== process.env.ADMIN_SECRET) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { email, password, slug, name, templateId, businessName, voiceLimitMonthly, textLimitMonthly } = body as Record<string, unknown>

  if (!email || !password || !slug || !name || !templateId) {
    return NextResponse.json(
      { error: 'Required fields: email, password, slug, name, templateId' },
      { status: 400 }
    )
  }

  if (!TEMPLATES[templateId as string]) {
    return NextResponse.json(
      { error: `Unknown templateId. Available: ${Object.keys(TEMPLATES).join(', ')}` },
      { status: 400 }
    )
  }

  if (!/^[a-z0-9_-]{2,32}$/.test(slug as string)) {
    return NextResponse.json(
      { error: 'slug must be 2-32 chars, lowercase alphanumeric / underscore / dash' },
      { status: 400 }
    )
  }

  if ((password as string).length < 12) {
    return NextResponse.json({ error: 'password must be at least 12 characters' }, { status: 400 })
  }

  if (voiceLimitMonthly !== undefined) {
    const v = Number(voiceLimitMonthly)
    if (!Number.isInteger(v) || v < 1 || v > 100000) {
      return NextResponse.json({ error: 'voiceLimitMonthly must be an integer between 1 and 100000' }, { status: 400 })
    }
  }

  if (textLimitMonthly !== undefined) {
    const v = Number(textLimitMonthly)
    if (!Number.isInteger(v) || v < 1 || v > 100000) {
      return NextResponse.json({ error: 'textLimitMonthly must be an integer between 1 and 100000' }, { status: 400 })
    }
  }

  try {
    const passwordHash = await bcrypt.hash(password as string, 12)
    const result = await provisionUserFromTemplate({
      email: email as string,
      passwordHash,
      slug: slug as string,
      name: name as string,
      templateId: templateId as string,
      configOverrides: businessName ? { businessName: businessName as string } : undefined,
      limits: {
        ...(voiceLimitMonthly !== undefined ? { voiceLimitMonthly: Number(voiceLimitMonthly) } : {}),
        ...(textLimitMonthly !== undefined ? { textLimitMonthly: Number(textLimitMonthly) } : {}),
      },
    })
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    // Unique constraint — email or slug already taken
    if (msg.includes('Unique constraint') || msg.includes('unique')) {
      return NextResponse.json({ error: 'Email or slug already in use' }, { status: 409 })
    }
    console.error('create-client error:', e)
    return NextResponse.json({ error: 'Provisioning failed' }, { status: 500 })
  }
}
