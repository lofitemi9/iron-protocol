import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { validateSteps } from '@/lib/automations/catalog'

/** PUT /api/automations/[id] — update an automation (name, triggers, steps, enabled) */
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await params

    let body: Record<string, unknown>
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    // Verify ownership
    const existing = await prisma.automation.findFirst({ where: { id, userId } })
    if (!existing) {
      return NextResponse.json({ error: 'Automation not found' }, { status: 404 })
    }

    const updates: Record<string, unknown> = {}

    if (body.name !== undefined) {
      const rawName = typeof body.name === 'string' ? body.name.trim() : ''
      if (!rawName || rawName.length > 60) {
        return NextResponse.json({ error: 'name must be 1–60 characters' }, { status: 400 })
      }
      updates.name = rawName
    }

    if (body.triggers !== undefined) {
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
      updates.triggers = triggers
    }

    if (body.steps !== undefined) {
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

      const stepsResult = validateSteps(body.steps, enabledModuleKeys, isOwner)
      if (!stepsResult.ok) {
        return NextResponse.json({ error: stepsResult.error }, { status: 400 })
      }
      updates.steps = stepsResult.steps as unknown as never
    }

    if (body.enabled !== undefined) {
      updates.enabled = Boolean(body.enabled)
    }

    const updated = await prisma.automation.update({
      where: { id },
      data: updates,
    })

    return NextResponse.json({ automation: updated })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes('Unauthenticated') || msg.includes('Invalid session')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('PUT /api/automations/[id] error:', e)
    return NextResponse.json({ error: 'Failed to update automation' }, { status: 500 })
  }
}

/** DELETE /api/automations/[id] — delete an automation */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getCurrentUserId()
    const { id } = await params

    await prisma.automation.deleteMany({ where: { id, userId } })

    return NextResponse.json({ ok: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    if (msg.includes('Unauthenticated') || msg.includes('Invalid session')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    console.error('DELETE /api/automations/[id] error:', e)
    return NextResponse.json({ error: 'Failed to delete automation' }, { status: 500 })
  }
}
