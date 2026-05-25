import { NextResponse } from 'next/server'
import { getMiroAuthUrl } from '@/lib/miro-client'
import { requireOwner } from '@/lib/authz'

export async function GET() {
  try {
    await requireOwner()
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    const msg = e instanceof Error ? e.message : ''
    if (name === 'OwnerOnlyError') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (msg === 'Unauthenticated' || msg === 'Invalid session') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  if (!process.env.MIRO_CLIENT_ID || !process.env.MIRO_CLIENT_SECRET) {
    return NextResponse.json(
      { error: 'Miro OAuth not configured. Set MIRO_CLIENT_ID, MIRO_CLIENT_SECRET, and MIRO_REDIRECT_URI.' },
      { status: 503 }
    )
  }

  const state = crypto.randomUUID()
  const res = NextResponse.redirect(getMiroAuthUrl(state))
  res.cookies.set('miro_oauth_state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 600,
    path: '/',
  })
  return res
}
