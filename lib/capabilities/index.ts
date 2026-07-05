import { getEnabledModuleKeys } from '@/lib/module-guard'
import { getCurrentUserWithRole } from '@/lib/authz'
import { ALFRED_TOOLS, filterToolsForUser } from '@/lib/alfred-tools'
import { resolveCapabilities, type Capability } from './meta'
import { validateRenderBlock, type RenderBlock } from './render-blocks'

/** Capabilities available to the current request's user (module- + role-gated). */
export async function getCapabilitiesForUser(): Promise<Capability[]> {
  const [{ role }, keys] = await Promise.all([getCurrentUserWithRole(), getEnabledModuleKeys()])
  const isOwner = role === 'owner'
  const tools = filterToolsForUser(ALFRED_TOOLS as { name: string }[], [...keys], isOwner)
  return resolveCapabilities(tools)
}

/** Pull validated RenderBlocks out of the model's `render` tool calls. */
export function collectRenderBlocks(
  toolRuns: { name: string; input: Record<string, unknown> }[],
): RenderBlock[] {
  const blocks: RenderBlock[] = []
  for (const run of toolRuns) {
    if (run.name !== 'render') continue
    const b = validateRenderBlock(run.input)
    if (b) blocks.push(b)
  }
  return blocks
}

/** Appended to the assistant's system prompt so it uses render + describes itself. */
export const RENDER_GUIDANCE = `
DISPLAY & DISCOVERABILITY:
- When your answer is data that is clearer shown than described — a list of items, a set of key numbers, or a draft message for approval — call the "render" tool IN ADDITION to your short spoken reply. Prefer render over dumping a long list as text.
  - Use type "table" for lists/records (set columns + rows).
  - Use type "stat_cards" for a few key numbers (label + value, optional delta).
  - Use type "draft" for a message/text the user will approve or send (set body).
- Keep your spoken/written reply short when you render — the block carries the detail.
- If the user asks what you can do, or seems unsure, briefly list a few concrete things you can do for THEM based on the tools available to you, and give one example prompt each.
`
