// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { extrasFor } from '../flow.ts'
import { priceSelection, type Selection } from '../pricing.ts'
import { catalogAt } from '../sites.ts'
import type { Catalog, Extra } from '../types.ts'

const base: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const fee = base.extras.find((x) => x.percent)!
const hall = base.spaces.find((s) => fee.spaceIds.includes(s.id) && s.active)!
const item = base.fnbItems.find((i) => i.price.amount > 0)!
const sel: Selection = { date: '2027-03-10', startTime: '10:00', endTime: '14:00', guests: 20, spaceId: hall.id, setupStyleId: hall.setups[0]?.setupStyleId, items: [{ itemId: item.id, qty: 20 }], menus: [], extras: [], rooms: [] }
const feeLine = (c: Catalog, s: Selection) => priceSelection(c, s).lines.find((l) => l.ref === fee.id)
const fnbNet = (c: Catalog, s: Selection) => priceSelection(c, s).lines.filter((l) => l.section === 'fnb').reduce((a, l) => a + l.net, 0)

const withExtra = (x: Partial<Extra>): Catalog => ({ ...base, extras: base.extras.map((e) => (e.id === fee.id ? { ...e, ...x } : e)) })

describe('service fee is an ordinary add-on', () => {
  it('an always-added percentage is charged on food and drinks', () => {
    const l = feeLine(base, sel)!
    expect(l.net).toBe(Math.round((fnbNet(base, sel) * 7) / 100))
    expect(l.section).toBe('fees')
  })
  it('any percentage is allowed, even 10000%', () => {
    const c = withExtra({ percent: { value: 10000, of: 'fnb' } })
    expect(feeLine(c, sel)!.net).toBe(fnbNet(c, sel) * 100)
  })
  it('staff can waive an always-added fee on one event', () => {
    expect(feeLine(base, { ...sel, waivedExtras: [fee.id] })).toBeUndefined()
  })
  it('a staff add-on is only charged when the team adds it, and clients never see it', () => {
    const c = withExtra({ addedBy: 'staff' })
    expect(feeLine(c, sel)).toBeUndefined()
    expect(feeLine(c, { ...sel, extras: [{ extraId: fee.id, qty: 1 }] })).toBeDefined()
    expect(extrasFor(c, hall.id).some((x) => x.id === fee.id)).toBe(false)
    expect(extrasFor(c, hall.id, 'any').some((x) => x.id === fee.id)).toBe(true)
  })
  it('a venue without a fee charges none', () => {
    const c = { ...base, extras: base.extras.filter((x) => !x.percent) }
    expect(priceSelection(c, sel).lines.some((l) => l.section === 'fees')).toBe(false)
  })
  it('can be based on the hall hire instead', () => {
    const c = withExtra({ percent: { value: 10, of: 'space' } })
    const spaceNet = priceSelection(c, sel).lines.filter((l) => l.section === 'space' && !l.ref.endsWith(':min_drinks')).reduce((a, l) => a + l.net, 0)
    expect(feeLine(c, sel)!.net).toBe(Math.round(spaceNet / 10))
  })
})

describe('sites share one catalog with overrides', () => {
  const loc = 'loc_roof'
  const c: Catalog = {
    ...base,
    locations: [{ id: loc, tenantId: base.tenant.id, name: { en: 'Rooftop' }, description: {}, images: [], sort: 0, active: true }],
    spaces: base.spaces.map((s) => (s.id === hall.id ? { ...s, locationId: loc } : s)),
    locationOverrides: [
      { id: 'o1', tenantId: base.tenant.id, locationId: loc, kind: 'fnb_item', itemId: item.id, price: { ...item.price, amount: item.price.amount * 2 }, hidden: false },
      { id: 'o2', tenantId: base.tenant.id, locationId: loc, kind: 'extra', itemId: fee.id, hidden: true },
    ],
  }
  it('a site price replaces the shared price at that site only', () => {
    expect(Math.abs(fnbNet(c, sel) - fnbNet(base, sel) * 2)).toBeLessThanOrEqual(1)
    const other = base.spaces.find((s) => s.id !== hall.id && s.active && s.setups.length)!
    const s2 = { ...sel, spaceId: other.id, setupStyleId: other.setups[0].setupStyleId }
    expect(fnbNet(c, s2)).toBe(fnbNet(base, s2))
  })
  it('an item hidden at a site is not sold there', () => {
    expect(feeLine(c, sel)).toBeUndefined()
    expect(catalogAt(c, loc).extras.some((x) => x.id === fee.id)).toBe(false)
    expect(catalogAt(c, undefined)).toBe(c)
  })
})
