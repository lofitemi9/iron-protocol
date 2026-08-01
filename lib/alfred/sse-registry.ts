/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
/**
 * Global SSE client registry — module-level map persists across requests in the same process.
 * Works reliably on Railway (single long-running Node.js process).
 *
 * TENANT ISOLATION: every connection is registered with its authenticated userId and
 * events are delivered ONLY to that user's connections. There is deliberately no
 * broadcast-to-all — an unscoped broadcast once spoke the owner's personal nudge
 * through a client tenant's assistant.
 */

type SseController = ReadableStreamDefaultController<Uint8Array>
type SseClient = { ctrl: SseController; userId: string }

declare global {
  // eslint-disable-next-line no-var
  var __sseclients: Map<string, SseClient> | undefined
}

// Use a global to survive Hot Module Replacement in dev
if (!global.__sseclients) {
  global.__sseclients = new Map<string, SseClient>()
}
const clients = global.__sseclients

export function registerClient(id: string, ctrl: SseController, userId: string) {
  clients.set(id, { ctrl, userId })
}

export function unregisterClient(id: string) {
  clients.delete(id)
}

/** Whether the given user has at least one live SSE connection. */
export function hasClientsFor(userId: string): boolean {
  for (const c of clients.values()) if (c.userId === userId) return true
  return false
}

/** Deliver an event to ONE user's connections only. */
export function sendEventToUser(userId: string, payload: Record<string, unknown>) {
  const data  = `data: ${JSON.stringify(payload)}\n\n`
  const bytes = new TextEncoder().encode(data)
  const dead: string[] = []

  for (const [id, client] of clients) {
    if (client.userId !== userId) continue
    try {
      client.ctrl.enqueue(bytes)
    } catch {
      dead.push(id)
    }
  }
  for (const id of dead) clients.delete(id)
}
