import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { initialState, linkGreeting, mergeIntoEvent, startAtTask, type FlowState } from '../flow.ts'
import type { Catalog } from '../types.ts'

const c: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const space = c.spaces.find((s) => s.active)!

function link(scope: FlowState['scope'], purpose?: string[], extra: Partial<FlowState> = {}): FlowState {
  const s = initialState('en', { date: '2027-03-12', startTime: '10:00', endTime: '16:00', guests: 40, spaceId: space.id }, scope)
  return { ...s, contact: { firstName: 'Ana', lastName: 'K', email: 'ana@x.bg' }, linkOptions: { purpose, invitedBy: 'Maria' }, ...extra }
}

describe('client links with a purpose', () => {
  it('a catering-only link with details filled in skips the details form', () => {
    const s = startAtTask(c, link(['basics', 'fnb', 'review'], ['fnb']))
    expect(s.step).toBe('fnb')
  })

  it('without the details it still asks for them', () => {
    const s0 = link(['basics', 'fnb', 'review'], ['fnb'])
    const s = startAtTask(c, { ...s0, selection: { ...s0.selection, date: '' } })
    expect(s.step).toBe('basics')
  })

  it('greets the client personally with what to do and the event facts', () => {
    const g = linkGreeting(c, link(['basics', 'fnb', 'review'], ['fnb']))!
    expect(g.en).toContain('Maria from')
    expect(g.en).toContain('choose the food and drinks')
    expect(g.en).toContain('40 guests')
    expect(g.en).toContain(space.name.en!)
    expect(g.bg).toContain('Maria от')
  })

  it('an accommodation link talks about the stay and its nights', () => {
    const s = link(['basics', 'rooms', 'review'], ['rooms'])
    const g = linkGreeting(c, { ...s, linkOptions: { ...s.linkOptions, nights: 2 } })!
    expect(g.en).toContain('pick rooms for your stay')
    expect(g.en).toContain('2 nights')
  })

  it('the public page has no link greeting', () => {
    expect(linkGreeting(c, initialState('en'))).toBeUndefined()
  })

  it('adding to an event replaces only the chosen part', () => {
    const parent = { date: '2027-03-12', startTime: '10:00', endTime: '16:00', guests: 40, spaceId: 'a', setupStyleId: 's', extras: [{ extraId: 'e', qty: 1 }], items: [{ itemId: 'old', qty: 5 }] }
    const child = { ...parent, spaceId: 'b', items: [{ itemId: 'new', qty: 40 }], menus: [{ menuId: 'm', qty: 40 }], extras: [] }
    const out = mergeIntoEvent(parent, child, ['fnb'])
    expect(out.items).toEqual([{ itemId: 'new', qty: 40 }])
    expect(out.menus).toEqual([{ menuId: 'm', qty: 40 }])
    expect(out.spaceId).toBe('a')
    expect(out.extras).toEqual([{ extraId: 'e', qty: 1 }])
  })
})
