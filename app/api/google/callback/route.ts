import { NextRequest, NextResponse } from 'next/server'
import { createOAuth2Client, saveGoogleToken } from '@/lib/google-client'

function appUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || 'http://localhost:3000'
  return `${base}${path}`
}

/**
 * The session cookie is sameSite=strict, so it is withheld on EVERY hop of a
 * redirect chain that began cross-site (accounts.google.com → callback →
 * /settings) — a server-side 302 to /settings would hit the auth middleware
 * cookieless and bounce the user to /login. Returning a page on our origin
 * that navigates client-side makes the next request same-site, so the
 * session cookie flows and the user lands back in Settings logged in.
 */
function htmlBounce(path: string, message: string): NextResponse {
  const target = appUrl(path)
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Manifest</title>
<meta http-equiv="refresh" content="0;url=${target}">
<style>body{background:#060914;color:#C9A84C;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}p{font-size:14px;letter-spacing:0.04em}</style>
</head><body><p>${message}</p>
<script>window.location.replace(${JSON.stringify(target)})</script>
</body></html>`
  return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code')
  const error = req.nextUrl.searchParams.get('error')
  const state = req.nextUrl.searchParams.get('state')

  if (error) {
    return htmlBounce('/settings?google=error&reason=' + encodeURIComponent(error), 'Google connection failed — returning to Settings…')
  }
  if (!code) {
    return htmlBounce('/settings?google=error&reason=no_code', 'Google connection failed — returning to Settings…')
  }

  // CSRF check + user resolution: the state cookie holds `${nonce}:${userId}`,
  // set by /api/google/auth while the user's session was present. The session
  // cookie itself is sameSite=strict and absent on this cross-site redirect.
  const stateCookie = req.cookies.get('google_oauth_state')?.value ?? ''
  const sep = stateCookie.indexOf(':')
  const expectedNonce = sep === -1 ? stateCookie : stateCookie.slice(0, sep)
  const userId = sep === -1 ? '' : stateCookie.slice(sep + 1)
  if (!expectedNonce || state !== expectedNonce || !userId) {
    console.warn('[Google OAuth] CSRF check failed — state mismatch')
    return htmlBounce('/settings?google=error&reason=csrf', 'Google connection failed — returning to Settings…')
  }

  try {
    const client = createOAuth2Client()
    const { tokens } = await client.getToken(code)
    await saveGoogleToken(userId, tokens)

    const successRes = htmlBounce('/settings?google=connected', 'Google connected — returning to Settings…')
    successRes.cookies.delete('google_oauth_state')
    return successRes
  } catch (e) {
    console.error('Google OAuth callback error:', e)
    return htmlBounce('/settings?google=error&reason=token_exchange', 'Google connection failed — returning to Settings…')
  }
}
