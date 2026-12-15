/** Tiny HTTP helpers shared by all edge functions (Web-standard APIs only). */

export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key, mcp-session-id',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
}

export class HttpError extends Error {
  status: number
  code: string
  constructor(status: number, message: string, code = 'error') {
    super(message)
    this.status = status
    this.code = code
  }
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS, ...headers } })

export const html = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...CORS } })

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T
  } catch {
    throw new HttpError(400, 'Invalid JSON body', 'bad_json')
  }
}

/** Path segments after the function name: /functions/v1/public/a/b → ['a','b']. */
export function segments(req: Request, fn: string): string[] {
  const parts = new URL(req.url).pathname.split('/').filter(Boolean)
  const i = parts.indexOf(fn)
  return i >= 0 ? parts.slice(i + 1) : parts
}

export function wrap(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    try {
      return await handler(req)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: { code: e.code, message: e.message } }, e.status)
      console.error(e)
      return json({ error: { code: 'internal', message: 'Something went wrong.' } }, 500)
    }
  }
}

export function env(name: string, fallback?: string): string | undefined {
  // deno-lint-ignore no-explicit-any
  const g = globalThis as any
  return g.Deno?.env?.get?.(name) ?? g.process?.env?.[name] ?? fallback
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
