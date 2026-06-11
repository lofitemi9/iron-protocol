import { requireModulePrefix } from '@/lib/module-guard'

export default async function AnimaLayout({ children }: { children: React.ReactNode }) {
  await requireModulePrefix('anima-')
  return <>{children}</>
}
