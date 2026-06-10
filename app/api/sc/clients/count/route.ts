import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'
import { SIGNED_STATUS } from '@/lib/sc/client-status'

/** GET /api/sc/clients/count — signed client count for stat card */
export async function GET() {
  try {
    const userId = await getCurrentUserId()
    const count = await prisma.crmContact.count({
      where: { userId, status: SIGNED_STATUS },
    })
    return NextResponse.json({ count })
  } catch {
    return NextResponse.json({ count: 0 })
  }
}
