import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

// Per-tenant PWA manifest. The <link rel="manifest"> in the root layout uses
// crossOrigin="use-credentials" so the auth cookie arrives here and each user
// installs an app branded with THEIR business name and assistant — not the
// founder's. Falls back to the default branding when logged out.
export async function GET() {
  let name = 'manifest. — iron protocol'
  let aiName = 'Anima'
  let themeColor = '#080102'

  try {
    const userId = await getCurrentUserId()
    const cfg = await prisma.userConfig.findUnique({
      where: { userId },
      select: { businessName: true, aiName: true },
    })
    if (cfg) {
      const business = (cfg.businessName || 'iron protocol').toLowerCase()
      name = `manifest. — ${business}`
      if (cfg.aiName) aiName = cfg.aiName
    }
  } catch {
    // logged out — default branding
  }

  const manifest = {
    name,
    short_name: 'manifest.',
    description: 'A personal operating system — discipline, business, finances, and focus.',
    start_url: '/',
    display: 'standalone',
    background_color: '#080102',
    theme_color: themeColor,
    orientation: 'portrait-primary',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
    shortcuts: [
      {
        name: `${aiName} Voice`,
        short_name: aiName,
        description: `Open the ${aiName} voice interface`,
        url: '/',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
      },
    ],
  }

  return NextResponse.json(manifest, {
    headers: {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'no-store',
    },
  })
}
