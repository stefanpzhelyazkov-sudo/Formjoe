import { describe, expect, it } from 'vitest'
import { readWaitlist } from '../waitlist.ts'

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
  it('ignores bots that fill the hidden field', () => {
    expect(readWaitlist({ email: 'a@b.co', website: 'http://spam' })).toBeNull()
  })
})
