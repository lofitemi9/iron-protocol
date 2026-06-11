import { requireModule } from '@/lib/module-guard'

export default async function BraindumpLayout({ children }: { children: React.ReactNode }) {
  await requireModule('braindump')
  return <>{children}</>
}
