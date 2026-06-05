import { NextResponse } from 'next/server'
import { initMemoryContext } from '@/lib/anima/memory-init'
import { getCurrentUserId } from '@/lib/auth'
import { ANIMA_USER_ID } from '@/lib/prisma'

async function uid() {
  try { return await getCurrentUserId() } catch { return ANIMA_USER_ID }
}

export async function POST() {
  const userId = await uid()
  const result = await initMemoryContext(userId)
  return NextResponse.json(result)
}
