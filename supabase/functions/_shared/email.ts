/**
 * Email adapter. Uses Resend when RESEND_API_KEY is set (Lovable's email integration
 * is Resend-based); otherwise logs, so every flow works in development.
 * Idempotency: callers pass a stable key (e.g. `offer:<id>:client`) so retries never
 * produce duplicate emails — the legacy app's "duplicate submission emails" bug.
 */
import { env } from './http.ts'

export interface Mail {
  to: string[]
  subject: string
  html: string
  replyTo?: string
  idempotencyKey: string
}

export async function sendMail(m: Mail): Promise<{ ok: boolean; id?: string; skipped?: boolean }> {
  const to = [...new Set(m.to.map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))]
  if (!to.length) return { ok: false, skipped: true }
  const key = env('RESEND_API_KEY')
  const from = env('EMAIL_FROM', 'FormJoe <events@formjoe.com>')!
  if (!key) {
    console.log(`[email:dev] to=${to.join(',')} subject="${m.subject}" key=${m.idempotencyKey}`)
    return { ok: true, skipped: true }
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', 'Idempotency-Key': m.idempotencyKey.slice(0, 256) },
    body: JSON.stringify({ from, to, subject: m.subject, html: m.html, reply_to: m.replyTo }),
  })
  if (!res.ok) {
    console.error('email failed', res.status, await res.text())
    return { ok: false }
  }
  const data = await res.json()
  return { ok: true, id: data.id }
}
