import { requireModule } from '@/lib/module-guard'

export default async function ClassNotesLayout({ children }: { children: React.ReactNode }) {
  await requireModule('class-notes')
  return <>{children}</>
}
