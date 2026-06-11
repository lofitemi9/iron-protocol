import { requireModule } from '@/lib/module-guard'

export default async function WellnessLayout({ children }: { children: React.ReactNode }) {
  await requireModule('wellness')
  return <>{children}</>
}
