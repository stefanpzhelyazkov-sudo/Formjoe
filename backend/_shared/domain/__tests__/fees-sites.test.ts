// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { extrasFor } from '../flow.ts'
import { priceSelection, type Selection } from '../pricing.ts'
import { catalogAt } from '../sites.ts'
import type { Catalog, Fee } from '../types.ts'
import { normalizeFee } from '../fees.ts'

const base: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const fee = base.fees[0]
const hall = base.spaces.find((s) => fee.when.spaceIds.includes(s.id) && s.active)!
const item = base.fnbItems.find((i) => i.price.amount > 0)!
const sel: Selection = { date: '2027-03-10', startTime: '10:00', endTime: '14:00', guests: 20, spaceId: hall.id, setupStyleId: hall.setups[0]?.setupStyleId, items: [{ itemId: item.id, qty: 20 }], menus: [], extras: [], rooms: [] }
const REF = `fee:${fee.id}`
const feeLine = (c: Catalog, s: Selection) => priceSelection(c, s).lines.find((l) => l.ref === REF)
const fnbNet = (c: Catalog, s: Selection) => priceSelection(c, s).lines.filter((l) => l.section === 'fnb').reduce((a, l) => a + l.net, 0)
const withFee = (x: Partial<Fee>): Catalog => ({ ...base, fees: base.fees.map((f) => (f.id === fee.id ? { ...f, ...x } : f)) })
const other = base.spaces.find((s) => !fee.when.spaceIds.includes(s.id) && s.active && s.setups.length)!

describe('fees are the venue’s own charges', () => {
  it('the imported Kitchen59 service fee is automatic, 7% of food and drinks, in its halls only', () => {
    expect(fee.charge).toMatchObject({ kind: 'percent', value: 7, of: 'fnb' })
    expect(feeLine(base, sel)!.net).toBe(Math.round((fnbNet(base, sel) * 7) / 100))
    expect(feeLine(base, { ...sel, spaceId: other.id, setupStyleId: other.setups[0].setupStyleId })).toBeUndefined()
  })
  it('any percentage is allowed, even 10000%', () => {
    const c = withFee({ charge: { kind: 'percent', value: 10000, of: 'fnb', vatRate: 20 } })
    expect(feeLine(c, sel)!.net).toBe(fnbNet(c, sel) * 100)
  })
  it('conditions: only for the event types, days and guest counts set', () => {
    const wedding = base.eventTypes[0].id
    const c = withFee({ when: { ...fee.when, eventTypeIds: [wedding], weekdays: [3], minGuests: 15 } })
    expect(feeLine(c, sel)).toBeUndefined() // no event type
    expect(feeLine(c, { ...sel, eventTypeId: wedding })).toBeDefined() // Wednesday, 20 guests
    expect(feeLine(c, { ...sel, eventTypeId: wedding, guests: 10 })).toBeUndefined()
    expect(feeLine(c, { ...sel, eventTypeId: wedding, date: '2027-03-11' })).toBeUndefined() // Thursday
  })
  it('the team can waive an automatic fee on one event, or add a manual fee', () => {
    expect(feeLine(base, { ...sel, fees: { waived: [fee.id] } })).toBeUndefined()
    const manual = withFee({ auto: false })
    expect(feeLine(manual, sel)).toBeUndefined()
    expect(feeLine(manual, { ...sel, fees: { added: [fee.id] } })).toBeDefined()
  })
  it('fixed fees per guest and per hour after a time', () => {
    const perGuest = withFee({ charge: { kind: 'fixed', price: { amount: 500, vatRate: 20, includesVat: true }, per: 'guest' } })
    expect(feeLine(perGuest, sel)).toMatchObject({ qty: 20, gross: 10000 })
    const late = withFee({ charge: { kind: 'fixed', price: { amount: 10000, vatRate: 20, includesVat: true }, per: 'hour_after' }, when: { ...fee.when, endsAfter: '13:00' } })
    expect(feeLine(late, sel)).toMatchObject({ qty: 1, gross: 10000 })
  })
  it('switched off or absent: nothing is charged, and clients never see fees as options', () => {
    expect(feeLine(withFee({ active: false }), sel)).toBeUndefined()
    expect(priceSelection({ ...base, fees: [] }, sel).lines.some((l) => l.section === 'fees')).toBe(false)
    expect(extrasFor(base, hall.id).some((x) => x.id === fee.id)).toBe(false)
  })
  it('normalizes AI input: unknown halls dropped, per-hour-after needs a time', () => {
    const ok = normalizeFee(base, { name: { en: 'Late' }, charge: { kind: 'fixed', price: { eur: 100, vatIncluded: true }, per: 'hour_after' }, when: { endsAfter: '23:00', spaceIds: [hall.id, 'ghost'] } }, { id: 'x', sort: 0 })
    expect('fee' in ok && ok.fee.when.spaceIds).toEqual([hall.id])
    expect(normalizeFee(base, { name: { en: 'Late' }, charge: { kind: 'fixed', price: { eur: 100 }, per: 'hour_after' } }, { id: 'y', sort: 0 })).toHaveProperty('error')
  })
})

describe('sites share one catalog with overrides', () => {
  const loc = 'loc_roof'
  const hiddenItem = base.fnbItems.find((i) => i.id !== item.id)!
  const c: Catalog = {
    ...base,
    locations: [{ id: loc, tenantId: base.tenant.id, name: { en: 'Rooftop' }, description: {}, images: [], sort: 0, active: true }],
    spaces: base.spaces.map((s) => (s.id === hall.id ? { ...s, locationId: loc } : s)),
    locationOverrides: [
      { id: 'o1', tenantId: base.tenant.id, locationId: loc, kind: 'fnb_item', itemId: item.id, price: { ...item.price, amount: item.price.amount * 2 }, hidden: false },
      { id: 'o2', tenantId: base.tenant.id, locationId: loc, kind: 'fnb_item', itemId: hiddenItem.id, hidden: true },
    ],
  }
  it('a site price replaces the shared price at that site only', () => {
    expect(Math.abs(fnbNet(c, sel) - fnbNet(base, sel) * 2)).toBeLessThanOrEqual(1)
    const s2 = { ...sel, spaceId: other.id, setupStyleId: other.setups[0].setupStyleId }
    expect(fnbNet(c, s2)).toBe(fnbNet(base, s2))
  })
  it('an item hidden at a site is not sold there', () => {
    expect(catalogAt(c, loc).fnbItems.some((x) => x.id === hiddenItem.id)).toBe(false)
    expect(catalogAt(c, undefined).fnbItems.some((x) => x.id === hiddenItem.id)).toBe(true)
    expect(catalogAt(c, undefined)).toBe(c)
  })
})
