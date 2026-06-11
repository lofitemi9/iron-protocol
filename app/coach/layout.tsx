import { requireModule } from '@/lib/module-guard'

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
  await requireModule('coach')
  return <>{children}</>
}
