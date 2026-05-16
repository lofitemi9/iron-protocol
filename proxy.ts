import { NextResponse, type NextRequest } from 'next/server'
import { verifyAuthToken } from '@/lib/auth'

// OAuth callbacks must be public: the session cookie is sameSite=strict and is
// NOT sent on the cross-site redirect back from Google/Miro — without these
// exemptions the middleware bounces the callback to /login and the token
// exchange never runs. Both callbacks are CSRF-protected by their state cookies.
const PUBLIC_PATHS = ['/login', '/api/auth/login', '/api/wake', '/api/seed-users', '/api/cron', '/api/google/callback', '/api/miro/callback']

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  // Allow public paths and static assets through. The dot check is for static
  // asset files (e.g. .png, .css) and must NOT apply to /api routes — a dynamic
  // segment like /api/businesses/abc.def would otherwise skip auth entirely.
  if (
    PUBLIC_PATHS.some(p => pathname.startsWith(p)) ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/vad') ||
    (pathname.includes('.') && !pathname.startsWith('/api'))
  ) {
    return NextResponse.next()
  }

  const token = req.cookies.get('iron_auth')?.value

  // No token → redirect to login
  if (!token) {
    const url = req.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('r', pathname)
    return NextResponse.redirect(url)
  }

  const userId = await verifyAuthToken(token)

  // Invalid/expired token → redirect to login
  if (!userId) {
    const url = req.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('r', pathname)
    const res = NextResponse.redirect(url)
    res.cookies.set({ name: 'iron_auth', value: '', maxAge: 0, path: '/' })
    return res
  }

  // Inject userId into request headers so API routes can read it
  const headers = new Headers(req.headers)
  headers.set('x-user-id', userId)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
