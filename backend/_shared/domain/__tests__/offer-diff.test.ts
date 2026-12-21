// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { diffLine, offerDiff } from '../offer-diff.ts'
import { priceSelection } from '../pricing.ts'
import { nudgeFor } from '../upsell.ts'
import { initialState } from '../flow.ts'
import type { Catalog } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const base = { date: '2027-03-11', startTime: '09:00', endTime: '17:00', guests: 15, spaceId: 'v_1774878922902', setupStyleId: 'setup_theater' }
const coffee = seed.presetMenus.find((m) => m.pricing === 'per_person' && /coffee/i.test(m.name.en ?? ''))!

describe('change requests', () => {
  it('lists what was added, removed and changed', () => {
    const before = priceSelection(seed, { ...base, menus: [{ menuId: coffee.id, qty: 15 }] })
    const after = priceSelection(seed, { ...base, guests: 25, menus: [{ menuId: coffee.id, qty: 25 }], extras: [{ extraId: seed.extras[0].id, qty: 1 }] })
    const d = offerDiff(before.lines, after.lines)
    expect(d.find((r) => r.section === 'fnb')).toMatchObject({ kind: 'changed', fromQty: 15, toQty: 25 })
    expect(d.some((r) => r.kind === 'added' && r.section === 'extras')).toBe(true)
    const removed = offerDiff(after.lines, before.lines)
    expect(removed.some((r) => r.kind === 'removed' && r.section === 'extras')).toBe(true)
    const txt = d.map((r) => diffLine(r, (c) => `€${c / 100}`, (l) => l.en ?? '')).join('\n')
    expect(txt).toMatch(/15 → 25/)
  })
  it('no changes, no rows', () => {
    const q = priceSelection(seed, { ...base, menus: [{ menuId: coffee.id, qty: 15 }] })
    expect(offerDiff(q.lines, q.lines)).toEqual([])
  })
})

describe("Joe's nudges", () => {
  it('after picking a hall for a day meeting, suggests food with one tap', () => {
    const s = { ...initialState('en', base), step: 'space' as const, brief: { text: 'team meeting', eventTypeId: undefined } }
    const n = nudgeFor(seed, s as never, 'space')
    expect(n?.add?.kind).toBeDefined()
    expect(n?.text.en).toMatch(/^15 of you for 8 hours\?/)
  })
  it('no hall yet, no nudge', () => {
    const s = { ...initialState('en', { ...base, spaceId: undefined }), step: 'space' as const }
    expect(nudgeFor(seed, s as never, 'space')).toBeUndefined()
  })
})
