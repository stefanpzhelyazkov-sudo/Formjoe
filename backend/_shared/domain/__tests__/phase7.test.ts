// @vitest-environment node
/**
 * Phase 7 data model: locations, service categories, packages, price periods, closed dates.
 * Built on the real Kitchen59 catalog so the new rules are checked against real prices.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyPatch } from '../catalog-patch.ts'
import { catalogFromRows, CATALOG_TABLES, packageToRow, rateSeasonToRow, blackoutToRow, locationToRow, serviceCategoryToRow, spaceToRows, extraToRow } from '../db.ts'
import { extractBriefHeuristic, initialState, matchSpaces, reduce, type FlowState } from '../flow.ts'
import { priceSelection, type Selection } from '../pricing.ts'
import type { Catalog, Package } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const clone = (): Catalog => structuredClone(seed)

const GREEN = 'v_1774878922902' // hourly €70/h gross, coffee breaks served
const ROOFTOP = 'v_1774966243624' // flat €1,400 gross, min drink spend by weekday
const FLIPCHART = 'svc_1774869010306' // €20 gross, Green Room + others
const COFFEE = 'cc1' // Classic Coffee Break €4.50 gross per person
const g = (sel: Partial<Selection>): Selection => ({ date: '2026-11-11', startTime: '09:00', endTime: '12:00', guests: 20, ...sel })
const rent = (c: Catalog, sel: Selection) => priceSelection(c, sel).lines.find((l) => l.section === 'space' && !l.ref.includes(':'))!

describe('price periods (rate calendar)', () => {
  it('raises hall hire by a percentage inside the period only', () => {
    const c = clone()
    const base = rent(c, g({ spaceId: GREEN }))
    expect(base.gross).toBe(21000) // 3h × €70
    c.rateSeasons = [{ id: 'dec', tenantId: c.tenant.id, name: { en: 'December' }, from: '2026-12-01', to: '2026-12-31', weekdays: [], spaceIds: [], adjust: { kind: 'percent', value: 20 }, sort: 0 }]
    expect(rent(c, g({ spaceId: GREEN })).gross).toBe(21000)
    const dec = rent(c, g({ spaceId: GREEN, date: '2026-12-10' }))
    expect(dec.gross).toBe(25200)
    expect(dec.label.en).toContain('December +20%')
    expect(priceSelection(c, g({ spaceId: GREEN, date: '2026-12-10' })).meta.seasonId).toBe('dec')
  })

  it('replaces the rent with a fixed price, only on the listed weekdays and spaces', () => {
    const c = clone()
    c.rateSeasons = [{ id: 'wknd', tenantId: c.tenant.id, name: { en: 'Summer weekends' }, from: '2026-06-01', to: '2026-08-31', weekdays: [5, 6], spaceIds: [ROOFTOP], adjust: { kind: 'fixed', rent: { amount: 180000, vatRate: 20, includesVat: true } }, sort: 0 }]
    expect(rent(c, g({ spaceId: ROOFTOP, date: '2026-07-11' })).gross).toBe(180000) // Saturday
    expect(rent(c, g({ spaceId: ROOFTOP, date: '2026-07-08' })).gross).toBe(140000) // Wednesday
    expect(rent(c, g({ spaceId: GREEN, date: '2026-07-11' })).gross).toBe(21000) // other space
  })

  it('lets the later period win when two overlap', () => {
    const c = clone()
    const mk = (id: string, value: number, sort: number) => ({ id, tenantId: c.tenant.id, name: { en: id }, from: '2026-12-01', to: '2026-12-31', weekdays: [], spaceIds: [], adjust: { kind: 'percent' as const, value }, sort })
    c.rateSeasons = [mk('b', -10, 1), mk('a', 20, 0)]
    expect(rent(c, g({ spaceId: GREEN, date: '2026-12-10' })).gross).toBe(18900)
  })
})

describe('closed dates', () => {
  it('blocks a closed space and shows the reason to the client', () => {
    const c = clone()
    c.blackouts = [{ id: 'reno', tenantId: c.tenant.id, from: '2026-11-10', to: '2026-11-12', spaceIds: [GREEN], reason: { en: 'Closed for renovation' } }]
    const offer = priceSelection(c, g({ spaceId: GREEN }))
    expect(offer.issues.map((i) => i.code)).toContain('date_unavailable')
    expect(priceSelection(c, g({ spaceId: GREEN, date: '2026-11-13' })).issues.map((i) => i.code)).not.toContain('date_unavailable')
    const green = matchSpaces(c, g({}), undefined).find((x) => x.spaceId === GREEN)!
    expect(green.fits).toBe(false)
    expect(green.problems.map((p) => p.en)).toContain('Closed for renovation')
  })

  it('an empty space list closes the whole business', () => {
    const c = clone()
    c.blackouts = [{ id: 'xmas', tenantId: c.tenant.id, from: '2026-12-24', to: '2026-12-26', spaceIds: [] }]
    expect(matchSpaces(c, g({ date: '2026-12-25' })).every((x) => !x.fits)).toBe(true)
  })
})

const dayDelegate = (c: Catalog, extra: Partial<Package> = {}): Package => ({
  id: 'pkg_dd',
  tenantId: c.tenant.id,
  name: { en: 'Day delegate' },
  description: { en: 'Hall, coffee break, flipchart' },
  pricing: 'per_person',
  price: { amount: 3500, vatRate: 20, includesVat: true },
  minGuests: 10,
  spaceIds: [GREEN],
  includesSpaceRent: true,
  waivesMinDrinkSpend: true,
  menuIds: [COFFEE],
  items: [],
  extraIds: [FLIPCHART],
  sort: 0,
  active: true,
  ...extra,
})

describe('packages', () => {
  it('sells hall + coffee + flipchart at one per-person price, listing components at zero', () => {
    const c = clone()
    c.packages = [dayDelegate(c)]
    const offer = priceSelection(c, g({ spaceId: GREEN, setupStyleId: 'setup_theater', packageId: 'pkg_dd', menus: [{ menuId: COFFEE, qty: 20 }], extras: [{ extraId: FLIPCHART, qty: 1 }] }))
    expect(offer.issues).toEqual([])
    const pkgLine = offer.lines.find((l) => l.section === 'package')!
    expect(pkgLine.qty).toBe(20)
    expect(pkgLine.gross).toBe(70000)
    for (const l of offer.lines.filter((x) => x.section !== 'package')) {
      expect(l.gross).toBe(0)
      expect(l.complimentary).toBe(true)
    }
    expect(offer.totals.gross).toBe(70000)
  })

  it('charges what goes beyond the package', () => {
    const c = clone()
    c.packages = [dayDelegate(c)]
    const offer = priceSelection(c, g({ spaceId: GREEN, packageId: 'pkg_dd', menus: [{ menuId: COFFEE, qty: 20 }], extras: [{ extraId: FLIPCHART, qty: 3 }] }))
    const flip = offer.lines.filter((l) => l.ref === FLIPCHART)
    expect(flip.map((l) => [l.qty, l.gross])).toEqual([[1, 0], [2, 4000]])
    expect(offer.totals.gross).toBe(74000)
  })

  it('reports a package outside its space or headcount', () => {
    const c = clone()
    c.packages = [dayDelegate(c)]
    expect(priceSelection(c, g({ spaceId: ROOFTOP, packageId: 'pkg_dd' })).issues.map((i) => i.code)).toContain('package_not_available')
    expect(priceSelection(c, g({ spaceId: GREEN, guests: 6, packageId: 'pkg_dd' })).issues.map((i) => i.code)).toContain('package_guests')
  })

  it('waives the minimum drink spend only when the package says so', () => {
    const c = clone()
    c.packages = [dayDelegate(c, { spaceIds: [ROOFTOP], menuIds: [], extraIds: [], includesSpaceRent: false, waivesMinDrinkSpend: false, pricing: 'flat', price: { amount: 10000, vatRate: 20, includesVat: true } })]
    const sel = g({ spaceId: ROOFTOP, packageId: 'pkg_dd', startTime: '18:00', endTime: '23:00' })
    expect(priceSelection(c, sel).lines.some((l) => l.ref.endsWith(':min_drinks'))).toBe(true)
    c.packages[0].waivesMinDrinkSpend = true
    expect(priceSelection(c, sel).lines.some((l) => l.ref.endsWith(':min_drinks'))).toBe(false)
  })

  it('the conversation adds and removes the package components', () => {
    const c = clone()
    c.packages = [dayDelegate(c)]
    let s: FlowState = { ...initialState('en'), step: 'fnb', selection: g({ spaceId: GREEN, setupStyleId: 'setup_theater' }) }
    s = reduce(c, s, { type: 'set_package', packageId: 'pkg_dd' }).state
    expect(s.selection.packageId).toBe('pkg_dd')
    expect(s.selection.menus).toEqual([{ menuId: COFFEE, qty: 20 }])
    expect(s.selection.extras).toEqual([{ extraId: FLIPCHART, qty: 1 }])
    s = reduce(c, s, { type: 'set_guests', guests: 25 }).state
    expect(s.selection.menus).toEqual([{ menuId: COFFEE, qty: 25 }])
    const moved = reduce(c, { ...s, step: 'space' }, { type: 'choose_space', spaceId: ROOFTOP }).state
    expect(moved.selection.packageId).toBeUndefined()
    s = reduce(c, s, { type: 'set_package', packageId: null }).state
    expect(s.selection.packageId).toBeUndefined()
    expect(s.selection.menus).toEqual([])
    expect(s.selection.extras).toEqual([])
  })

  it('refuses a package the booking cannot take', () => {
    const c = clone()
    c.packages = [dayDelegate(c)]
    const s: FlowState = { ...initialState('en'), step: 'fnb', selection: g({ spaceId: ROOFTOP }) }
    expect(reduce(c, s, { type: 'set_package', packageId: 'pkg_dd' }).error).toBeDefined()
  })
})

describe('locations', () => {
  const twoSites = () => {
    const c = clone()
    c.locations = [
      { id: 'loc_center', tenantId: c.tenant.id, name: { en: 'Kitchen59 Center' }, description: {}, city: 'Sofia', images: [], sort: 0, active: true },
      { id: 'loc_bansko', tenantId: c.tenant.id, name: { en: 'Pirin Lodge' }, description: {}, city: 'Bansko', images: [], sort: 1, active: true },
    ]
    c.spaces = c.spaces.map((s) => ({ ...s, locationId: s.id === GREEN ? 'loc_bansko' : 'loc_center' }))
    return c
  }

  it('picks the site from the brief and ranks its halls first', () => {
    const c = twoSites()
    const brief = extractBriefHeuristic(c, 'A 20 person seminar in Bansko with coffee breaks')
    expect(brief.locationId).toBe('loc_bansko')
    const ranked = matchSpaces(c, g({}), brief)
    expect(ranked[0].spaceId).toBe(GREEN)
    expect(ranked[0].reasons.map((r) => r.en)).toContain('At Pirin Lodge, Bansko')
    const other = ranked.find((x) => x.spaceId === ROOFTOP)!
    expect(other.problems.map((p) => p.en).join()).toContain('not the location you asked for')
  })

  it('setup assistant patches validate locations and service categories', () => {
    const c = clone()
    const r = applyPatch(c, {
      ops: [
        { op: 'upsert_location', value: { id: 'loc_a', name: { en: 'Main hotel' }, city: 'Sofia' } },
        { op: 'upsert_space', value: { id: GREEN, locationId: 'loc_a', areaSqm: 85, features: [{ en: 'Daylight' }] } },
        { op: 'upsert_space', value: { id: ROOFTOP, locationId: 'loc_missing' } },
        { op: 'upsert_service_category', value: { id: 'svc_av', name: { en: 'AV & equipment' } } },
        { op: 'upsert_extra', value: { id: FLIPCHART, categoryId: 'svc_av' } },
        { op: 'upsert_rate_season', value: { name: { en: 'Bad' }, from: '2026-12-31', to: '2026-12-01', adjust: { kind: 'percent', value: 10 } } },
        { op: 'upsert_package', value: { id: 'pkg_x', name: { en: 'Meeting' }, price: { eur: 35 } as never, menuIds: [COFFEE, 'nope'], spaceIds: [GREEN] } },
        { op: 'upsert_blackout', value: { from: '2026-12-24', to: '2026-12-26', reason: { en: 'Christmas' } } },
      ],
    })
    expect(r.errors.map((e) => e.index)).toEqual([2, 5])
    const green = r.catalog.spaces.find((s) => s.id === GREEN)!
    const locA = r.catalog.locations.find((l) => l.name.en === 'Main hotel')!.id
    const svcAv = r.catalog.serviceCategories.find((x) => x.name.en === 'AV & equipment')!.id
    expect([green.locationId, green.areaSqm, green.features]).toEqual([locA, 85, [{ en: 'Daylight' }]])
    expect(r.catalog.extras.find((x) => x.id === FLIPCHART)!.categoryId).toBe(svcAv)
    expect(r.catalog.packages[0].menuIds).toEqual([COFFEE])
    expect(r.catalog.packages[0].price).toEqual({ amount: 3500, vatRate: 20, includesVat: true })
    expect(r.catalog.blackouts).toHaveLength(1)

    const del = applyPatch(r.catalog, { ops: [{ op: 'delete', entity: 'location', id: locA }, { op: 'delete', entity: 'service_category', id: svcAv }] })
    expect(del.catalog.spaces.find((s) => s.id === GREEN)!.locationId).toBeUndefined()
    expect(del.catalog.extras.find((x) => x.id === FLIPCHART)!.categoryId).toBeUndefined()
  })
})

describe('database round trip', () => {
  it('maps every new entity to rows and back', () => {
    const c = clone()
    const r = applyPatch(c, {
      ops: [
        { op: 'upsert_location', value: { id: 'loc_a', name: { en: 'Main' }, address: 'Str 1' } },
        { op: 'upsert_service_category', value: { id: 'svc_av', name: { en: 'AV' } } },
        { op: 'upsert_space', value: { id: GREEN, locationId: 'loc_a', areaSqm: 85 } },
        { op: 'upsert_extra', value: { id: FLIPCHART, categoryId: 'svc_av' } },
        { op: 'upsert_package', value: { id: 'pkg_x', name: { en: 'Meeting' }, price: { amount: 3500, vatRate: 20, includesVat: true }, spaceIds: [GREEN], includesSpaceRent: true } },
        { op: 'upsert_rate_season', value: { id: 'dec', name: { en: 'Dec' }, from: '2026-12-01', to: '2026-12-31', adjust: { kind: 'percent', value: 20 } } },
        { op: 'upsert_blackout', value: { id: 'x', from: '2026-12-24', to: '2026-12-26' } },
      ],
    }).catalog
    const rows = Object.fromEntries(CATALOG_TABLES.map((t) => [t, [] as Record<string, unknown>[]])) as Parameters<typeof catalogFromRows>[1]
    const sp = spaceToRows(r.spaces.find((s) => s.id === GREEN)!)
    rows.spaces = [sp.space]
    rows.space_setups = sp.setups
    rows.extras = [extraToRow(r.extras.find((x) => x.id === FLIPCHART)!)]
    rows.locations = r.locations.map(locationToRow)
    rows.service_categories = r.serviceCategories.map(serviceCategoryToRow)
    rows.packages = r.packages.map(packageToRow)
    rows.rate_seasons = r.rateSeasons.map(rateSeasonToRow)
    rows.blackouts = r.blackouts.map(blackoutToRow)
    const back = catalogFromRows({ id: c.tenant.id, slug: 'k', name: 'K', currency: 'EUR', locales: ['en'], default_locale: 'en', timezone: 'Europe/Sofia' }, rows)
    expect(back.locations).toEqual(r.locations)
    expect(back.serviceCategories).toEqual(r.serviceCategories)
    expect(back.packages).toEqual(r.packages)
    expect(back.rateSeasons).toEqual(r.rateSeasons)
    expect(back.blackouts).toEqual(r.blackouts)
    expect(back.spaces[0].locationId).toBe(r.locations[0].id)
    expect(back.spaces[0].areaSqm).toBe(85)
    expect(back.extras[0].categoryId).toBe(r.serviceCategories[0].id)
  })
})
