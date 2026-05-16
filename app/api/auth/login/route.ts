import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { signAuthToken, authCookieOptions, clearCookieOptions } from '@/lib/auth'
import { clientIp, loginRateLimit } from '@/lib/rate-limit'

/** POST /api/auth/login — accepts { email, password } or legacy { password } */
export async function POST(req: Request) {
  // Brute-force guard (pre-auth, so keyed by IP not userId)
  if (!loginRateLimit(clientIp(req))) {
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 })
  }

  const body = await req.json().catch(() => ({})) as { email?: string; password?: string }
  const { email, password } = body

  // ── Legacy single-password mode (no email) ────────────────────────────────
  if (!email) {
    const sitePassword = process.env.SITE_PASSWORD
    // Fail closed: without a configured site password there is no credential to
    // check, so legacy login is disabled rather than issuing a free session.
    if (!sitePassword) {
      return NextResponse.json({ error: 'Legacy login is not configured' }, { status: 401 })
    }
    if (!password || password !== sitePassword) {
      return NextResponse.json({ error: 'Incorrect password' }, { status: 401 })
    }
    const token = await signAuthToken('anima_primary_user')
    const res = NextResponse.json({ ok: true })
    res.cookies.set(authCookieOptions(token))
    return res
  }

  // ── Email + password login ─────────────────────────────────────────────────
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } })
  if (!user || !user.passwordHash) {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 })
  }

  const match = await bcrypt.compare(password ?? '', user.passwordHash)
  if (!match) {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 })
  }

  const token = await signAuthToken(user.id)
  const res = NextResponse.json({ ok: true, userId: user.id, name: user.name })
  res.cookies.set(authCookieOptions(token))
  return res
}

/** DELETE /api/auth/login — clears auth cookie */
export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.set(clearCookieOptions())
  return res
}
