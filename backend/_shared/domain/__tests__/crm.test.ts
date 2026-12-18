// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { addDays, canRespond, linkState, linkUsable, offerState, pipelineTotals, stageOf, winRate, type LinkRow } from '../crm.ts'

const NOW = '2027-03-10T12:00:00.000Z'
const PAST = '2027-03-01T00:00:00.000Z'
const FUTURE = '2027-04-01T00:00:00.000Z'
const link = (x: Partial<LinkRow> = {}): LinkRow => ({ status: 'draft', ...x })

describe('links', () => {
  it('reports what a link is doing', () => {
    expect(linkState(link(), NOW)).toBe('not_opened')
    expect(linkState(link({ opened_at: PAST }), NOW)).toBe('opened')
    expect(linkState(link({ status: 'in_progress', opened_at: PAST }), NOW)).toBe('in_progress')
    expect(linkState(link({ status: 'in_progress', expires_at: PAST }), NOW)).toBe('expired')
    expect(linkState(link({ status: 'submitted', expires_at: PAST }), NOW)).toBe('submitted') // submitted links don't expire
    expect(linkState(link({ status: 'submitted', accepted_at: PAST }), NOW)).toBe('accepted')
    expect(linkState(link({ status: 'confirmed', revoked_at: PAST }), NOW)).toBe('revoked')
    expect(linkState(link({ archived_at: PAST, revoked_at: PAST }), NOW)).toBe('archived')
  })

  it('lets a client in only while the link is valid', () => {
    expect(linkUsable(link({ expires_at: FUTURE }), NOW)).toEqual({ ok: true })
    expect(linkUsable(link({ expires_at: PAST }), NOW)).toEqual({ ok: false, reason: 'expired' })
    expect(linkUsable(link({ revoked_at: PAST }), NOW)).toEqual({ ok: false, reason: 'revoked' })
    expect(linkUsable(link({ archived_at: PAST }), NOW)).toEqual({ ok: false, reason: 'archived' })
    // A submitted client can always come back to see their request, even if archived.
    expect(linkUsable(link({ status: 'submitted', archived_at: PAST, expires_at: PAST }), NOW)).toEqual({ ok: true })
  })
})

describe('offers', () => {
  it('expire only while unanswered', () => {
    expect(offerState({ status: 'sent', expires_at: PAST }, NOW)).toBe('expired')
    expect(offerState({ status: 'viewed', expires_at: FUTURE }, NOW)).toBe('viewed')
    expect(offerState({ status: 'accepted', expires_at: PAST }, NOW)).toBe('accepted')
    expect(canRespond({ status: 'viewed', expires_at: FUTURE }, NOW)).toBe(true)
    expect(canRespond({ status: 'superseded' }, NOW)).toBe(false)
    expect(addDays('2027-03-10T12:00:00.000Z', 14)).toBe('2027-03-24T12:00:00.000Z')
  })
})

describe('pipeline', () => {
  it('places every inquiry in one stage', () => {
    expect(stageOf(link(), null, NOW)).toBe('lead')
    expect(stageOf(link({ status: 'submitted' }), { status: 'viewed', expires_at: FUTURE }, NOW)).toBe('offer_sent')
    expect(stageOf(link({ status: 'submitted' }), { status: 'sent', expires_at: PAST }, NOW)).toBe('lost')
    expect(stageOf(link({ status: 'submitted' }), { status: 'changes_requested' }, NOW)).toBe('changes')
    expect(stageOf(link({ status: 'submitted', accepted_at: PAST }), { status: 'accepted' }, NOW)).toBe('accepted')
    expect(stageOf(link({ status: 'confirmed' }), { status: 'accepted' }, NOW)).toBe('won')
    expect(stageOf(link({ status: 'declined' }), null, NOW)).toBe('lost')
    expect(stageOf(link({ status: 'in_progress', expires_at: PAST }), null, NOW)).toBe('lost')
  })

  it('sums stages and the win rate', () => {
    const t = pipelineTotals([
      { stage: 'won', valueGross: 100000 },
      { stage: 'won', valueGross: 50000 },
      { stage: 'lost', valueGross: 20000 },
      { stage: 'offer_sent', valueGross: 70000 },
    ])
    expect(t.won).toEqual({ count: 2, value: 150000 })
    expect(t.offer_sent.value).toBe(70000)
    expect(winRate(t)).toBe(67)
    expect(winRate(pipelineTotals([]))).toBeNull()
  })
})
