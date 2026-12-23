import { useState } from 'react'

/**
 * Sign-up is closed until launch: visitors leave their details instead (table `waitlist`).
 * To open it, set SIGNUP_OPEN to true. Nothing else has to change.
 * Until then an account can still be made from a team invite, or in a browser that has once opened
 * /app/signup?early=joe (for testing). This hides the door; it is not a security measure.
 */
export const SIGNUP_OPEN: boolean = false
const KEY = 'formjoe:early'

export function maySignUp(search = typeof window === 'undefined' ? '' : window.location.search): boolean {
  if (SIGNUP_OPEN) return true
  const p = new URLSearchParams(search)
  if (p.has('invite') || /[?&]invite=/.test(p.get('next') ?? '')) return true
  try {
    if (p.get('early') === 'joe') localStorage.setItem(KEY, '1')
    return localStorage.getItem(KEY) === '1'
  } catch {
    return p.get('early') === 'joe'
  }
}

/** State and sending for the "tell me when you open" form. */
export function useWaitlist() {
  const [f, setF] = useState({ email: '', phone: '', website: '' })
  const [status, setStatus] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }))
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setStatus('busy')
    try {
      const res = await fetch('/fn/public/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) })
      if (!res.ok) {
        const p = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null
        throw new Error(res.status < 500 && p?.error?.message ? p.error.message : 'That didn’t go through. Please try again, or write to hello@formjoe.com.')
      }
      setStatus('done')
    } catch (err) {
      setError(err instanceof TypeError ? 'You seem to be offline. Please try again.' : (err as Error).message)
      setStatus('idle')
    }
  }
  return { f, set, submit, status, error }
}
