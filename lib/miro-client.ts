import { prisma } from '@/lib/prisma'

const MIRO_API = 'https://api.miro.com/v2'
const MIRO_TOKEN_URL = 'https://api.miro.com/v1/oauth/token'

export function getMiroAuthUrl(state?: string): string {
  const params = new URLSearchParams({
    client_id: process.env.MIRO_CLIENT_ID!,
    redirect_uri: process.env.MIRO_REDIRECT_URI!,
    response_type: 'code',
    scope: 'boards:read boards:write',
    ...(state ? { state } : {}),
  })
  return `https://miro.com/oauth/authorize?${params}`
}

export async function getValidMiroToken(): Promise<string | null> {
  try {
    const token = await prisma.miroToken.findUnique({ where: { id: 'miro_token_primary' } })
    if (!token?.accessToken) return null

    // Still valid with 5 min buffer
    if (token.expiresAt > new Date(Date.now() + 5 * 60 * 1000)) {
      return token.accessToken
    }

    // Refresh
    if (!token.refreshToken) return null
    const res = await fetch(MIRO_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: process.env.MIRO_CLIENT_ID!,
        client_secret: process.env.MIRO_CLIENT_SECRET!,
        refresh_token: token.refreshToken,
      }),
    })

    if (!res.ok) return null
    const data = await res.json() as { access_token: string; refresh_token?: string; expires_in: number }

    await prisma.miroToken.update({
      where: { id: 'miro_token_primary' },
      data: {
        accessToken: data.access_token,
        ...(data.refresh_token && { refreshToken: data.refresh_token }),
        expiresAt: new Date(Date.now() + data.expires_in * 1000),
      },
    })

    return data.access_token
  } catch {
    return null
  }
}

export async function miroFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const token = await getValidMiroToken()
  if (!token) throw new Error('Miro not authenticated')

  return fetch(`${MIRO_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> || {}),
    },
  })
}

export async function isMiroConnected(): Promise<boolean> {
  try {
    const token = await prisma.miroToken.findUnique({ where: { id: 'miro_token_primary' } })
    return !!(token?.accessToken)
  } catch {
    return false
  }
}
