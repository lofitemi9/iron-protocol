import { redirect } from 'next/navigation'

// Analytics merged into the Today dashboard (client request, 2026-06-11).
// The /api/sc/analytics route still serves the Business Health section there.
export default function ScAnalyticsRedirect() {
  redirect('/sc/today')
}
