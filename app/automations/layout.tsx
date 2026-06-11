import { requireModule } from '@/lib/module-guard'

export default async function AutomationsLayout({ children }: { children: React.ReactNode }) {
  await requireModule('automations')
  return <>{children}</>
}
