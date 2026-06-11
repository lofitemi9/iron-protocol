import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

export async function getCurrentUserWithRole(): Promise<{ userId: string; role: string }> {
  const userId = await getCurrentUserId()
  const cfg = await prisma.userConfig.findUnique({ where: { userId }, select: { role: true } })
  return { userId, role: cfg?.role ?? 'client' }
}

export async function requireOwner(): Promise<string> {
  const { userId, role } = await getCurrentUserWithRole()
  if (role !== 'owner') {
    const e = new Error('Owner only')
    e.name = 'OwnerOnlyError'
    throw e
  }
  return userId
}
