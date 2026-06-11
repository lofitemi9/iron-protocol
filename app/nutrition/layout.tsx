import { requireModule } from '@/lib/module-guard'

export default async function NutritionLayout({ children }: { children: React.ReactNode }) {
  await requireModule('nutrition')
  return <>{children}</>
}
