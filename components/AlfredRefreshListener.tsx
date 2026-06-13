'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function AlfredRefreshListener() {
  const router = useRouter()
  useEffect(() => {
    const handler = () => router.refresh()
    window.addEventListener('alfred:action', handler)
    return () => window.removeEventListener('alfred:action', handler)
  }, [router])
  return null
}
