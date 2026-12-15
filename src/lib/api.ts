import { SUPABASE_KEY, SUPABASE_URL, supabase } from './supabase'

export class ApiError extends Error {
  status: number
  data?: unknown
  constructor(status: number, message: string, data?: unknown) {
    super(message)
    this.status = status
    this.data = data
  }
}

/** Call an edge function: fn('public', 'venue/kitchen59'). Sends the session JWT when signed in. */
export async function fn<T = unknown>(name: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token ?? SUPABASE_KEY
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}/${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, authorization: `Bearer ${token}` },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  const text = await res.text()
  const payload = text ? JSON.parse(text) : null
  if (!res.ok && res.status !== 422) {
    throw new ApiError(res.status, payload?.error?.message ?? `Request failed (${res.status})`, payload)
  }
  return payload as T
}
