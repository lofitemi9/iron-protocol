import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { catalogForUser, pagesForUser, toolsForUser } from '@/lib/automations/catalog'

/** GET /api/automations/catalog — returns catalog entries + navigable pages for this user */
export async function GET() {
  try {
    const userId = await getCurrentUserId()

    const [userModules, userConfig, pushDevices] = await Promise.all([
      prisma.userModule.findMany({
        where: { userId, enabled: true },
        select: { moduleKey: true },
      }),
      prisma.userConfig.findUnique({
        where: { userId },
        select: { role: true },
      }),
      prisma.pushSubscription.count({ where: { userId } }),
    ])

    const enabledModuleKeys = userModules.map(m => m.moduleKey)
    const isOwner = userConfig?.role === 'owner'

    const catalog = catalogForUser(enabledModuleKeys, isOwner)
    const pages = pagesForUser(enabledModuleKeys)
    const tools = toolsForUser(enabledModuleKeys, isOwner)

    return NextResponse.json({ catalog, pages, tools, pushDevices })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes('Unauthenticated') || msg.includes('Invalid session')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('GET /api/automations/catalog error:', e)
    return NextResponse.json({ error: 'Failed to load catalog' }, { status: 500 })
  }
}
