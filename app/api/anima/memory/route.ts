import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { AnimaMemoryBackend } from '@/lib/anima/memory-backend'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

export async function GET() {
  const userId = await uid()
  const files = await prisma.memoryFile.findMany({
    where: { userId },
    orderBy: { path: 'asc' },
    select: { id: true, path: true, content: true, version: true, createdAt: true, updatedAt: true },
  })
  return NextResponse.json(files)
}

export async function POST(req: Request) {
  const userId = await uid()
  const body = await req.json() as { command: string; path: string; [key: string]: unknown }
  if (!body.command || !body.path) {
    return NextResponse.json({ error: 'command and path required' }, { status: 400 })
  }
  const backend = new AnimaMemoryBackend(userId)
  const result = await backend.handle(body as Record<string, unknown>)
  return NextResponse.json({ result })
}
