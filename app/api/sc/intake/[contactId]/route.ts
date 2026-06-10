import { NextResponse } from 'next/server'
import type { Prisma } from '@/app/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { computeIntakeSnapshot } from '@/lib/sc/intake-snapshot'

type Params = { params: Promise<{ contactId: string }> }

const MAX_BODY_BYTES = 200 * 1024 // 200 KB

/** GET /api/sc/intake/[contactId]
 *  Returns the most recent ScIntake for this contact (or null — always 200). */
export async function GET(_req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { contactId } = await params

    const intake = await prisma.scIntake.findFirst({
      where: { userId, contactId },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({ intake })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}

/** PATCH /api/sc/intake/[contactId]
 *  Update sections (with server-side snapshot recompute) and/or advisorNotes. */
export async function PATCH(req: Request, { params }: Params) {
  try {
    const userId = await getCurrentUserId()
    const { contactId } = await params

    // ── Size guard ─────────────────────────────────────────────────────────
    const raw = await req.text()
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request body too large (max 200 KB)' }, { status: 413 })
    }

    let body: { sections?: unknown; advisorNotes?: string }
    try {
      body = JSON.parse(raw) as { sections?: unknown; advisorNotes?: string }
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    // ── Validate sections if provided ──────────────────────────────────────
    if (body.sections !== undefined) {
      if (
        typeof body.sections !== 'object' ||
        body.sections === null ||
        Array.isArray(body.sections)
      ) {
        return NextResponse.json(
          { error: 'sections must be a plain object' },
          { status: 400 },
        )
      }
    }

    // ── Fetch the latest intake for this contact ───────────────────────────
    const existing = await prisma.scIntake.findFirst({
      where: { userId, contactId },
      orderBy: { createdAt: 'desc' },
    })
    if (!existing) {
      return NextResponse.json({ error: 'No intake on file' }, { status: 404 })
    }

    // ── Build update data ──────────────────────────────────────────────────
    const updateData: Prisma.ScIntakeUpdateInput = {}

    if (body.sections !== undefined) {
      // Merge incoming sections on top of persisted sections so partial updates
      // (e.g. only advisorAssessment) don't wipe unrelated sections.
      const persisted =
        existing.sections &&
        typeof existing.sections === 'object' &&
        !Array.isArray(existing.sections)
          ? (existing.sections as Record<string, unknown>)
          : {}

      const merged: Record<string, unknown> = {
        ...persisted,
        ...(body.sections as Record<string, unknown>),
      }

      // Recompute derived fields server-side
      const snap = computeIntakeSnapshot(merged)

      merged.snapshot = snap
      merged.expenses = {
        ...((merged.expenses as Record<string, unknown>) ?? {}),
        total: snap.monthlyExpenses,
      }

      if (merged.income && typeof merged.income === 'object' && !Array.isArray(merged.income)) {
        merged.income = {
          ...(merged.income as Record<string, unknown>),
          monthly: snap.monthlyIncome,
        }
      }

      updateData.sections = merged as Prisma.InputJsonValue
    }

    if (body.advisorNotes !== undefined) {
      updateData.advisorNotes = body.advisorNotes ?? null
    }

    const intake = await prisma.scIntake.update({
      where: { id: existing.id },
      data: updateData,
    })

    return NextResponse.json({ intake })
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
}
