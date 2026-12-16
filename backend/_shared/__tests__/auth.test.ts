// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Regression: staff routes answered "Sign in required." for signed-in users because the user's
// token was merged with the publishable key into one broken Authorization header.
describe('requireUser', () => {
  const seen: { url: string; auth: string | null; apikey: string | null }[] = []
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_abc'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_def'
    seen.length = 0
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers)
      seen.push({ url: String(input), auth: h.get('authorization'), apikey: h.get('apikey') })
      if (String(input).endsWith('/auth/v1/user')) {
        return h.get('authorization') === 'Bearer user.jwt'
          ? new Response(JSON.stringify({ id: 'u1', aud: 'authenticated' }), { status: 200, headers: { 'content-type': 'application/json' } })
          : new Response(JSON.stringify({ msg: 'bad jwt' }), { status: 401, headers: { 'content-type': 'application/json' } })
      }
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('accepts a signed-in user and sends exactly one clean bearer token', async () => {
    const { requireUser } = await import('../store.ts')
    const req = new Request('https://app/fn/staff/setup/turn', { headers: { authorization: 'Bearer user.jwt' } })
    const { userId, client } = await requireUser(req)
    expect(userId).toBe('u1')
    await client.from('tenants').select('id')
    const rest = seen.find((s) => s.url.includes('/rest/v1/'))!
    expect(rest.auth).toBe('Bearer user.jwt')
    expect(rest.apikey).toBe('sb_publishable_abc')
  })

  it('rejects a request without a token', async () => {
    const { requireUser } = await import('../store.ts')
    await expect(requireUser(new Request('https://app/x'))).rejects.toMatchObject({ status: 401 })
  })
})
