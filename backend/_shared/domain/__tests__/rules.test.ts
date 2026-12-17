// @vitest-environment node
/** Rules & memory: venue rules evaluated against the real Kitchen59 catalog. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderOffer } from '../documents.ts'
import { initialState, matchSpaces, quote, selectionOf, type FlowState } from '../flow.ts'
import { priceSelection, type Selection } from '../pricing.ts'
import { checkRules, describeScope, emptyScope, guidanceFor, hoursAfter, scopeMatches, suggestionsFor } from '../rules.ts'
import type { Catalog, Rule, RuleEffect, RuleScope } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const GREEN = 'v_1774878922902' // hourly €70/h gross
const ROOFTOP = 'v_1774966243624' // flat €1,400 gross
const FLIPCHART = 'svc_1774869010306' // €20 gross
const COFFEE = 'cc1' // €4.50 pp
const eur = (gross: number) => ({ amount: gross * 100, vatRate: 20, includesVat: true })

let n = 0
const rule = (effect: RuleEffect, scope: Partial<RuleScope> = {}, extra: Partial<Rule> = {}): Rule => ({
  id: `r${++n}`,
  tenantId: seed.tenant.id,
  title: { en: `Rule ${n}`, bg: `Правило ${n}` },
  statement: { en: `Statement ${n}`, bg: `Твърдение ${n}` },
  scope: { ...emptyScope(), ...scope },
  effect,
  status: 'active',
  sort: n,
  ...extra,
})
const withRules = (...rules: Rule[]): Catalog => ({ ...structuredClone(seed), rules })
const sel = (s: Partial<Selection> = {}): Selection => ({ date: '2027-03-13', startTime: '18:00', endTime: '23:00', guests: 40, spaceId: ROOFTOP, ...s }) // a Saturday
const feeLines = (c: Catalog, s: Selection) => priceSelection(c, s).lines.filter((l) => l.ref.startsWith('rule:'))

describe('scope', () => {
  it('matches weekdays, dates, guests, times past midnight and spaces', () => {
    const c = withRules()
    const ctx = { date: '2027-03-13', startTime: '20:00', endTime: '01:00', guests: 40, spaceId: ROOFTOP }
    expect(scopeMatches(c, { ...emptyScope(), weekdays: [6] }, ctx)).toBe(true)
    expect(scopeMatches(c, { ...emptyScope(), weekdays: [5] }, ctx)).toBe(false)
    expect(scopeMatches(c, { ...emptyScope(), endsAfter: '23:00' }, ctx)).toBe(true)
    expect(scopeMatches(c, { ...emptyScope(), endsAfter: '23:00' }, { ...ctx, endTime: '22:30' })).toBe(false)
    expect(scopeMatches(c, { ...emptyScope(), maxGuests: 30 }, ctx)).toBe(false)
    expect(scopeMatches(c, { ...emptyScope(), spaceIds: [GREEN] }, ctx)).toBe(false)
    expect(scopeMatches(c, { ...emptyScope(), dateFrom: '2027-03-01', dateTo: '2027-03-31' }, ctx)).toBe(true)
    expect(hoursAfter('20:00', '01:30', '23:00')).toBe(3)
    expect(describeScope(c, { ...emptyScope(), weekdays: [5, 6], endsAfter: '23:00' })).toBe('Fri, Sat · ending after 23:00')
  })
})

describe('pricing rules', () => {
  it('charges a late-night surcharge per hour after 23:00', () => {
    const c = withRules(rule({ type: 'surcharge', basis: 'hour_after', amount: eur(100) }, { endsAfter: '23:00' }))
    expect(feeLines(c, sel())).toHaveLength(0)
    const [l] = feeLines(c, sel({ endTime: '01:30' }))
    expect([l.qty, l.gross, l.section]).toEqual([3, 30000, 'fees'])
  })

  it('adds a per-person surcharge only for the event type it names', () => {
    const wedding = seed.eventTypes[0].id
    const c = withRules(rule({ type: 'surcharge', basis: 'person', amount: eur(5) }, { eventTypeIds: [wedding] }))
    expect(feeLines(c, sel())).toHaveLength(0)
    expect(feeLines(c, sel({ eventTypeId: wedding }))[0].gross).toBe(20000)
  })

  it('takes a percentage of hall hire, keeping the hall VAT rate', () => {
    const c = withRules(rule({ type: 'percent', target: 'space', value: -10 }, { weekdays: [0, 1, 2, 3, 4] }))
    expect(feeLines(c, sel())).toHaveLength(0) // Saturday
    const [l] = feeLines(c, sel({ date: '2027-03-10' })) // Wednesday
    const rent = priceSelection(c, sel({ date: '2027-03-10' })).lines.find((x) => x.section === 'space' && x.ref === ROOFTOP)!
    expect(priceSelection(c, sel({ date: '2027-03-10' })).lines.filter((x) => x.section === 'space')).toHaveLength(2) // rent + drinks top-up, which is not discounted
    expect(l.vatRate).toBe(rent.vatRate)
    expect(l.net).toBe(Math.round(-rent.net / 10))
  })

  it('tops up to a minimum F&B spend and never compounds with other rules', () => {
    const c = withRules(
      rule({ type: 'min_spend', target: 'fnb', amount: eur(500) }, { spaceIds: [GREEN] }),
      rule({ type: 'percent', target: 'total', value: 10 }, { spaceIds: [GREEN] }),
    )
    const s = sel({ spaceId: GREEN, startTime: '09:00', endTime: '12:00', guests: 20, menus: [{ menuId: COFFEE, qty: 20 }] })
    const offer = priceSelection(c, s)
    const [minLine, pctLine] = offer.lines.filter((l) => l.ref.startsWith('rule:'))
    const fnbNet = offer.lines.filter((l) => l.section === 'fnb').reduce((a, l) => a + l.net, 0)
    expect(minLine.net).toBe(Math.round(50000 / 1.2) - fnbNet)
    const before = offer.lines.filter((l) => !l.ref.startsWith('rule:'))
    expect(pctLine.net).toBe(Math.round(before.filter((l) => l.vatRate === pctLine.vatRate).reduce((a, l) => a + l.net, 0) / 10))
  })

  it('ignores drafts and paused rules', () => {
    const c = withRules(rule({ type: 'surcharge', basis: 'event', amount: eur(50) }, {}, { status: 'draft' }), rule({ type: 'surcharge', basis: 'event', amount: eur(50) }, {}, { status: 'paused' }))
    expect(feeLines(c, sel())).toHaveLength(0)
  })
})

describe('availability rules', () => {
  it('blocks small Saturday events and explains why, also in the hall shortlist', () => {
    const block = rule({ type: 'block' }, { weekdays: [6], maxGuests: 29, spaceIds: [ROOFTOP] }, { statement: { en: 'On Saturdays the rooftop is for 30+ guests.', bg: 'В събота покривът е за 30+ гости.' } })
    const c = withRules(block)
    expect(priceSelection(c, sel()).issues).toEqual([])
    const small = priceSelection(c, sel({ guests: 20 }))
    expect(small.issues).toEqual([{ code: 'rule_unavailable', ref: block.id, message: 'On Saturdays the rooftop is for 30+ guests.' }])
    const rooftop = matchSpaces(c, sel({ guests: 20, spaceId: undefined })).find((x) => x.spaceId === ROOFTOP)!
    expect(rooftop.fits).toBe(false)
    expect(rooftop.problems.map((p) => p.en)).toContain('On Saturdays the rooftop is for 30+ guests.')
  })

  it('enforces lead time and latest end time', () => {
    const c = withRules(rule({ type: 'lead_time', days: 14 }), rule({ type: 'latest_end', time: '02:00' }))
    expect(priceSelection(c, sel({ today: '2027-03-01' })).issues.map((i) => i.code)).toEqual(['rule_unavailable'])
    expect(priceSelection(c, sel({ today: '2027-02-01' })).issues).toEqual([])
    expect(priceSelection(c, sel({ today: '2027-02-01', endTime: '03:00' })).issues.map((i) => i.code)).toContain('rule_unavailable')
  })

  it('the conversation prices with the brief event type and today', () => {
    const wedding = seed.eventTypes[0].id
    const c = withRules(rule({ type: 'block' }, { eventTypeIds: [wedding] }))
    const s: FlowState = { ...initialState('en'), selection: sel(), brief: { text: 'x', eventTypeId: wedding, fnbCategoryIds: [], wantsRooms: false } }
    expect(selectionOf(s, '2027-01-01')).toMatchObject({ eventTypeId: wedding, today: '2027-01-01' })
    expect(quote(c, s).blocking.map((i) => i.code)).toContain('rule_unavailable')
  })
})

describe('requirements', () => {
  it('adds a required service, one per 10 guests, and labels why', () => {
    const r = rule({ type: 'require_extra', extraId: FLIPCHART, perGuests: 10 }, { spaceIds: [GREEN] }, { title: { en: 'Flipchart required', bg: 'Задължителен флипчарт' } })
    const c = withRules(r)
    const offer = priceSelection(c, sel({ spaceId: GREEN, startTime: '09:00', endTime: '12:00', guests: 25 }))
    const flip = offer.lines.find((l) => l.ref === FLIPCHART)!
    expect([flip.qty, flip.gross, flip.detail?.en]).toEqual([3, 6000, 'Flipchart required'])
    expect(offer.issues).toEqual([])
  })

  it('requires a food & drinks category to be chosen', () => {
    const coffeeCat = seed.presetMenus.find((m) => m.id === COFFEE)!.categoryId
    const c = withRules(rule({ type: 'require_fnb', categoryId: coffeeCat }, { spaceIds: [GREEN] }))
    const s = sel({ spaceId: GREEN, startTime: '09:00', endTime: '12:00', guests: 20 })
    expect(priceSelection(c, s).issues.map((i) => i.code)).toEqual(['rule_required'])
    expect(priceSelection(c, { ...s, menus: [{ menuId: COFFEE, qty: 20 }] }).issues).toEqual([])
  })
})

describe('suggestions, terms and guidance', () => {
  it('recommends what is not chosen yet', () => {
    const c = withRules(rule({ type: 'suggest', extraIds: [FLIPCHART, 'nope'], menuIds: [COFFEE], packageIds: [] }, { spaceIds: [GREEN] }))
    const ctx = { date: '2027-03-10', startTime: '09:00', endTime: '12:00', guests: 20, spaceId: GREEN }
    expect(suggestionsFor(c, ctx, { extraIds: [], menuIds: [] })[0]).toMatchObject({ extraIds: [FLIPCHART], menuIds: [COFFEE] })
    expect(suggestionsFor(c, ctx, { extraIds: [FLIPCHART], menuIds: [COFFEE] })).toEqual([])
    expect(suggestionsFor(c, { ...ctx, spaceId: ROOFTOP }, { extraIds: [], menuIds: [] })).toEqual([])
  })

  it('prints matching terms on the offer and keeps guidance internal', () => {
    const c = withRules(
      rule({ type: 'terms' }, { weekdays: [6] }, { statement: { en: 'Saturday events need a 50% deposit.', bg: 'Събитията в събота изискват 50% депозит.' } }),
      rule({ type: 'terms' }, { weekdays: [1] }, { statement: { en: 'Monday only.', bg: 'Само понеделник.' } }),
      rule({ type: 'guidance' }, {}, { statement: { en: 'Always mention our rooftop sunset view.' } }),
    )
    const offer = priceSelection(c, sel())
    const html = renderOffer({ catalog: c, locale: 'en', version: 1, lines: offer.lines, totals: offer.totals, inquiry: { token: 't', date: '2027-03-13', startTime: '18:00', endTime: '23:00', guests: 40, spaceId: ROOFTOP } })
    expect(html).toContain('Saturday events need a 50% deposit.')
    expect(html).not.toContain('Monday only.')
    expect(html).not.toContain('sunset')
    expect(guidanceFor(c)).toEqual(['Always mention our rooftop sunset view.'])
  })
})

describe('checks for staff', () => {
  it('finds broken references, impossible scopes, duplicates and stacking', () => {
    const a = rule({ type: 'percent', target: 'total', value: 10 }, { weekdays: [6] })
    const b = rule({ type: 'percent', target: 'total', value: 10 }, { weekdays: [6] }, { statement: a.statement })
    const c2 = rule({ type: 'percent', target: 'total', value: 5 }, { weekdays: [5, 6] })
    const broken = rule({ type: 'require_extra', extraId: 'gone' }, { minGuests: 50, maxGuests: 10 })
    const noTime = rule({ type: 'surcharge', basis: 'hour_after', amount: eur(10) })
    const g1 = rule({ type: 'guidance' })
    const g2 = rule({ type: 'guidance' })
    const c = withRules(a, b, c2, broken, noTime, g1, g2)
    const msgs = checkRules(c).map((p) => `${p.severity}:${p.ruleId}`)
    expect(msgs).toContain(`warning:${b.id}`) // duplicate of a
    expect(msgs).toContain(`warning:${c2.id}`) // stacks with a
    expect(msgs.filter((m) => m === `error:${broken.id}`)).toHaveLength(2)
    expect(msgs).toContain(`error:${noTime.id}`)
    expect(msgs.some((m) => m.endsWith(g2.id))).toBe(false) // different guidance notes are not duplicates
  })
})
