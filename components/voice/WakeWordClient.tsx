'use client'

// This wrapper exists solely to allow ssr:false dynamic loading of
// WakeWordIndicator from a Server Component (layout.tsx). next/dynamic
// with ssr:false is only permitted inside Client Components.
import dynamic from 'next/dynamic'

const WakeWordIndicator = dynamic(() => import('./WakeWordIndicator'), { ssr: false })

export default function WakeWordClient() {
  return <WakeWordIndicator />
}
