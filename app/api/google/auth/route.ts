import { NextResponse } from 'next/server'
import { createOAuth2Client, GOOGLE_SCOPES } from '@/lib/google-client'
import { getCurrentUserId } from '@/lib/auth'

/**
 * Start the Google OAuth flow for the CURRENT user (per-user connections —
 * every client can link their own Calendar/Gmail). The userId rides in the
 * state cookie because the session cookie is sameSite=strict and won't
 * accompany the cross-site redirect back from Google.
 */
export async function GET() {
  let userId: string
  try {
    userId = await getCurrentUserId()
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.json({ error: 'Google OAuth not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI.' }, { status: 503 })
  }

  const nonce = crypto.randomUUID()
  const client = createOAuth2Client()
  const url = client.generateAuthUrl({
    access_type: 'offline',
    scope: GOOGLE_SCOPES,
    prompt: 'consent',
    state: nonce,
  })

  const res = NextResponse.redirect(url)
  res.cookies.set('google_oauth_state', `${nonce}:${userId}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 600,
    path: '/',
  })
  return res
}
