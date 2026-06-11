import { requireModulePrefix } from '@/lib/module-guard'

export default async function ScLayout({ children }: { children: React.ReactNode }) {
  await requireModulePrefix('sc-')
  return <>{children}</>
}
