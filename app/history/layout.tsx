import { requireModule } from '@/lib/module-guard'

export default async function HistoryLayout({ children }: { children: React.ReactNode }) {
  await requireModule('history')
  return <>{children}</>
}
