import { SignJWT, jwtVerify } from 'jose'

const COOKIE_NAME = 'iron_auth'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

function getSecret(): Uint8Array {
  // Prefer a dedicated AUTH_SECRET; fall back to SITE_PASSWORD for backward
  // compatibility with the existing deployment.
  const s = process.env.AUTH_SECRET ?? process.env.SITE_PASSWORD
  if (s) {
    // Warn (don't break login) if the configured secret is weak.
    if (s.length < 16 && process.env.NODE_ENV === 'production') {
      console.warn('[auth] AUTH_SECRET/SITE_PASSWORD is shorter than 16 chars — set a longer AUTH_SECRET.')
    }
    return new TextEncoder().encode(s)
  }

  // Fail closed in production: never sign/verify sessions with a guessable key.
  // The removed hardcoded fallback let anyone forge an iron_auth cookie for any
  // userId and impersonate either tenant.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET (or SITE_PASSWORD) must be set in production')
  }
  return new TextEncoder().encode('dev-secret-change-me')
}

export async function signAuthToken(userId: string): Promise<string> {
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getSecret())
}

export async function verifyAuthToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ['HS256'] })
    return (payload.userId as string) ?? null
  } catch {
    return null
  }
}

/** Call from any Server Component or Route Handler to get the current user's ID. */
export async function getCurrentUserId(): Promise<string> {
  const { cookies } = await import('next/headers')
  const cookieStore = await cookies()
  const token = cookieStore.get(COOKIE_NAME)?.value
  if (!token) throw new Error('Unauthenticated')
  const userId = await verifyAuthToken(token)
  if (!userId) throw new Error('Invalid session')
  return userId
}

export function authCookieOptions(token: string) {
  return {
    name: COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict' as const,
    maxAge: COOKIE_MAX_AGE,
    path: '/',
  }
}

export function clearCookieOptions() {
  return {
    name: COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict' as const,
    maxAge: 0,
    path: '/',
  }
}
