import { requireModule } from '@/lib/module-guard'

export default async function ScMeetingsLayout({ children }: { children: React.ReactNode }) {
  await requireModule('sc-meetings')
  return <>{children}</>
}
