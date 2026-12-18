// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { planState } from '../billing.ts'

describe('plan state', () => {
  const now = '2027-01-01T12:00:00Z'
  it('counts trial days and warns in the last week', () => {
    expect(planState('trial', '2027-01-21T12:00:00Z', now)).toMatchObject({ status: 'trial', daysLeft: 20 })
    expect(planState('trial', '2027-01-05T12:00:00Z', now)).toMatchObject({ status: 'trial_ending', daysLeft: 4 })
    expect(planState('trial', '2026-12-30T12:00:00Z', now)).toMatchObject({ status: 'trial_ended', daysLeft: 0 })
  })
  it('paid and paused plans have no countdown; unknown plans read as trial', () => {
    expect(planState('pro', '2026-01-01', now)).toMatchObject({ status: 'active', label: 'Pro', daysLeft: null })
    expect(planState('paused', null, now).status).toBe('paused')
    expect(planState('weird', null, now)).toMatchObject({ plan: 'trial', status: 'trial' })
  })
})
