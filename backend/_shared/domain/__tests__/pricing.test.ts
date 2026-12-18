// @vitest-environment node
/**
 * Trust gate: the engine must reproduce real offers sent by the legacy FormJoe
 * (Kitchen59, Oct 2026) from the migrated catalog — line by line, to the cent.
 * Known, intentional difference: the legacy service fee treated a net amount as
 * gross (it charged 7% ÷ 1.2 ≈ 5.83%). v2 charges the stated 7% + VAT.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { durationHours, priceSelection, weekdayOf } from '../pricing.ts'
import type { Catalog, FnbItem } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const clone = (): Catalog => structuredClone(seed)

const GREEN = 'v_1774878922902'
const ROOFTOP_EXCL = 'v_1774966243624'
const VITOSHA_PART = 'v_1774942863812'
const eur = (c: number) => Math.round(c) / 100

describe('time helpers', () => {
  it('handles durations across midnight', () => {
    expect(durationHours('09:30', '12:30')).toBe(3)
    expect(durationHours('18:00', '00:00')).toBe(6)
    expect(durationHours('22:00', '02:00')).toBe(4)
  })
  it('gets the weekday of a calendar date', () => {
    expect(weekdayOf('2026-10-30')).toBe(5) // Friday
    expect(weekdayOf('2026-11-14')).toBe(6) // Saturday
  })
})

describe('legacy offer — Green Room conference, 20 pax (sent 2026-10-06, €1,092.50)', () => {
  const offer = priceSelection(seed, {
    date: '2026-11-14', startTime: '09:30', endTime: '12:30', guests: 20,
    spaceId: GREEN, setupStyleId: 'setup_theater',
    extras: [
      { extraId: 'svc_1774869021462', qty: 1 }, // smart flipchart — included in Green Room
      { extraId: 'svc_1774869010306', qty: 1 }, // flipchart
      { extraId: 'svc_1774869603580', qty: 1 }, // pointer
    ],
    menus: [
      { menuId: 'cat_mu3vdpmds8od_1789549186549_0', qty: 20, dishIds: ['d_1789549186549_0_1_2', 'd_1789549186549_0_2_4', 'd_1789549186549_0_3_3'] },
      { menuId: 'cc1', qty: 20 },
    ],
    items: [
      { itemId: 'cb_1789549567031', qty: 20 },
      { itemId: 'cb_1789549567637', qty: 20 },
      { itemId: 'cb_1791200453933', qty: 5 },
    ],
  })

  it('matches the legacy total exactly', () => {
    expect(eur(offer.totals.gross)).toBe(1092.5)
    expect(eur(offer.totals.net)).toBe(910.42) // legacy 910.4166…
    expect(offer.totals.byVatRate.map((b) => b.rate)).toEqual([20])
  })

  it('matches each legacy line (net)', () => {
    const net = (ref: string) => eur(offer.lines.find((l) => l.ref === ref)!.net)
    expect(net(GREEN)).toBe(175) // 3h × €70
    expect(net('svc_1774869010306')).toBe(16.67)
    expect(net('svc_1774869603580')).toBe(8.33)
    expect(net('cat_mu3vdpmds8od_1789549186549_0')).toBe(560) // 20 × €28.00
    expect(net('cc1')).toBe(75)
    expect(offer.lines.find((l) => l.ref === 'svc_1774869021462')).toMatchObject({ complimentary: true, gross: 0 })
  })

  it('shows the chosen dishes on the menu line', () => {
    expect(offer.lines.find((l) => l.ref === 'cat_mu3vdpmds8od_1789549186549_0')!.detail!.en).toContain('Horiatiki')
  })

  it('flags what the legacy app let through', () => {
    const codes = offer.issues.map((i) => `${i.code}:${i.ref}`)
    expect(codes).toContain('below_min_qty:cb_1791200453933') // 5 fruit, minimum 10
    expect(codes).toContain('below_min_people:cat_mu3vdpmds8od_1789549186549_0') // Talents menu is 25+
    expect(offer.issues).toHaveLength(2)
  })
})

describe('legacy offer — Rooftop59 exclusive wedding, 100 pax, Friday (sent 2026-10-10)', () => {
  // The four drinks on this offer were later deleted from the legacy catalog; re-add them at the prices quoted.
  const catalog = clone()
  const drink = (id: string, name: string, gross: number): FnbItem => ({
    id, categoryId: 'drinks', name: { en: name }, description: {}, price: { amount: gross, vatRate: 20, includesVat: true },
    unit: 'piece', dietary: [], sort: 0,
  })
  catalog.fnbItems.push(drink('corona', 'Corona', 420), drink('onlemon', 'On Lemon', 430), drink('redbull', 'Red Bull', 470), drink('wine', 'Glass of Wine', 500))

  const offer = priceSelection(catalog, {
    date: '2026-10-30', startTime: '18:00', endTime: '22:30', guests: 100,
    spaceId: ROOFTOP_EXCL, setupStyleId: 'setup_cocktail', overtimeHours: 2,
    menus: [{ menuId: 'cm_1774648075908', qty: 100 }, { menuId: 'cm_1775118158403', qty: 101 }],
    items: ['corona', 'onlemon', 'redbull', 'wine'].map((itemId) => ({ itemId, qty: 125 })),
    extras: [
      { extraId: 'mic', qty: 2 },
      { extraId: 'dj', qty: 1 },
      { extraId: 'svc_1784037412601', optionId: 'o_1785745752213', qty: 10 },
      { extraId: 'streaming', qty: 1 },
    ],
    rooms: [
      { roomTypeId: 'r_1776237883018', occupancy: 'single', rooms: 10, nights: 2 },
      { roomTypeId: 'r_1776237883018', occupancy: 'double', rooms: 5, nights: 2 },
    ],
  })
  const byRef = (ref: string) => offer.lines.filter((l) => l.ref === ref)

  it('matches every legacy line except the service fee (net, to the cent)', () => {
    expect(eur(byRef(ROOFTOP_EXCL)[0].net)).toBe(1166.67)
    expect(eur(byRef(`${ROOFTOP_EXCL}:min_drinks`)[0].net)).toBe(270.84) // legacy 270.8367
    expect(eur(byRef(`${ROOFTOP_EXCL}:overtime`)[0].net)).toBe(213.33) // 2 × 106.67
    expect(eur(byRef('dj')[0].net)).toBe(375)
    expect(eur(byRef('svc_1784037412601')[0].net)).toBe(225)
    expect(byRef('mic')[0].complimentary).toBe(true)
    expect(eur(byRef('cm_1774648075908')[0].net)).toBe(2000)
    expect(eur(byRef('cm_1775118158403')[0].net)).toBe(1010)
    const rooms = byRef('r_1776237883018')
    expect(rooms.map((r) => [r.qty, eur(r.net), r.vatRate])).toEqual([[20, 1960, 9], [10, 980, 9]])
  })

  it('applies the Friday minimum beverage spend as a shortfall only', () => {
    expect(eur(offer.meta.minDrinkSpend!)).toBe(2166.67)
    expect(eur(offer.meta.drinksNet)).toBe(1895.83)
  })

  it('charges the stated 7% service fee on F&B net, plus VAT', () => {
    const fee = byRef('fee:fee_service_7')[0]
    expect(eur(fee.net)).toBe(343.41) // 7% × €4,905.83 (legacy charged €286.17)
    expect(fee.vatRate).toBe(20)
  })

  it('splits VAT 20% / 9% and sums lines exactly', () => {
    const t = offer.totals
    expect(t.byVatRate.map((b) => b.rate)).toEqual([20, 9])
    expect(eur(t.byVatRate[1].vat)).toBe(264.6) // legacy vat9 = 264.60
    expect(t.gross).toBe(offer.lines.reduce((s, l) => s + l.gross, 0))
    // Everything except the fee: legacy €11,792.60 (float, rounded once at the end);
    // v2 rounds each line to the cent, so it may differ by at most a cent.
    const nonFee = t.gross - byRef('fee:fee_service_7')[0].gross
    expect(Math.abs(nonFee - 1179260)).toBeLessThanOrEqual(1)
    expect(eur(t.gross)).toBe(12204.7) // legacy €12,136.01 + the corrected fee
    expect(offer.issues).toEqual([])
  })
})

describe('hourly pricing rules', () => {
  const at = (h: [string, string]) =>
    priceSelection(seed, { date: '2026-11-10', startTime: h[0], endTime: h[1], guests: 40, spaceId: VITOSHA_PART, setupStyleId: 'setup_theater' })
  it('never goes below the minimum charge', () => {
    const l = at(['10:00', '12:00']).lines[0]
    expect(eur(l.gross)).toBe(550)
    expect(l.label.en).toContain('minimum charge')
  })
  it('applies the best discount tier reached', () => {
    // 6h × €170 × (1 − 33.82%) = €675.04
    expect(eur(at(['09:30', '15:30']).lines[0].gross)).toBe(675.04)
  })
  it('flags times outside the availability window', () => {
    expect(at(['16:00', '19:00']).issues.map((i) => i.code)).toContain('outside_hours')
  })
})

describe('validation', () => {
  it('flags capacity per setup, not just the room maximum', () => {
    const o = priceSelection(seed, { date: '2026-11-10', startTime: '10:00', endTime: '12:00', guests: 20, spaceId: GREEN, setupStyleId: 'setup_u_shape' })
    expect(o.issues.find((i) => i.code === 'over_capacity')?.message).toContain('12')
  })
  it('refuses unconfigured spaces', () => {
    const o = priceSelection(seed, { date: '2026-11-10', startTime: '12:00', endTime: '14:00', guests: 20, spaceId: 'v_1793111250360' })
    expect(o.issues.map((i) => i.code)).toContain('space_inactive')
  })
  it('adds breakfast per person at the standard rate', () => {
    const o = priceSelection(seed, { date: '2026-11-10', startTime: '10:00', endTime: '12:00', guests: 2, rooms: [{ roomTypeId: 'r1', occupancy: 'double', rooms: 1, nights: 1, breakfast: true }] })
    expect(o.lines.map((l) => [eur(l.net), l.vatRate])).toEqual([[79, 9], [26, 20]])
  })
})
