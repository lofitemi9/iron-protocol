'use client'

// Client-side web-push subscription, shared by Settings and the first-run
// permissions primer. Requires a user gesture (Notification.requestPermission).
export type PushSubscribeResult = 'subscribed' | 'denied' | 'unsupported' | 'error'

export async function subscribeToPush(): Promise<PushSubscribeResult> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported'
  }
  try {
    const perm = await Notification.requestPermission()
    if (perm !== 'granted') return 'denied'
    const reg = await navigator.serviceWorker.ready
    const keyRes = await fetch('/api/alfred/subscribe')
    if (!keyRes.ok) return 'error'
    const { publicKey } = await keyRes.json()
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    })
    const saveRes = await fetch('/api/alfred/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sub.toJSON()),
    })
    return saveRes.ok ? 'subscribed' : 'error'
  } catch {
    return 'error'
  }
}
