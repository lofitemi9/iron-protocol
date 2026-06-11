import { requireModule } from '@/lib/module-guard'

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  await requireModule('finance')
  return <>{children}</>
}
