import { requireModule } from '@/lib/module-guard'

export default async function FounderLayout({ children }: { children: React.ReactNode }) {
  await requireModule('founder')
  return <>{children}</>
}
