'use client'

import { useEffect } from 'react'

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return

    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then(reg => {
        console.log('[SW] registered:', reg.scope)

        // Listen for push messages forwarded from the service worker click handler
        navigator.serviceWorker.addEventListener('message', (event) => {
          if (event.data?.type === 'alfred:proactive') {
            window.dispatchEvent(new CustomEvent('alfred:proactive', { detail: event.data }))
          }
        })
      })
      .catch(err => console.warn('[SW] registration failed:', err))
  }, [])

  return null
}
