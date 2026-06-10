import { prisma } from '@/lib/prisma'
import type { Prisma } from '@/app/generated/prisma/client'

/**
 * Per-user, per-module settings stored in UserModule.config (Json).
 * This is the mechanism for "template everything" — each module can carry its
 * own config blob per user (e.g. sc-content's weekly schedule, finance currency).
 */
export type ModuleConfig = Record<string, unknown>

export async function getModuleConfig(userId: string, moduleKey: string): Promise<ModuleConfig> {
  const row = await prisma.userModule.findUnique({
    where: { userId_moduleKey: { userId, moduleKey } },
    select: { config: true },
  })
  return (row?.config as ModuleConfig | null) ?? {}
}

/** Shallow-merge `patch` into the module's existing config and persist. Returns the merged config. */
export async function setModuleConfig(userId: string, moduleKey: string, patch: ModuleConfig): Promise<ModuleConfig> {
  const current = await getModuleConfig(userId, moduleKey)
  const merged = { ...current, ...patch }
  await prisma.userModule.update({
    where: { userId_moduleKey: { userId, moduleKey } },
    data: { config: merged as Prisma.InputJsonValue },
  })
  return merged
}
