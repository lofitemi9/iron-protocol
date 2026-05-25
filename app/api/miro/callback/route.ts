import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

function appUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || 'http://localhost:3000'
  return `${base}${path}`
}

// Client-side bounce: the strict session cookie is withheld on every hop of a
// cross-site redirect chain (miro.com → callback → /settings), so a server 302
// would land on /login. A same-origin page navigating via JS is same-site.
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

  if (error) return htmlBounce('/settings?miro=error&reason=' + encodeURIComponent(error), 'Miro connection failed — returning to Settings…')
  if (!code) return htmlBounce('/settings?miro=error&reason=no_code', 'Miro connection failed — returning to Settings…')

  // Verify CSRF state nonce
  const expectedState = req.cookies.get('miro_oauth_state')?.value
  if (!expectedState || state !== expectedState) {
    console.warn('[Miro OAuth] CSRF check failed — state mismatch')
    return htmlBounce('/settings?miro=error&reason=csrf', 'Miro connection failed — returning to Settings…')
  }

  try {
    const tokenRes = await fetch('https://api.miro.com/v1/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: process.env.MIRO_CLIENT_ID!,
        client_secret: process.env.MIRO_CLIENT_SECRET!,
        code,
        redirect_uri: process.env.MIRO_REDIRECT_URI!,
      }),
    })

    if (!tokenRes.ok) {
      const errText = await tokenRes.text()
      console.error('Miro token exchange HTTP error:', tokenRes.status, errText)
      throw new Error('Token exchange failed')
    }

    const raw = await tokenRes.json()
    console.log('Miro token response keys:', Object.keys(raw), '| expires_in:', raw.expires_in, '| has access_token:', !!raw.access_token)

    const data = raw as {
      access_token: string
      refresh_token?: string
      expires_in: number
      user_id?: string
      team_id?: string
    }

    await prisma.miroToken.upsert({
      where: { id: 'miro_token_primary' },
      update: {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || '',
        expiresAt: new Date(Date.now() + (data.expires_in || 5184000) * 1000),
        miroUserId: data.user_id || '',
        teamId: data.team_id || '',
      },
      create: {
        id: 'miro_token_primary',
        accessToken: data.access_token,
        refreshToken: data.refresh_token || '',
        expiresAt: new Date(Date.now() + (data.expires_in || 5184000) * 1000),
        miroUserId: data.user_id || '',
        teamId: data.team_id || '',
      },
    })

    console.log('Miro token stored successfully')
    const successRes = htmlBounce('/settings?miro=connected', 'Miro connected — returning to Settings…')
    successRes.cookies.delete('miro_oauth_state')
    return successRes
  } catch (e) {
    console.error('Miro OAuth callback error:', e)
    return htmlBounce('/settings?miro=error&reason=token_exchange', 'Miro connection failed — returning to Settings…')
  }
}
