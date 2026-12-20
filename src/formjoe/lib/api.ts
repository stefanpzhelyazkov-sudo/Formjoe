import { supabase } from './supabase'

export class ApiError extends Error {
  status: number
  data?: unknown
  constructor(status: number, message: string, data?: unknown) {
    super(message)
    this.status = status
    this.data = data
  }
}

/** Call a FormJoe server route on the same origin: fn('public', 'venue/lumen-house') → /fn/public/venue/lumen-house. */
export async function fn<T = unknown>(name: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const res = await fetch(`/fn/${name}/${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  const text = await res.text()
  let payload: { error?: { message?: string } } | null = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    throw new ApiError(res.status, `Request failed (${res.status})`)
  }
  if (!res.ok && res.status !== 422) {
    throw new ApiError(res.status, payload?.error?.message ?? `Request failed (${res.status})`, payload)
  }
  return payload as T
}
