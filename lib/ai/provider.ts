import OpenAI from 'openai'

// Single OpenAI-compatible client — all models go through one endpoint, differentiated by model string.
// Defaults to Qubrid; override LLM_BASE_URL / LLM_API_KEY to point at any compatible host (Groq, etc.).
let _qubrid: OpenAI | null = null
export function getKimi(): OpenAI {
  if (!_qubrid) _qubrid = new OpenAI({
    baseURL: process.env.LLM_BASE_URL || 'https://platform.qubrid.com/v1',
    apiKey: (process.env.LLM_API_KEY || process.env.QUBRID_API_KEY)!,
  })
  return _qubrid
}

// Llama 3.3 70B — coach chat + alfred voice agent (fast, conversational, tool calling)
export const LLAMA_MODEL = process.env.LLM_CHAT_MODEL || 'meta-llama/Llama-3.3-70B-Instruct'

// DeepSeek V4 Flash — precision tasks: pitch scoring, class notes, nutrition estimation
export const KIMI_MODEL = process.env.LLM_PRECISION_MODEL || 'deepseek-ai/DeepSeek-V4-Flash'

// Alias so coach/alfred routes don't need to change their import
export const getGroqChat = getKimi
export const GROQ_CHAT_MODEL = LLAMA_MODEL

// Convert Anthropic-style tool definitions ({ input_schema }) to OpenAI function calling format ({ parameters })
export function toKimiTools(
  tools: Array<{ name: string; description: string; input_schema: Record<string, unknown> }>
): OpenAI.ChatCompletionTool[] {
  return tools.map(t => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.input_schema as OpenAI.FunctionParameters,
    },
  }))
}
