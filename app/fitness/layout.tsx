import { requireModule } from '@/lib/module-guard'

export default async function FitnessLayout({ children }: { children: React.ReactNode }) {
  await requireModule('fitness')
  return <>{children}</>
}
