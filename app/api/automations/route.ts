import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { validateSteps } from '@/lib/automations/catalog'

const MAX_AUTOMATIONS = 20

/** GET /api/automations — list current user's automations */
export async function GET() {
  try {
    const userId = await getCurrentUserId()

    const automations = await prisma.automation.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    })

    return NextResponse.json({ automations })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes('Unauthenticated') || msg.includes('Invalid session')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('GET /api/automations error:', e)
    return NextResponse.json({ error: 'Failed to load automations' }, { status: 500 })
  }
}

/** POST /api/automations — create a new automation */
export async function POST(req: Request) {
  try {
    const userId = await getCurrentUserId()

    let body: Record<string, unknown>
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    // Validate name
    const rawName = typeof body.name === 'string' ? body.name.trim() : ''
    if (!rawName || rawName.length > 60) {
      return NextResponse.json({ error: 'name is required and must be 1–60 characters' }, { status: 400 })
    }

    // Validate triggers
    if (!Array.isArray(body.triggers) || body.triggers.length < 1 || body.triggers.length > 5) {
      return NextResponse.json({ error: 'triggers must be an array of 1–5 phrases' }, { status: 400 })
    }
    const triggers: string[] = []
    for (const t of body.triggers) {
      if (typeof t !== 'string') {
        return NextResponse.json({ error: 'each trigger must be a string' }, { status: 400 })
      }
      const trimmed = t.trim()
      if (trimmed.length < 4 || trimmed.length > 80) {
        return NextResponse.json({ error: 'each trigger must be 4–80 characters' }, { status: 400 })
      }
      triggers.push(trimmed)
    }

    // Load user's enabled modules for steps validation
    const userModules = await prisma.userModule.findMany({
      where: { userId, enabled: true },
      select: { moduleKey: true },
    })
    const userConfig = await prisma.userConfig.findUnique({
      where: { userId },
      select: { role: true },
    })
    const enabledModuleKeys = userModules.map(m => m.moduleKey)
    const isOwner = userConfig?.role === 'owner'

    // Validate steps
    const stepsResult = validateSteps(body.steps, enabledModuleKeys, isOwner)
    if (!stepsResult.ok) {
      return NextResponse.json({ error: stepsResult.error }, { status: 400 })
    }

    // Cap at 20 automations per user
    const count = await prisma.automation.count({ where: { userId } })
    if (count >= MAX_AUTOMATIONS) {
      return NextResponse.json(
        { error: `Maximum of ${MAX_AUTOMATIONS} automations per account` },
        { status: 400 }
      )
    }

    const automation = await prisma.automation.create({
      data: {
        userId,
        name: rawName,
        triggers,
        steps: stepsResult.steps as unknown as never,
        enabled: true,
      },
    })

    return NextResponse.json({ automation }, { status: 201 })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes('Unauthenticated') || msg.includes('Invalid session')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('POST /api/automations error:', e)
    return NextResponse.json({ error: 'Failed to create automation' }, { status: 500 })
  }
}
