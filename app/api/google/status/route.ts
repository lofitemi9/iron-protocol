import { NextResponse } from 'next/server'
import { google } from 'googleapis'
import { getAuthenticatedClient, isGoogleConnected, deleteGoogleToken } from '@/lib/google-client'
import { getCurrentUserId } from '@/lib/auth'

/** Per-user Google connection status — every client manages their own link. */
export async function GET() {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return NextResponse.json({ connected: false, reason: 'not_configured' })
    }

    if (!(await isGoogleConnected(userId))) {
      return NextResponse.json({ connected: false, reason: 'no_token' })
    }

    const client = await getAuthenticatedClient(userId)
    if (!client) return NextResponse.json({ connected: false, reason: 'auth_failed' })

    const oauth2 = google.oauth2({ version: 'v2', auth: client })
    const info = await oauth2.userinfo.get()
    return NextResponse.json({
      connected: true,
      email: info.data.email,
    })
  } catch (e) {
    console.error('Google status error:', e)
    return NextResponse.json({ connected: false, reason: 'error' })
  }
}

export async function DELETE() {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await deleteGoogleToken(userId)
  return NextResponse.json({ disconnected: true })
}
