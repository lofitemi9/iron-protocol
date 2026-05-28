import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { getCurrentUserId } from '@/lib/auth'

async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const files = await prisma.businessFile.findMany({
    where: { businessId: id },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, fileType: true, sizeBytes: true, createdAt: true },
  })
  return NextResponse.json(files)
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { name, fileType, content, base64, sizeBytes } = await req.json()

  if (!name) return NextResponse.json({ error: 'Name required' }, { status: 400 })

  let extractedContent = content ?? ''

  // PDF: use Claude to extract text
  if (fileType === 'pdf' && base64) {
    try {
      const response = await anthropic.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 4096,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'document',
              source: { type: 'base64', media_type: 'application/pdf', data: base64 },
            } as Anthropic.DocumentBlockParam,
            { type: 'text', text: 'Extract and return all text content from this document. Preserve structure where possible. Return only the extracted text, no commentary.' },
          ],
        }],
      })
      extractedContent = response.content
        .filter(b => b.type === 'text')
        .map(b => (b as Anthropic.TextBlock).text)
        .join('')
    } catch {
      extractedContent = '[PDF text extraction failed — file saved as reference]'
    }
  }

  const file = await prisma.businessFile.create({
    data: { businessId: id, name, fileType: fileType ?? 'text', content: extractedContent, sizeBytes: sizeBytes ?? 0 },
  })

  return NextResponse.json({ id: file.id, name: file.name, fileType: file.fileType, sizeBytes: file.sizeBytes, createdAt: file.createdAt })
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, userId] = await Promise.all([params, uid()])
  const biz = await prisma.business.findFirst({ where: { id, userId } })
  if (!biz) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { fileId } = await req.json()
  await prisma.businessFile.deleteMany({ where: { id: fileId, businessId: id } }).catch(() => {})
  return NextResponse.json({ ok: true })
}
