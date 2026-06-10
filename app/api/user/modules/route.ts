import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { MODULE_BY_KEY } from '@/lib/user-modules'

/** GET /api/user/modules — returns this user's enabled modules in order */
export async function GET() {
  try {
    const userId = await getCurrentUserId()

    const rows = await prisma.userModule.findMany({
      where: { userId, enabled: true },
      orderBy: { sortOrder: 'asc' },
    })

    const modules = rows
      .map(r => ({ ...MODULE_BY_KEY[r.moduleKey], sortOrder: r.sortOrder, config: r.config }))
      .filter(Boolean)

    return NextResponse.json({ modules })
  } catch {
    return NextResponse.json({ modules: [] }, { status: 401 })
  }
}
