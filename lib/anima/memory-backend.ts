/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
import { prisma } from '@/lib/prisma'

export type MemoryCommand =
  | { command: 'view'; path: string }
  | { command: 'create'; path: string; file_text: string }
  | { command: 'str_replace'; path: string; old_str: string; new_str: string }
  | { command: 'insert'; path: string; insert_line: number; insert_text: string }
  | { command: 'delete'; path: string }
  | { command: 'rename'; path: string; new_path: string }

export class AnimaMemoryBackend {
  constructor(private userId: string) {}

  async handle(input: Record<string, unknown>): Promise<string> {
    const cmd = input as MemoryCommand
    try {
      switch (cmd.command) {
        case 'view':       return await this.view(cmd.path)
        case 'create':     return await this.create(cmd.path, cmd.file_text)
        case 'str_replace':return await this.strReplace(cmd.path, cmd.old_str, cmd.new_str)
        case 'insert':     return await this.insert(cmd.path, cmd.insert_line, cmd.insert_text)
        case 'delete':     return await this.deleteFile(cmd.path)
        case 'rename':     return await this.rename(cmd.path, cmd.new_path)
        default:           return `Unknown memory command: ${(cmd as Record<string, unknown>).command}`
      }
    } catch (e) {
      return `Memory error: ${e instanceof Error ? e.message : String(e)}`
    }
  }

  private normalize(path: string): string {
    let p = path.trim()
    if (!p.startsWith('/')) p = '/' + p
    if (!p.startsWith('/memories')) p = '/memories' + p
    return p.replace(/\/+/g, '/').replace(/\/$/, '')
  }

  private isDirectoryPath(path: string): boolean {
    const norm = this.normalize(path)
    return norm === '/memories' || !norm.split('/').pop()!.includes('.')
  }

  async view(path: string): Promise<string> {
    const norm = this.normalize(path)

    if (this.isDirectoryPath(path)) {
      const prefix = norm === '/memories' ? '/memories/' : norm + '/'
      const files = await prisma.memoryFile.findMany({
        where: { userId: this.userId, path: { startsWith: prefix } },
        orderBy: { path: 'asc' },
      })
      if (!files.length) return `${norm}/\n  (empty — no memory files yet)`
      return (
        `${norm}/\n` +
        files
          .map(f => {
            const rel  = f.path.slice(norm.length + 1)
            const size = (f.content.length / 1024).toFixed(1)
            return `  ${rel} (${size}kb, v${f.version}, ${f.updatedAt.toISOString().slice(0, 10)})`
          })
          .join('\n')
      )
    }

    const file = await prisma.memoryFile.findFirst({ where: { userId: this.userId, path: norm } })
    if (!file) {
      return `File not found: ${norm}\nTip: use view('/memories') to list all memory files.`
    }
    const numbered = file.content
      .split('\n')
      .map((line, i) => `${String(i + 1).padStart(6)}\t${line}`)
      .join('\n')
    return `${norm} (v${file.version}):\n${numbered}`
  }

  async create(path: string, content: string): Promise<string> {
    const norm = this.normalize(path)
    const existing = await prisma.memoryFile.findFirst({ where: { userId: this.userId, path: norm } })
    if (existing) {
      return `File already exists: ${norm}. Use str_replace to modify existing content.`
    }
    await prisma.memoryFile.create({
      data: { userId: this.userId, path: norm, content, version: 1 },
    })
    return `Created ${norm} (${content.length} chars)`
  }

  async strReplace(path: string, oldStr: string, newStr: string): Promise<string> {
    const norm = this.normalize(path)
    const file = await prisma.memoryFile.findFirst({ where: { userId: this.userId, path: norm } })
    if (!file) return `File not found: ${norm}`
    const count = file.content.split(oldStr).length - 1
    if (count === 0) return `String not found in ${norm}. Verify the exact text.`
    if (count > 1) {
      return `Found ${count} occurrences in ${norm} — be more specific to avoid ambiguity.`
    }
    const newContent = file.content.replace(oldStr, newStr)
    await prisma.memoryFile.update({
      where: { id: file.id },
      data: { content: newContent, version: { increment: 1 } },
    })
    return `Updated ${norm} (now v${file.version + 1})`
  }

  async insert(path: string, insertLine: number, insertText: string): Promise<string> {
    const norm = this.normalize(path)
    const file = await prisma.memoryFile.findFirst({ where: { userId: this.userId, path: norm } })
    if (!file) return `File not found: ${norm}`
    const lines = file.content.split('\n')
    const idx = Math.max(0, Math.min(insertLine, lines.length))
    lines.splice(idx, 0, insertText)
    await prisma.memoryFile.update({
      where: { id: file.id },
      data: { content: lines.join('\n'), version: { increment: 1 } },
    })
    return `Inserted at line ${insertLine} in ${norm} (now v${file.version + 1})`
  }

  async deleteFile(path: string): Promise<string> {
    const norm = this.normalize(path)
    const file = await prisma.memoryFile.findFirst({ where: { userId: this.userId, path: norm } })
    if (!file) return `File not found: ${norm}`
    await prisma.memoryFile.delete({ where: { id: file.id } })
    return `Deleted ${norm}`
  }

  async rename(path: string, newPath: string): Promise<string> {
    const norm    = this.normalize(path)
    const normNew = this.normalize(newPath)
    const file = await prisma.memoryFile.findFirst({ where: { userId: this.userId, path: norm } })
    if (!file) return `File not found: ${norm}`
    const clash = await prisma.memoryFile.findFirst({ where: { userId: this.userId, path: normNew } })
    if (clash) return `Cannot rename: ${normNew} already exists.`
    await prisma.memoryFile.update({ where: { id: file.id }, data: { path: normNew } })
    return `Renamed ${norm} → ${normNew}`
  }

  async listAll(): Promise<Array<{ path: string; content: string; version: number; updatedAt: Date }>> {
    return prisma.memoryFile.findMany({
      where: { userId: this.userId },
      orderBy: { path: 'asc' },
      select: { path: true, content: true, version: true, updatedAt: true },
    })
  }
}
