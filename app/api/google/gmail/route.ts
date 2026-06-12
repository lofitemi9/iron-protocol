import { NextResponse } from 'next/server'
import { google } from 'googleapis'
import { getAuthenticatedClient } from '@/lib/google-client'
import { getCurrentUserId } from '@/lib/auth'

async function userClient() {
  try {
    const userId = await getCurrentUserId()
    return await getAuthenticatedClient(userId)
  } catch {
    return null
  }
}

function decodeBase64(encoded: string): string {
  return Buffer.from(encoded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8')
}

type Payload = {
  mimeType?: string | null
  body?: { data?: string | null } | null
  parts?: Payload[] | null
}

function extractBody(payload: Payload): string {
  if (payload.body?.data) return decodeBase64(payload.body.data)
  if (payload.parts) {
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) return decodeBase64(part.body.data)
    }
    for (const part of payload.parts) {
      if (part.mimeType === 'text/html' && part.body?.data)
        return decodeBase64(part.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      // Recurse into multipart containers
      if (part.mimeType?.startsWith('multipart/') && part.parts) {
        const nested = extractBody(part)
        if (nested) return nested
      }
    }
  }
  return ''
}

export async function GET(req: Request) {
  const client = await userClient()
  if (!client) return NextResponse.json({ error: 'Google not connected' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const limit = parseInt(searchParams.get('limit') || '10')
  const hoursBack = parseInt(searchParams.get('hours') || '24')
  const query = searchParams.get('q') || ''

  const gmail = google.gmail({ version: 'v1', auth: client })
  const after = Math.floor((Date.now() - hoursBack * 3600 * 1000) / 1000)

  const q = [query, `after:${after}`, 'is:inbox'].filter(Boolean).join(' ')
  const listRes = await gmail.users.messages.list({ userId: 'me', maxResults: limit, q })

  const messages = listRes.data.messages || []
  if (!messages.length) return NextResponse.json([])

  const detailed = await Promise.all(
    messages.map(async (msg) => {
      const full = await gmail.users.messages.get({
        userId: 'me',
        id: msg.id!,
        format: 'full',
      })
      const headers = full.data.payload?.headers || []
      const get = (name: string) => headers.find(h => h.name === name)?.value || ''
      const bodyText = extractBody(full.data.payload as Payload).slice(0, 4000)
      return {
        id: msg.id,
        subject: get('Subject') || '(no subject)',
        from: get('From'),
        date: get('Date'),
        snippet: full.data.snippet,
        body: bodyText || full.data.snippet || '',
        isUnread: full.data.labelIds?.includes('UNREAD') ?? false,
      }
    })
  )

  return NextResponse.json(detailed)
}

/** Strip CR and LF to prevent email header injection via CRLF sequences */
function sanitizeHeader(value: string): string {
  return String(value).replace(/[\r\n]+/g, '')
}

export async function POST(req: Request) {
  const client = await userClient()
  if (!client) return NextResponse.json({ error: 'Google not connected' }, { status: 401 })

  const { to, subject, body } = await req.json()
  if (!to || !subject || !body) {
    return NextResponse.json({ error: 'Missing to, subject, or body' }, { status: 400 })
  }

  // Sanitize headers to prevent CRLF injection (e.g. injected BCC/CC via newlines)
  const safeTO = sanitizeHeader(to)
  const safeSubject = sanitizeHeader(subject)

  const gmail = google.gmail({ version: 'v1', auth: client })

  const raw = Buffer.from(
    `To: ${safeTO}\r\nSubject: ${safeSubject}\r\nContent-Type: text/plain; charset="UTF-8"\r\n\r\n${body}`
  ).toString('base64url')

  const sent = await gmail.users.messages.send({ userId: 'me', requestBody: { raw } })
  return NextResponse.json({ id: sent.data.id, status: 'sent' })
}
