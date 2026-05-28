import { prisma } from '@/lib/prisma'
import { DEFAULT_NOTEPAD_TEMPLATES } from '@/lib/data/venture-note-templates'

export async function ensureDefaultNotepadTemplates(userId: string): Promise<void> {
  const count = await prisma.notepadTemplate.count({ where: { userId } })
  if (count > 0) return

  await prisma.notepadTemplate.createMany({
    data: DEFAULT_NOTEPAD_TEMPLATES.map((t, i) => ({
      userId,
      slug: t.slug,
      title: t.title,
      content: t.content,
      sortOrder: i,
    })),
  })
}
