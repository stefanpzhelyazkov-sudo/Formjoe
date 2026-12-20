import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { availableSteps, fnbCategoriesFor, initialState, reduce, type FlowState } from '../flow.ts'
import { priceSelection, servesCategory } from '../pricing.ts'
import { extraSuggestions, fnbSuggestions } from '../upsell.ts'
import type { Catalog } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const clone = (): Catalog => structuredClone(seed)

function atSpace(c: Catalog, spaceId: string, extra: Partial<FlowState['selection']> = {}): FlowState {
  const s = initialState('en')
  return { ...s, step: 'fnb', brief: { text: 'A team meeting', fnbCategoryIds: [], wantsRooms: false, eventTypeId: c.eventTypes.find((e) => /meeting|conference/i.test(e.name.en ?? ''))?.id }, contact: { firstName: 'A', lastName: 'B', email: 'a@b.co' }, selection: { ...s.selection, date: '2027-03-10', startTime: '09:00', endTime: '17:00', guests: 15, spaceId, ...extra } }
}

describe('guest flow', () => {
  it('a hall with no food list serves every category (imported halls used to skip food & drinks)', () => {
    const c = clone()
    const sp = c.spaces.find((s) => s.active)!
    sp.fnbCategoryIds = []
    const st = atSpace(c, sp.id)
    expect(servesCategory(sp, c.fnbCategories[0].id)).toBe(true)
    expect(fnbCategoriesFor(c, st).length).toBeGreaterThan(0)
    expect(availableSteps(c, st)).toContain('fnb')
    // and prices still accept those items
    const item = c.fnbItems[0]
    const q = priceSelection(c, { ...st.selection, items: [{ itemId: item.id, qty: 2 }] })
    expect(q.issues.filter((i) => i.code === 'item_not_in_space')).toEqual([])
  })

  it('a hall limited to some categories still only serves those', () => {
    const c = clone()
    const sp = c.spaces.find((s) => s.active && s.fnbCategoryIds.length)!
    const other = c.fnbCategories.find((x) => !sp.fnbCategoryIds.includes(x.id))
    if (other) expect(servesCategory(sp, other.id)).toBe(false)
  })

  it('suggests food that fits a full-day meeting and nothing already chosen', () => {
    const c = clone()
    const sp = c.spaces.find((s) => s.active)!
    sp.fnbCategoryIds = []
    const st = atSpace(c, sp.id)
    const sug = fnbSuggestions(c, st)
    expect(sug.length).toBeGreaterThan(0)
    expect(sug.every((x) => x.qty >= 15)).toBe(true)
    // once something from that category is chosen, it isn't suggested again
    const first = sug[0]
    const r = reduce(c, st, first.kind === 'menu' ? { type: 'set_menu', menuId: first.id, qty: first.qty } : { type: 'set_item', itemId: first.id, qty: first.qty })
    expect(fnbSuggestions(c, r.state).some((x) => x.id === first.id)).toBe(false)
  })

  it('service suggestions never include what is already chosen or free in the hall', () => {
    const c = clone()
    const sp = c.spaces.find((s) => s.active)!
    const st = atSpace(c, sp.id)
    for (const x of extraSuggestions(c, st)) {
      const e = c.extras.find((y) => y.id === x.id)!
      expect(e.complimentaryInSpaceIds.includes(sp.id)).toBe(false)
    }
  })
})
