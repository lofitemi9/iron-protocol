import { requireModule } from '@/lib/module-guard'

export default async function DopamineLayout({ children }: { children: React.ReactNode }) {
  await requireModule('dopamine')
  return <>{children}</>
}
