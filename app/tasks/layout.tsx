import { requireModule } from '@/lib/module-guard'

export default async function TasksLayout({ children }: { children: React.ReactNode }) {
  await requireModule('tasks')
  return <>{children}</>
}
