/** The "tell me when you open" list behind the homepage pop-up. */
import { HttpError } from './http.ts'

export interface WaitlistRow { email: string; phone?: string }

/** Checks what a visitor typed. Returns null for a bot (it filled the hidden field). */
export function readWaitlist(b: Record<string, unknown>): WaitlistRow | null {
  if (typeof b.website === 'string' && b.website.trim()) return null
  const email = String(b.email ?? '').trim().toLowerCase()
  const phone = String(b.phone ?? '').trim()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'Please check your email address.', 'bad_email')
  if (phone && !/^\+?[\d\s()./-]{6,30}$/.test(phone)) throw new HttpError(400, 'Please check your phone number.', 'bad_phone')
  return phone ? { email, phone } : { email }
}
