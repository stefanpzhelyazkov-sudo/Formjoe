import { describe, expect, it } from 'vitest'
import { CHAIN_SIZES as FORM_SIZES, VENUE_TYPES as FORM_TYPES } from '../../../src/formjoe/lib/launch.ts'
import { CHAIN_SIZES, readWaitlist, VENUE_TYPES } from '../waitlist.ts'

describe('waitlist', () => {
  it('keeps a tidy email and phone', () => {
    expect(readWaitlist({ email: '  Maria@Hotel.BG ', phone: ' +359 88 123 4567 ' })).toEqual({ email: 'maria@hotel.bg', phone: '+359 88 123 4567' })
  })
  it('does not need a phone', () => {
    expect(readWaitlist({ email: 'a@b.co' })).toEqual({ email: 'a@b.co' })
  })
  it('refuses a broken email or phone', () => {
    expect(() => readWaitlist({ email: 'maria@hotel' })).toThrow(/email/)
    expect(() => readWaitlist({ email: 'a@b.co', phone: 'call me' })).toThrow(/phone/)
  })
  it('keeps the venue, and the chain size only for a chain', () => {
    const v = { email: 'a@b.co', name: ' Maria  Ivanova ', venueName: 'Lumen House', country: 'Bulgaria', city: 'Sofia', chainSize: '4-5' }
    expect(readWaitlist({ ...v, venueType: 'hotel_chain' })).toEqual({ email: 'a@b.co', name: 'Maria Ivanova', venue_name: 'Lumen House', country: 'Bulgaria', city: 'Sofia', venue_type: 'hotel_chain', chain_size: '4-5' })
    expect(readWaitlist({ ...v, venueType: 'hotel' })?.chain_size).toBeNull()
  })
  it('refuses choices that are not on the form', () => {
    expect(() => readWaitlist({ email: 'a@b.co', venueType: 'castle' })).toThrow(/type/)
    expect(() => readWaitlist({ email: 'a@b.co', venueType: 'hotel_chain', chainSize: '99' })).toThrow(/how many/)
    expect(() => readWaitlist({ email: 'a@b.co', city: 'x'.repeat(121) })).toThrow(/long/)
  })
  it('offers the same choices as the form', () => {
    expect(FORM_TYPES.map(([v]) => v)).toEqual(VENUE_TYPES)
    expect(FORM_SIZES.map(([v]) => v)).toEqual(CHAIN_SIZES)
  })
  it('ignores bots that fill the hidden field', () => {
    expect(readWaitlist({ email: 'a@b.co', website: 'http://spam' })).toBeNull()
  })
})
