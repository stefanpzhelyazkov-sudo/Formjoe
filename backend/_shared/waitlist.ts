/** The "tell me when you open" list behind the homepage pop-up. */
import { HttpError } from './http.ts'

export const VENUE_TYPES = ['hotel', 'hotel_chain', 'event_venue', 'restaurant', 'other']
export const CHAIN_SIZES = ['2-3', '4-5', '6-10', '10+']

export interface WaitlistRow {
  email: string
  phone?: string
  name?: string
  venue_name?: string
  venue_type?: string
  chain_size?: string | null
  country?: string
  city?: string
}

/**
 * Checks what a visitor typed. Returns null for a bot (it filled the hidden field).
 * The form asks for everything but the phone; here only the email is a must, so a page that was
 * open before a new version went live can still send its details.
 */
export function readWaitlist(b: Record<string, unknown>): WaitlistRow | null {
  if (typeof b.website === 'string' && b.website.trim()) return null
  const text = (k: string) => String(b[k] ?? '').replace(/\s+/g, ' ').trim()
  const email = text('email').toLowerCase()
  const phone = text('phone')
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'Please check your email address.', 'bad_email')
  if (phone && !/^\+?[\d\s()./-]{6,30}$/.test(phone)) throw new HttpError(400, 'Please check your phone number.', 'bad_phone')
  const row: WaitlistRow = { email }
  if (phone) row.phone = phone
  for (const [k, to] of [['name', 'name'], ['venueName', 'venue_name'], ['country', 'country'], ['city', 'city']] as const) {
    const v = text(k)
    if (v.length > 120) throw new HttpError(400, 'One of the answers is too long.', 'too_long')
    if (v) row[to] = v
  }
  const type = text('venueType')
  if (type) {
    if (!VENUE_TYPES.includes(type)) throw new HttpError(400, 'Please choose the type of venue.', 'bad_type')
    const size = type === 'hotel_chain' ? text('chainSize') : ''
    if (size && !CHAIN_SIZES.includes(size)) throw new HttpError(400, 'Please choose how many hotels you have.', 'bad_size')
    row.venue_type = type
    row.chain_size = size || null
  }
  return row
}
