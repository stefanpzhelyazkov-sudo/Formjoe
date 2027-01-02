import { describe, expect, it } from 'vitest'
import { noticeRule, recipientsFor } from '../notices.ts'

const team = [{ userId: 'a', email: 'Owner@K59.bg' }, { userId: 'b', email: 'sales@k59.bg' }, { userId: 'c', email: 'kristina@k59.bg' }]

describe('notifications', () => {
  it('starts from the old lists: whole team + notify emails for new requests, kitchen list for the function sheet', () => {
    expect(recipientsFor(noticeRule(undefined, 'new_request', { notify: ['events@k59.bg'] }), team).sort()).toEqual(['events@k59.bg', 'kristina@k59.bg', 'owner@k59.bg', 'sales@k59.bg'])
    expect(recipientsFor(noticeRule(undefined, 'function_sheet', { kitchen: ['chef@k59.bg', 'nope'] }), team)).toEqual(['chef@k59.bg'])
  })
  it('sends answers to whoever handles the request', () => {
    expect(recipientsFor(noticeRule(undefined, 'client_response'), team, 'b')).toEqual(['sales@k59.bg'])
  })
  it('a request nobody handles yet goes to the whole team', () => {
    expect(recipientsFor(noticeRule(undefined, 'change_request'), team, null)).toHaveLength(3)
  })
  it('chosen members, outside addresses and off', () => {
    const n = { ops_sheet: { members: ['c'], emails: ['Reception@K59.bg'] }, change_request: { on: false } }
    expect(recipientsFor(noticeRule(n, 'ops_sheet'), team).sort()).toEqual(['kristina@k59.bg', 'reception@k59.bg'])
    expect(recipientsFor(noticeRule(n, 'change_request'), team, 'b')).toEqual([])
  })
  it('sheets never go to "the handler" even if saved that way', () => {
    expect(noticeRule({ function_sheet: { handler: true } }, 'function_sheet').handler).toBe(false)
  })
})
