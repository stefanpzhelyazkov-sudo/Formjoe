// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { importLegacyConfig, cleanHtml } from '../legacy-import.ts'
import { split, legacyPrice, toCents } from '../money.ts'
import type { Tenant } from '../types.ts'

const tenant: Tenant = {
  id: 't_k59',
  slug: 'kitchen59',
  name: 'Kitchen59',
  currency: 'EUR',
  locales: ['en', 'bg'],
  defaultLocale: 'en',
  timezone: 'Europe/Sofia',
  vat: { standard: 20, accommodation: 9 },
  branding: {},
}

// Trimmed, real-shaped excerpt of the live Kitchen59 legacy config.
const legacy = {
  hotelName: 'Kitchen59',
  setupNames: { banquet: 'Group Work', layout_1783950219722: 'Cabaret' },
  eventTypes: [
    { id: 'et_conf', label: 'Conference', icon: '🎤', cateringCategories: ['coffeeBreaks', 'cat_pastry', 'drinks', 'gone'] },
    { id: 'et_party', label: 'Corporate Party', icon: '🎉', cateringCategories: ['cocktailBites', 'drinks'] },
  ],
  venues: [
    {
      id: 'v_green', name: 'Green Room', capacity: 30, pricingMode: 'hourly', hourlyPrice: 70, price: 0, vatSetting: 'incl_20',
      hourDiscounts: [{ minHours: 8, discountPercent: 20 }, { minHours: 4, discountPercent: 8.33 }],
      setups: ['boardroom', 'theater', 'banquet'], setupCapacities: { banquet: 24, boardroom: 16, theater: 30 },
      setupImages: { theater: 'https://img/theater.jpg' }, images: ['https://img/g1.jpg'],
      eventTypes: ['et_conf', 'et_deleted'], cateringCategories: ['coffeeBreaks', 'cat_pastry'],
      availability: [{ from: '07:00', to: '23:00' }], serviceFeeEnabled: false, serviceFeeAmount: 7,
    },
    {
      id: 'v_vitosha', name: 'Vitosha Area', capacity: 80, pricingMode: 'hourly', hourlyPrice: 170, price: 550, vatSetting: 'incl_20',
      hourDiscounts: [{ minHours: 4, discountPercent: 19.12 }], setups: ['theater', 'layout_1783950219722'],
      setupCapacities: { theater: 80, layout_1783950219722: 80 }, tags: ['Non-exclusive'],
      eventTypes: ['et_conf'], cateringCategories: ['coffeeBreaks'], availability: [{ from: '09:30', to: '18:00' }],
      serviceFeeEnabled: true, serviceFeeAmount: 7,
    },
    {
      id: 'v_roof', name: 'Rooftop59 Bar - Exclusive', capacity: 200, pricingMode: 'flat', price: 1400, vatSetting: 'incl_20',
      tags: ['exclusive'], setups: ['cocktail'], setupCapacities: { cocktail: 200 }, eventTypes: ['et_party'],
      cateringCategories: ['cocktailBites', 'drinks'], linkedVenues: ['v_vitosha'], linkedVenuePrice: 512,
      availability: [{ from: '18:00', to: '00:00', overtimeEnabled: true, overtimeFee: 128, overtimeMaxHours: 2 }],
      weekdayPricingEnabled: true,
      weekdayPricing: { 0: { rent: 1400, minDrinkSpend: 1666.67 }, 4: { rent: 1400, minDrinkSpend: 2166.67 } },
      serviceFeeEnabled: true, serviceFeeAmount: 7,
    },
  ],
  catering: {
    categoryOrder: ['cocktailBites', 'coffeeBreaks', 'drinks', 'cat_pastry', 'lunch'],
    hiddenCategories: ['lunch', 'dinner'],
    customCategories: [{ key: 'cat_pastry', kind: 'bites', label: 'Pastries Section', icon: '🥐', desc: 'Bites & pre-set menus' }],
    cocktailBites: [
      { id: 'cb_gyoza', name: 'Gyoza with chicken', price: 2.9, priceUnit: 'piece', vatSetting: 'incl_20', tags: [] },
      { id: 'cb_shrimp', name: 'Shrimps Torpedo', price: 2.9, priceUnit: 'piece', vatSetting: 'incl_20', tags: [] },
    ],
    cocktailBitesMinimum: 30,
    cocktailMenus: [
      { id: 'cm_10', name: 'Pack of 10', items: [{ qty: 1, biteId: 'cb_gyoza' }, { qty: 1, biteId: 'cb_shrimp' }], useCustomPrice: true, customPrice: 20, showPromoLabel: true, promoLabel: 'Package price' },
      { id: 'cm_sum', name: 'Pack summed', items: [{ qty: 2, biteId: 'cb_gyoza' }], useCustomPrice: false },
    ],
    coffeeBreaks: [
      { id: 'cc1', name: 'Classic Coffee Break', price: 4.5, perPerson: true, vatSetting: 'incl_20', description: 'Espresso, tea, water', menuSpecs: '' },
    ],
    drinks: [{ id: 'd1', name: 'Jameson', unit: '50ml', price: 4.2, vatSetting: 'incl_20', description: 'Irish Whisky' }],
    cat_pastry: [{ id: 'p1', name: 'Butter croissant / 65gr.', price: 2.1, priceUnit: 'piece', vatSetting: 'incl_20' }],
    cat_pastry__min: 10,
    lunch: [{ id: 'l1', name: 'junk', courses: [] }],
  },
  extraServices: [
    { id: 'mic', name: 'Wireless Microphones', complimentary: true, complimentaryVenues: ['v_vitosha', 'v_roof'], price: 0, maxQty: 2, unit: 'unit', vatSetting: 'incl_20' },
    { id: 'flip_free', name: 'Smart Flipchart', complimentary: true, complimentaryVenues: ['v_green'], price: 0, maxQty: 1, unit: 'event', vatSetting: 'excl_20', venueRestricted: true },
    { id: 'flip_paid', name: 'Smart Flipchart', complimentary: false, complimentaryVenues: ['v_vitosha'], price: 160, maxQty: 1, unit: 'event', vatSetting: 'incl_20', venueRestricted: true },
    { id: 'dj', name: 'DJ', complimentary: false, complimentaryVenues: ['v_roof'], price: 450, maxQty: 1, unit: 'event', vatSetting: 'incl_20', venueRestricted: true },
  ],
  accommodation: [{ id: 'r1', name: 'KING', priceSingle: 79, priceDouble: 79, originalPriceSingle: 90.85, breakfastPriceSingle: 13 }],
  policies: [
    { id: 'pol1', name: 'Conference', eventTypes: ['et_conf', 'gone'], policyText: '<p class="x"><span style="color:red">Confirmed upon payment of a <strong>50% deposit</strong>.</span></p>' },
  ],
}

describe('money', () => {
  it('converts decimals to cents without float drift', () => {
    expect(toCents(2.9)).toBe(290)
    expect(toCents(833.33)).toBe(83333)
    expect(toCents('7,65')).toBe(765)
  })
  it('splits gross and net prices', () => {
    expect(split(legacyPrice(1400, 'incl_20'))).toEqual({ net: 116667, vat: 23333, gross: 140000 })
    expect(split(legacyPrice(833.33, 'excl_20'))).toEqual({ net: 83333, vat: 16667, gross: 100000 })
  })
})

describe('importLegacyConfig', () => {
  const { catalog, warnings } = importLegacyConfig(legacy, tenant)
  const space = (id: string) => catalog.spaces.find((s) => s.id === id)!

  it('names setups using tenant overrides', () => {
    const byKey = Object.fromEntries(catalog.setupStyles.map((s) => [s.key, s.name.en]))
    expect(byKey.banquet).toBe('Group Work')
    expect(byKey.layout_1783950219722).toBe('Cabaret')
    expect(byKey.theater).toBe('Theatre')
  })

  it('maps hourly pricing with minimum charge and sorted tiers', () => {
    const v = space('v_vitosha')
    expect(v.pricing).toMatchObject({ mode: 'hourly', hourly: { amount: 17000, vatRate: 20, includesVat: true }, minimumCharge: { amount: 55000 } })
    const g = space('v_green')
    expect(g.pricing.mode === 'hourly' && g.pricing.discountTiers.map((t) => t.minHours)).toEqual([4, 8])
    expect(g.pricing.mode === 'hourly' && g.pricing.minimumCharge).toBeUndefined()
  })

  it('converts legacy Monday-based weekday keys to JS Sunday-based', () => {
    const r = space('v_roof').weekdayRules!
    expect(r[1]?.minDrinkSpend).toEqual({ amount: 166667, vatRate: 20, includesVat: false }) // legacy 0 = Monday
    expect(r[5]?.minDrinkSpend?.amount).toBe(216667) // legacy 4 = Friday
    expect(r[0]).toBeUndefined()
  })

  it('keeps setups, capacities, setup photos, overtime, add-ons and exclusivity', () => {
    const g = space('v_green')
    expect(g.setups.find((s) => s.setupStyleId === 'setup_theater')).toEqual({ setupStyleId: 'setup_theater', capacity: 30, imageUrl: 'https://img/theater.jpg' })
    const r = space('v_roof')
    expect(r.overtime).toEqual({ feePerHour: { amount: 12800, vatRate: 20, includesVat: true }, maxHours: 2 })
    expect(r.addOnSpaces).toEqual([{ spaceId: 'v_vitosha', price: { amount: 51200, vatRate: 20, includesVat: true } }])
    expect(r.exclusivity).toBe('exclusive')
    expect(space('v_vitosha').exclusivity).toBe('shared')
    expect(catalog.fees).toHaveLength(1)
    const fee = catalog.fees[0]
    expect(fee).toMatchObject({ charge: { kind: 'percent', value: 7, of: 'fnb' }, auto: true, active: true })
    expect(fee.when.spaceIds.sort()).toEqual(['v_roof', 'v_vitosha'])
    expect(fee.when.spaceIds).not.toContain(g.id)
  })

  it('drops dangling references and reports them', () => {
    expect(space('v_green').eventTypeIds).toEqual(['et_conf'])
    expect(catalog.eventTypes[0].fnbCategoryIds).toEqual(['coffeeBreaks', 'cat_pastry', 'drinks'])
    expect(warnings.some((w) => w.includes('deleted event types'))).toBe(true)
    expect(catalog.policies[0].eventTypeIds).toEqual(['et_conf'])
  })

  it('imports categories with presentation modes and minimums, skipping hidden ones', () => {
    const ids = catalog.fnbCategories.map((c) => c.id)
    expect(ids).toEqual(['cocktailBites', 'coffeeBreaks', 'drinks', 'cat_pastry', 'breakfast'])
    const bites = catalog.fnbCategories.find((c) => c.id === 'cocktailBites')!
    expect(bites).toMatchObject({ presentation: 'per_item', minQtyPerItem: 30 })
    expect(catalog.fnbCategories.find((c) => c.id === 'cat_pastry')).toMatchObject({ name: { en: 'Pastries Section' }, minQtyPerItem: 10, countsTowardMinDrinkSpend: false })
    expect(catalog.fnbCategories.find((c) => c.id === 'drinks')!.countsTowardMinDrinkSpend).toBe(true)
    expect(catalog.fnbCategories.find((c) => c.id === 'coffeeBreaks')!.presentation).toBe('preset_menu')
  })

  it('imports items, drinks serving sizes, packs and coffee breaks', () => {
    expect(catalog.fnbItems.find((i) => i.id === 'd1')).toMatchObject({ serving: '50ml', price: { amount: 420, includesVat: true } })
    const packs = catalog.presetMenus.filter((m) => m.pricing === 'per_pack')
    expect(packs.find((p) => p.id === 'cm_10')).toMatchObject({ price: { amount: 2000, includesVat: false }, promoLabel: { en: 'Package price' } })
    expect(packs.find((p) => p.id === 'cm_sum')!.price.amount).toBe(580)
    expect(catalog.presetMenus.find((m) => m.id === 'cc1')).toMatchObject({ pricing: 'per_person', price: { amount: 450, vatRate: 20 } })
  })

  it('maps extras: offered venues vs complimentary', () => {
    const mic = catalog.extras.find((e) => e.id === 'mic')!
    expect(mic.complimentaryInSpaceIds).toEqual(['v_vitosha', 'v_roof'])
    const dj = catalog.extras.find((e) => e.id === 'dj')!
    expect(dj.spaceIds).toEqual(['v_roof'])
    expect(dj.complimentaryInSpaceIds).toEqual([])
  })

  it('merges a free + paid duplicate extra into one add-on, included where it was free', () => {
    const flips = catalog.extras.filter((e) => e.name.en === 'Smart Flipchart')
    expect(flips).toHaveLength(1)
    expect(flips[0]).toMatchObject({ price: { amount: 16000 }, spaceIds: ['v_green', 'v_vitosha'], complimentaryInSpaceIds: ['v_green'] })
  })

  it('enforces the VAT policy: 20% everywhere, rooms 9%, breakfast 20%', () => {
    expect(catalog.roomTypes[0]).toMatchObject({ priceSingle: { amount: 7900, vatRate: 9, includesVat: false }, rackSingle: { amount: 9085, vatRate: 9 }, breakfastPerPerson: { amount: 1300, vatRate: 20, includesVat: false } })
    const rates = new Set(JSON.stringify({ s: catalog.spaces, i: catalog.fnbItems, m: catalog.presetMenus, e: catalog.extras }).match(/"vatRate":\d+/g))
    expect([...rates]).toEqual(['"vatRate":20'])
  })

  it('imports a space with no setups as an inactive draft', () => {
    const { catalog: c } = importLegacyConfig({ ...legacy, venues: [...legacy.venues, { id: 'v_talents', name: 'Talents', capacity: 70, pricingMode: 'flat', price: 0 }] }, tenant)
    expect(c.spaces.find((s) => s.id === 'v_talents')!.active).toBe(false)
    expect(space('v_green').active).toBe(true)
  })

  it('cleans policy HTML', () => {
    expect(catalog.policies[0].body.en).toBe('<p>Confirmed upon payment of a <strong>50% deposit</strong>.</p>')
    expect(catalog.policies[0].depositPercent).toBe(50)
    expect(catalog.eventTypes[0].policyId).toBe('pol1')
  })

  it('cleanHtml removes noise', () => {
    expect(cleanHtml('<p class="a"><span style="b">x</span></p><p><br></p>')).toBe('<p>x</p>')
  })
})
