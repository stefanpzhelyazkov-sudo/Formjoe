import { beforeEach, describe, expect, it } from 'vitest'
import { maySignUp, SIGNUP_OPEN } from './launch'

describe.skipIf(SIGNUP_OPEN)('sign-up before launch', () => {
  beforeEach(() => localStorage.clear())
  it('is closed to visitors', () => expect(maySignUp('')).toBe(false))
  it('stays open for team invites', () => {
    expect(maySignUp('?invite=abc')).toBe(true)
    expect(maySignUp('?next=' + encodeURIComponent('/app/onboarding?invite=abc'))).toBe(true)
  })
  it('remembers a tester', () => {
    expect(maySignUp('?early=joe')).toBe(true)
    expect(maySignUp('')).toBe(true)
  })
})
