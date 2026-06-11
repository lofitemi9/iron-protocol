import { requireModule } from '@/lib/module-guard'

export default async function JournalLayout({ children }: { children: React.ReactNode }) {
  await requireModule('journal')
  return <>{children}</>
}
