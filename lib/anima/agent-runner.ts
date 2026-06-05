import Anthropic from '@anthropic-ai/sdk'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { AnimaMemoryBackend } from './memory-backend'
import { executeWebSearch, executeWebFetch, executeWebResearch } from './web-tools'
import { executeTool } from '@/lib/alfred-tools'
import { todayInTZ } from '@/lib/utils'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: 'web_search',
    description: 'Search the web for current information on any topic. Returns structured snippets from top results.',
    input_schema: {
      type: 'object' as const,
      properties: {
        query:        { type: 'string', description: 'Search query' },
        search_depth: { type: 'string', enum: ['basic', 'advanced'], description: 'advanced uses AI-curated results, costs more' },
        max_results:  { type: 'number', description: 'Number of results (1-10). Default 5.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'web_fetch',
    description: 'Fetch and extract text from a specific URL. Use for reading articles, documentation, or specific pages found in search results.',
    input_schema: {
      type: 'object' as const,
      properties: {
        url:     { type: 'string', description: 'Full URL to fetch' },
        extract: { type: 'string', description: 'Optional: what to look for on the page' },
      },
      required: ['url'],
    },
  },
  {
    name: 'web_research',
    description: 'Run a multi-query deep research session on a topic. Runs multiple searches and compiles findings.',
    input_schema: {
      type: 'object' as const,
      properties: {
        topic:   { type: 'string', description: 'Main topic to research' },
        queries: { type: 'array', items: { type: 'string' }, description: 'Up to 4 specific sub-queries to run' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'memory_read',
    description: 'Read a file from Anima\'s persistent memory.',
    input_schema: {
      type: 'object' as const,
      properties: {
        path: { type: 'string', description: 'Memory file path, e.g. /memories/research-notes.md' },
      },
      required: ['path'],
    },
  },
  {
    name: 'memory_write',
    description: 'Write or update a file in Anima\'s persistent memory. For new files use create; for updates use str_replace.',
    input_schema: {
      type: 'object' as const,
      properties: {
        command:   { type: 'string', enum: ['create', 'str_replace', 'view', 'insert', 'delete', 'rename'] },
        path:      { type: 'string' },
        file_text: { type: 'string', description: 'Content for create command' },
        old_str:   { type: 'string', description: 'Text to replace (str_replace)' },
        new_str:   { type: 'string', description: 'Replacement text (str_replace)' },
        insert_line: { type: 'number', description: 'Line number for insert' },
        insert_text: { type: 'string', description: 'Text to insert' },
        new_path:  { type: 'string', description: 'New path for rename' },
      },
      required: ['command', 'path'],
    },
  },
  {
    name: 'add_task',
    description: 'Add a task to Temi\'s task list for follow-up.',
    input_schema: {
      type: 'object' as const,
      properties: {
        title:    { type: 'string' },
        priority: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
        category: { type: 'string', enum: ['fitness', 'finance', 'mental', 'discipline', 'learning', 'social', 'career', 'health', 'entrepreneurship'] },
      },
      required: ['title'],
    },
  },
  {
    name: 'save_note',
    description: 'Save a brain dump or research note.',
    input_schema: {
      type: 'object' as const,
      properties: {
        content: { type: 'string', description: 'The note content' },
        tags:    { type: 'array', items: { type: 'string' } },
      },
      required: ['content'],
    },
  },
  {
    name: 'task_complete',
    description: 'Signal that the autonomous task is finished and provide a final summary.',
    input_schema: {
      type: 'object' as const,
      properties: {
        summary: { type: 'string', description: 'Concise summary of what was accomplished' },
      },
      required: ['summary'],
    },
  },
]

export interface AgentRunEvent {
  type: 'step' | 'tool' | 'done' | 'error'
  iteration?: number
  tool?: string
  input?: Record<string, unknown>
  output?: string
  message?: string
  tokens?: number
}

export async function runAgentTask(
  taskId: string,
  onEvent?: (event: AgentRunEvent) => void,
): Promise<void> {
  const task = await prisma.agentTask.findUnique({ where: { id: taskId } })
  if (!task) throw new Error(`Task ${taskId} not found`)

  await prisma.agentTask.update({
    where: { id: taskId },
    data: { status: 'running', startedAt: new Date() },
  })

  const memory  = new AnimaMemoryBackend(ANIMA_USER_ID)
  const today   = todayInTZ()

  const systemPrompt = `You are Anima's autonomous research agent. You have been given a task to complete independently.

Task: ${task.title}
Description: ${task.description}
Date: ${today}

Operate with full autonomy — search the web, read and write to your memory files, save notes, and create follow-up tasks as needed.
When the task is fully complete, call task_complete with a concise summary.

Rules:
- Be thorough but efficient — don't repeat the same search twice
- Save important findings to /memories/research-notes.md or a new file
- If you find actionable items for Temi, add them as tasks
- Maximum 20 tool calls — prioritize coverage over depth
- Always call task_complete when done, even if research was partial`

  const messages: Anthropic.MessageParam[] = [
    { role: 'user', content: `Execute the task: ${task.title}\n${task.description}` },
  ]

  let totalInputTokens  = 0
  let totalOutputTokens = 0
  let iteration   = 0
  const MAX_ITER  = 20
  let finalSummary = ''

  try {
    while (iteration < MAX_ITER) {
      iteration++

      const response = await anthropic.messages.create({
        model: 'claude-haiku-4-5',
        max_tokens: 2048,
        system: systemPrompt,
        tools: AGENT_TOOLS,
        messages,
      })

      const inputTok  = response.usage?.input_tokens  ?? 0
      const outputTok = response.usage?.output_tokens ?? 0
      totalInputTokens  += inputTok
      totalOutputTokens += outputTok

      messages.push({ role: 'assistant', content: response.content })

      onEvent?.({ type: 'step', iteration, tokens: inputTok + outputTok, message: `in:${inputTok} out:${outputTok}` })

      // Extract any text response
      const textBlocks = response.content.filter(b => b.type === 'text')
      if (textBlocks.length > 0) {
        const text = textBlocks.map(b => (b as Anthropic.TextBlock).text).join('')
        if (text.trim()) {
          await prisma.agentStep.create({
            data: { taskId, iteration, tool: 'think', input: {}, output: text, tokens: inputTok + outputTok },
          })
        }
      }

      if (response.stop_reason === 'end_turn' || !response.content.some(b => b.type === 'tool_use')) {
        break
      }

      const toolResults: Anthropic.ToolResultBlockParam[] = []

      for (const block of response.content) {
        if (block.type !== 'tool_use') continue

        const input  = block.input as Record<string, unknown>
        let   output = ''

        try {
          if (block.name === 'web_search')   output = await executeWebSearch(input)
          else if (block.name === 'web_fetch')    output = await executeWebFetch(input)
          else if (block.name === 'web_research') output = await executeWebResearch(input)
          else if (block.name === 'memory_read')  output = await memory.handle({ ...input, command: 'view' })
          else if (block.name === 'memory_write') output = await memory.handle(input)
          else if (block.name === 'task_complete') {
            finalSummary = (input.summary as string) || 'Task completed.'
            output = 'Task marked complete.'
          }
          else {
            output = await executeTool(ANIMA_USER_ID, block.name, input, today)
          }
        } catch (e) {
          output = `Tool error: ${e instanceof Error ? e.message : String(e)}`
        }

        onEvent?.({ type: 'tool', tool: block.name, input, output })

        await prisma.agentStep.create({
          data: { taskId, iteration, tool: block.name, input: input as never, output: output.slice(0, 8000), tokens: 0 },
        })

        toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: output })

        if (block.name === 'task_complete') {
          messages.push({ role: 'user', content: toolResults })
          break
        }
      }

      if (toolResults.length > 0) messages.push({ role: 'user', content: toolResults })

      if (finalSummary) break
    }

    const cost = (totalInputTokens / 1_000_000) * 0.80 + (totalOutputTokens / 1_000_000) * 4.00

    await prisma.agentTask.update({
      where: { id: taskId },
      data: {
        status:      'done',
        result:      finalSummary || `Completed after ${iteration} iterations.`,
        iterations:  iteration,
        totalCost:   cost,
        completedAt: new Date(),
      },
    })

    onEvent?.({ type: 'done', message: finalSummary })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await prisma.agentTask.update({
      where: { id: taskId },
      data: { status: 'failed', errorMsg: msg, completedAt: new Date() },
    })
    onEvent?.({ type: 'error', message: msg })
  }
}
