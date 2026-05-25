import { google } from 'googleapis'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify',
  'openid',
  'email',
]

export function createOAuth2Client() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/google/callback'
  )
}

type GoogleTokenRow = {
  id: string
  accessToken: string
  refreshToken: string
  expiresAt: Date
  scope: string
}

/**
 * Resolve the token row for a user. Connections made after the per-user
 * migration are stored with userId set; the legacy 'google_token_primary'
 * row (userId null) remains the owner's connection, so the owner keeps
 * working without re-authenticating. Calls without a userId are legacy
 * owner-context callers (cron, owner automation).
 */
async function findTokenRow(userId?: string): Promise<GoogleTokenRow | null> {
  const uid = userId ?? ANIMA_USER_ID
  const own = await prisma.googleToken.findFirst({ where: { userId: uid } })
  if (own?.refreshToken) return own
  if (uid === ANIMA_USER_ID) {
    const legacy = await prisma.googleToken.findUnique({ where: { id: 'google_token_primary' } })
    if (legacy?.refreshToken && !legacy.userId) return legacy
  }
  return null
}

export async function getAuthenticatedClient(userId?: string) {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return null

  const token = await findTokenRow(userId)
  if (!token) return null

  const client = createOAuth2Client()
  client.setCredentials({
    access_token: token.accessToken,
    refresh_token: token.refreshToken,
    expiry_date: token.expiresAt.getTime(),
  })

  if (token.expiresAt < new Date()) {
    try {
      const { credentials } = await client.refreshAccessToken()
      await prisma.googleToken.update({
        where: { id: token.id },
        data: {
          accessToken: credentials.access_token!,
          expiresAt: new Date(credentials.expiry_date!),
        },
      })
      client.setCredentials(credentials)
    } catch {
      return null
    }
  }

  return client
}

export async function isGoogleConnected(userId?: string): Promise<boolean> {
  if (!process.env.GOOGLE_CLIENT_ID) return false
  return !!(await findTokenRow(userId))
}

/** Store (or refresh) a user's Google connection after the OAuth callback. */
export async function saveGoogleToken(
  userId: string,
  tokens: { access_token?: string | null; refresh_token?: string | null; expiry_date?: number | null; scope?: string | null }
): Promise<void> {
  const existing = await prisma.googleToken.findFirst({ where: { userId } })
  const data = {
    accessToken: tokens.access_token!,
    refreshToken: tokens.refresh_token || existing?.refreshToken || '',
    expiresAt: new Date(tokens.expiry_date!),
    scope: tokens.scope || '',
  }
  if (existing) {
    await prisma.googleToken.update({ where: { id: existing.id }, data })
  } else {
    await prisma.googleToken.create({ data: { id: `google_${userId}`, userId, ...data } })
  }
}

/** Disconnect a user's Google account (covers the owner's legacy row too). */
export async function deleteGoogleToken(userId: string): Promise<void> {
  await prisma.googleToken.deleteMany({ where: { userId } })
  if (userId === ANIMA_USER_ID) {
    await prisma.googleToken.deleteMany({ where: { id: 'google_token_primary', userId: null } })
  }
}
