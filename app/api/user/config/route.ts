import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

const AI_PRESET_NAMES = ['Anima', 'Alfred', 'Aria', 'Atlas', 'Sage', 'Nova', 'Echo', 'Cipher'] as const

/** PATCH /api/user/config — update accent, theme, aiName, businessName */
export async function PATCH(req: Request) {
  try {
    const userId = await getCurrentUserId()
    const body = await req.json()
    const { accentColor, theme, aiName, businessName } = body

    if (aiName !== undefined && !(AI_PRESET_NAMES as readonly string[]).includes(aiName)) {
      return NextResponse.json({ error: 'Invalid AI name' }, { status: 400 })
    }

    // Guard against oversized custom wallpaper data URLs (stored inline in theme JSON).
    const wallpaperUrl = (theme as { wallpaperUrl?: string } | undefined)?.wallpaperUrl
    if (typeof wallpaperUrl === 'string' && wallpaperUrl.length > 1_500_000) {
      return NextResponse.json({ error: 'Background image too large — please use a smaller image.' }, { status: 413 })
    }

    const config = await prisma.userConfig.upsert({
      where: { userId },
      create: {
        userId,
        accentColor: accentColor ?? '#C8A048',
        theme: theme ?? {},
        aiName: aiName ?? 'Anima',
        businessName: businessName ?? '',
      },
      update: {
        ...(accentColor !== undefined && { accentColor }),
        ...(theme !== undefined && { theme }),
        ...(aiName !== undefined && { aiName }),
        ...(businessName !== undefined && { businessName }),
      },
    })

    return NextResponse.json({ ok: true, config })
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}

/** GET /api/user/config — returns this user's theme + persona config */
export async function GET() {
  try {
    const userId = await getCurrentUserId()

    const [config, user, modules] = await Promise.all([
      prisma.userConfig.findUnique({ where: { userId } }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true, slug: true },
      }),
      prisma.userModule.findMany({
        where: { userId, enabled: true },
        select: { moduleKey: true },
      }),
    ])

    const templateId = modules.some((m) => m.moduleKey.startsWith('sc-'))
      ? 'shoks_capital'
      : 'iron_protocol'

    return NextResponse.json({
      aiName: config?.aiName ?? 'Anima',
      accentColor: config?.accentColor ?? '#C8A048',
      businessName: config?.businessName ?? '',
      theme: config?.theme ?? {},
      role: config?.role ?? 'client',
      templateId,
      name: user?.name ?? 'Gentleman',
      email: user?.email ?? '',
      slug: user?.slug ?? '',
    })
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}
