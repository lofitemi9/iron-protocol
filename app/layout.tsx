import type { Metadata, Viewport } from 'next'
import { Barlow, Barlow_Condensed, Geist_Mono, Bebas_Neue, Orbitron, Rajdhani, Cormorant_Garamond } from 'next/font/google'
import './globals.css'
import UserThemeApplicator from '@/components/providers/UserThemeApplicator'
import TopNav from '@/components/layout/TopNav'
import SideNav from '@/components/layout/SideNav'
import MobileNav from '@/components/layout/MobileNav'
import VoiceLogger from '@/components/voice/VoiceLogger'
import WakeWordClient from '@/components/voice/WakeWordClient'
import StickyNotes from '@/components/StickyNotes'
import BackgroundVideo from '@/components/BackgroundVideo'
import PullToRefresh from '@/components/PullToRefresh'
import AlfredRefreshListener from '@/components/AlfredRefreshListener'
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister'
import { ToastProvider } from '@/components/ui/Toast'
import CommandPalette from '@/components/layout/CommandPalette'
import PermissionsPrimer from '@/components/PermissionsPrimer'
import GuidedTour from '@/components/tutorial/GuidedTour'

const barlow = Barlow({
  variable: '--font-barlow',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  display: 'swap',
})
const barlowCondensed = Barlow_Condensed({
  variable: '--font-barlow-condensed',
  subsets: ['latin'],
  weight: ['400', '600', '700', '800'],
  style: ['normal', 'italic'],
  display: 'swap',
})
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] })
const bebasNeue = Bebas_Neue({ variable: '--font-bebas', subsets: ['latin'], weight: '400', display: 'swap' })
// SC interface theme pack fonts (quantum / heritage)
const orbitron = Orbitron({ variable: '--font-orbitron', subsets: ['latin'], weight: ['500', '700'], display: 'swap' })
const rajdhani = Rajdhani({ variable: '--font-rajdhani', subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap' })
const cormorant = Cormorant_Garamond({ variable: '--font-cormorant', subsets: ['latin'], weight: ['500', '600', '700'], style: ['normal', 'italic'], display: 'swap' })

export const metadata: Metadata = {
  title: 'manifest.',
  description: 'A personal operating system for rebuilding discipline, health, finances, and focus.',
  // manifest is linked manually below with crossOrigin="use-credentials" so the
  // auth cookie rides along and /manifest.webmanifest can brand per tenant
}

export const viewport: Viewport = {
  themeColor: '#080102',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${barlow.variable} ${barlowCondensed.variable} ${geistMono.variable} ${bebasNeue.variable} ${orbitron.variable} ${rajdhani.variable} ${cormorant.variable} h-full`}>
      <body className="min-h-full flex flex-col overflow-x-hidden">
       {/* React hoists this to <head>; use-credentials sends the auth cookie with the manifest fetch */}
       <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
       <ToastProvider>

        {/* ── User theme applicator (reads config, sets CSS vars + body attrs) ── */}
        <UserThemeApplicator />

        {/* ── Cinematic background video ── */}
        <BackgroundVideo />

        {/* ── Deep navy overlay ── */}
        <div className="overlay-bg fixed inset-0" style={{ zIndex: 1 }} />

        {/* ── Gotham fog layers ── */}
        <div className="anima-fog-layer fixed pointer-events-none" style={{ zIndex: 2,
          bottom: 0, left: '-10%', width: '70%', height: '45%',
          background: 'radial-gradient(ellipse at 40% 80%, rgba(80,120,200,0.04) 0%, rgba(40,60,120,0.06) 40%, transparent 70%)',
          filter: 'blur(40px)',
        }} />
        <div className="anima-fog-layer fixed pointer-events-none" style={{ zIndex: 2,
          top: '20%', right: '-5%', width: '55%', height: '60%',
          background: 'radial-gradient(ellipse at 60% 40%, rgba(0,0,0,0.5) 0%, transparent 65%)',
          filter: 'blur(30px)',
        }} />
        <div className="anima-fog-layer fixed pointer-events-none" style={{ zIndex: 2,
          bottom: '-5%', right: '10%', width: '60%', height: '40%',
          background: 'radial-gradient(ellipse at 50% 90%, rgba(80,120,200,0.03) 0%, rgba(40,60,120,0.05) 45%, transparent 70%)',
          filter: 'blur(50px)',
        }} />

        {/* ── Hard bottom fog strip (city street mist) ── */}
        <div className="anima-dark-fx fixed bottom-0 left-0 right-0 pointer-events-none" style={{ zIndex: 2,
          height: '180px',
          background: 'linear-gradient(to top, rgba(5,8,16,0.85) 0%, rgba(5,8,16,0.4) 50%, transparent 100%)',
        }} />

        {/* ── Cold vignette ── */}
        <div className="anima-dark-fx fixed inset-0 pointer-events-none" style={{ zIndex: 2,
          background: 'radial-gradient(ellipse at 50% 50%, transparent 50%, rgba(80,120,200,0.02) 75%, rgba(0,0,0,0.60) 100%)',
        }} />

        {/* ── Top header ── */}
        <TopNav />

        {/* ── Sidebar (desktop) ── */}
        <SideNav />

        {/* ── Main content ── */}
        <main className="flex-1 flex flex-col min-h-screen overflow-y-auto relative pt-12 md:pl-14" style={{ zIndex: 10 }}>
          <div className="flex-1 px-5 py-6 md:px-8 md:py-8 pb-48 md:pb-10 max-w-[1360px] w-full mx-auto">
            {children}
          </div>
        </main>

        <MobileNav />
        <VoiceLogger />
        <WakeWordClient />
        <StickyNotes />
        <PullToRefresh />
        <AlfredRefreshListener />
        <ServiceWorkerRegister />
        <CommandPalette />
        <PermissionsPrimer />
        <GuidedTour />
       </ToastProvider>
      </body>
    </html>
  )
}
