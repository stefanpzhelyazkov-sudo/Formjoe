/**
 * Provider-agnostic LLM call (OpenAI-compatible chat completions).
 * Defaults to the Lovable AI gateway, which Lovable Cloud provisions as LOVABLE_API_KEY.
 * Every caller must work without AI (aiEnabled() === false) — the product degrades to
 * rule-based extraction and templated copy, never to a broken flow.
 */
import { env } from './http.ts'

export type ChatMessage =
  | { role: 'system' | 'assistant'; content: string }
  | { role: 'user'; content: string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[] }

export function aiEnabled() {
  return !!(env('AI_API_KEY') ?? env('LOVABLE_API_KEY'))
}

/** Why an AI call failed, in words staff can act on. */
export type AiFailure = { error: string }

function failureFor(status: number, body: string): string {
  if (status === 413 || /too large|payload|size/i.test(body)) return 'The file is too large for the reader. Try a smaller file or split it.'
  if (status === 429) return 'The reader is busy right now. Try again in a minute.'
  if (status === 402) return 'The AI credits of this workspace are used up.'
  if (status === 400 && /mime|unsupported|format|image/i.test(body)) return 'This file type could not be read. Try a PDF, JPG or PNG.'
  return `The reader returned an error (${status}).`
}

/** One chat completion. Returns the raw text, or a plain-language reason it failed. */
export async function chatText(messages: ChatMessage[], opts: { model?: string; temperature?: number; timeoutMs?: number; json?: boolean } = {}): Promise<{ text: string } | AiFailure> {
  const key = env('AI_API_KEY') ?? env('LOVABLE_API_KEY')
  if (!key) return { error: 'No AI key is configured.' }
  const base = env('AI_BASE_URL', 'https://ai.gateway.lovable.dev/v1')!
  const model = opts.model ?? env('AI_MODEL', 'google/gemini-2.5-flash')!
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30000)
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: opts.temperature ?? 0.3, ...(opts.json === false ? {} : { response_format: { type: 'json_object' } }) }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      const body = (await res.text()).slice(0, 500)
      console.error('AI error', res.status, body)
      return { error: failureFor(res.status, body) }
    }
    const data = await res.json()
    return { text: data.choices?.[0]?.message?.content ?? '' }
  } catch (e) {
    console.error('AI call failed', e)
    return { error: (e as Error)?.name === 'AbortError' ? 'Reading took too long. Try a smaller file.' : 'The reader could not be reached.' }
  } finally {
    clearTimeout(timer)
  }
}

export async function chatJson<T>(messages: ChatMessage[], opts: { model?: string; temperature?: number; timeoutMs?: number } = {}): Promise<T | null> {
  const r = await chatText(messages, opts)
  return 'text' in r ? parseJsonLoose<T>(r.text) : null
}

export function parseJsonLoose<T>(text: string): T | null {
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  try {
    return JSON.parse(cleaned) as T
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/)
    if (!m) return null
    try {
      return JSON.parse(m[0]) as T
    } catch {
      return null
    }
  }
}

/** The AI must never state prices; strip any sentence that mentions money. */
export function stripMoney(s: string): string {
  return s
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !/(€|eur\b|евро|лв|bgn|\$|\d+[.,]\d{2}\b)/i.test(sentence))
    .join(' ')
    .trim()
}
