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

export async function chatJson<T>(messages: ChatMessage[], opts: { model?: string; temperature?: number; timeoutMs?: number } = {}): Promise<T | null> {
  const key = env('AI_API_KEY') ?? env('LOVABLE_API_KEY')
  if (!key) return null
  const base = env('AI_BASE_URL', 'https://ai.gateway.lovable.dev/v1')!
  const model = opts.model ?? env('AI_MODEL', 'google/gemini-2.5-flash')!
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30000)
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: opts.temperature ?? 0.3, response_format: { type: 'json_object' } }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      console.error('AI error', res.status, (await res.text()).slice(0, 500))
      return null
    }
    const data = await res.json()
    const text: string = data.choices?.[0]?.message?.content ?? ''
    return parseJsonLoose<T>(text)
  } catch (e) {
    console.error('AI call failed', e)
    return null
  } finally {
    clearTimeout(timer)
  }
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
