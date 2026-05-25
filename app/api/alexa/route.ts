import Anthropic from '@anthropic-ai/sdk'
import { NextResponse } from 'next/server'
import { ALFRED_TOOLS, executeTool } from '@/lib/alfred-tools'
import { prisma, ANIMA_USER_ID } from '@/lib/prisma'
import { runMorningBriefing, runEveningClose } from '@/lib/cron/briefs'
import { format } from 'date-fns'
import { getCurrentUserId } from '@/lib/auth'

// Alexa webhook has no session cookie — uid() falls back to ANIMA_USER_ID (the owner's Echo device — intended).
async function uid() { try { return await getCurrentUserId() } catch { return ANIMA_USER_ID } }

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

const ALEXA_SYSTEM = `You are Anima — Temi's personal intelligence system, responding via Amazon Alexa. Alexa has already converted Temi's speech to text and is relaying it to you.

Your character: composed, precise, dry wit, deeply loyal. Address Temi as "sir". British butler manner.

CRITICAL for Alexa responses:
- 1-2 sentences maximum. This is text-to-speech — brevity is essential.
- Plain speech only. No markdown, no bullet points, no lists, no asterisks.
- If you use tools, confirm what was done in one short sentence afterward.
- Never ask for clarification — make a reasonable inference and act.`

type AlexaResponse = {
  version: string
  response: {
    outputSpeech: { type: string; text: string }
    shouldEndSession: boolean
    reprompt?: { outputSpeech: { type: string; text: string } }
  }
}

function speak(text: string, endSession = false): AlexaResponse {
  return {
    version: '1.0',
    response: {
      outputSpeech: { type: 'PlainText', text },
      shouldEndSession: endSession,
      ...(!endSession && {
        reprompt: { outputSpeech: { type: 'PlainText', text: 'Is there anything else, sir?' } },
      }),
    },
  }
}

async function runAlfredForAlexa(userId: string, userMessage: string): Promise<string> {
  const today = format(new Date(), 'yyyy-MM-dd')
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: userMessage }]

  let finalResponse = ''
  const MAX_ITERATIONS = 4

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      system: ALEXA_SYSTEM + `\n\nToday: ${today}`,
      tools: ALFRED_TOOLS,
      messages,
    })

    const textBlock = response.content.find(b => b.type === 'text')
    if (textBlock?.type === 'text') finalResponse = textBlock.text

    const toolUses = response.content.filter(b => b.type === 'tool_use')
    if (toolUses.length === 0 || response.stop_reason === 'end_turn') break

    messages.push({ role: 'assistant', content: response.content })

    const toolResults = await Promise.all(
      toolUses.map(async tu => {
        if (tu.type !== 'tool_use') return null
        const result = await executeTool(userId, tu.name, tu.input as Record<string, unknown>, today)
        return {
          type: 'tool_result' as const,
          tool_use_id: tu.id,
          content: typeof result === 'string' ? result : JSON.stringify(result),
        }
      })
    )

    messages.push({
      role: 'user',
      content: toolResults.filter(Boolean) as Anthropic.ToolResultBlockParam[],
    })
  }

  return finalResponse || 'Done, sir.'
}

export async function POST(req: Request) {
  try {
    const userId = await uid()
    const body = await req.json()

    // Verify the Alexa application ID to reject spoofed requests.
    // Set ALEXA_SKILL_ID in Railway env vars to match your skill's App ID
    // (found in Alexa Developer Console → Skill → Endpoint).
    const expectedSkillId = process.env.ALEXA_SKILL_ID
    if (expectedSkillId) {
      const incomingId = body?.session?.application?.applicationId as string | undefined
      if (incomingId !== expectedSkillId) {
        console.warn('[Alexa] Rejected request — applicationId mismatch:', incomingId)
        return new Response(null, { status: 400 })
      }
    }

    const requestType = body?.request?.type as string | undefined

    if (requestType === 'LaunchRequest') {
      const today = format(new Date(), 'yyyy-MM-dd')
      const hour = new Date().getHours()
      const isMorning = hour >= 5 && hour < 12
      const isEvening = hour >= 19 && hour <= 23

      if (isMorning || isEvening) {
        const briefType = isMorning ? 'morning' : 'evening'
        let brief = await prisma.dailyBrief.findUnique({
          where: { userId_date_type: { userId, date: today, type: briefType } },
        })
        if (!brief) {
          const content = isMorning ? await runMorningBriefing() : await runEveningClose()
          brief = { content } as unknown as typeof brief
        }
        const intro = isMorning ? 'Morning briefing, sir. ' : 'Evening close, sir. '
        return NextResponse.json(speak(intro + (brief?.content ?? 'No briefing available.')))
      }

      return NextResponse.json(speak('Anima online. What do you need, sir?'))
    }

    if (requestType === 'SessionEndedRequest') {
      return NextResponse.json({ version: '1.0', response: {} })
    }

    if (requestType === 'IntentRequest') {
      const intentName = body.request?.intent?.name as string | undefined

      if (intentName === 'AMAZON.StopIntent' || intentName === 'AMAZON.CancelIntent') {
        return NextResponse.json(speak('Very well, sir.', true))
      }

      if (intentName === 'AMAZON.HelpIntent') {
        return NextResponse.json(speak(
          'You can ask me to log workouts, meals, habits, tasks, or finances — or ask about your schedule, sir.'
        ))
      }

      if (intentName === 'MorningRoutineIntent') {
        const today = format(new Date(), 'yyyy-MM-dd')
        // Fetch or generate morning brief
        let brief = await prisma.dailyBrief.findUnique({
          where: { userId_date_type: { userId, date: today, type: 'morning' } },
        })
        if (!brief) {
          const content = await runMorningBriefing()
          brief = { content } as unknown as typeof brief
        }
        // Mark morning routine done and fetch top tasks in parallel
        const [, tasks] = await Promise.all([
          executeTool(userId, 'complete_routine', { type: 'morning' }, today),
          prisma.task.findMany({
            where: { userId, date: today, completed: false },
            orderBy: [{ priority: 'asc' }],
            take: 3,
          }),
        ])
        const topTasks = tasks.length > 0
          ? ` Your top ${tasks.length === 1 ? 'task' : `${tasks.length} tasks`}: ${tasks.map(t => t.title).join(', ')}.`
          : ' No tasks scheduled today.'
        const briefText = brief?.content ?? ''
        return NextResponse.json(speak(`Morning routine marked done, sir. ${briefText}${topTasks}`))
      }

      if (intentName === 'EveningRoutineIntent') {
        const today = format(new Date(), 'yyyy-MM-dd')
        let brief = await prisma.dailyBrief.findUnique({
          where: { userId_date_type: { userId, date: today, type: 'evening' } },
        })
        if (!brief) {
          const content = await runEveningClose()
          brief = { content } as unknown as typeof brief
        }
        await executeTool(userId, 'complete_routine', { type: 'evening' }, today)
        return NextResponse.json(speak(`Evening routine marked done, sir. ${brief?.content ?? ''}`))
      }

      const query = body.request?.intent?.slots?.query?.value as string | undefined
      if (!query) {
        return NextResponse.json(speak("I didn't catch that, sir. Could you say it again?"))
      }

      const alfredReply = await runAlfredForAlexa(userId, query)
      return NextResponse.json(speak(alfredReply))
    }

    return NextResponse.json(speak("I'm not sure how to handle that, sir."))
  } catch (e) {
    console.error('Alexa route error:', e)
    return NextResponse.json(speak('I ran into a problem, sir. Please try again.'))
  }
}
