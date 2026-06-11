import { requireModule } from '@/lib/module-guard'

export default async function ScNewsLayout({ children }: { children: React.ReactNode }) {
  await requireModule('sc-news')
  return <>{children}</>
}
