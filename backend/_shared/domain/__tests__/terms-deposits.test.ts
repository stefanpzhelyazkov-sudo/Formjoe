// @vitest-environment node
/** Terms & rules: deposits printed on the offer, the rich-text allowlist and Joe's reply language. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { depositFor, depositLine, emptyScope, normalizeRule, policyFor, termsFor } from '../rules.ts'
import { sanitizeHtml, textToHtml } from '../richtext.ts'
import { replyLanguage } from '../../rules-brain.ts'
import type { Catalog, Policy, Rule } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const policy = (p: Partial<Policy> = {}): Policy => ({ id: 'pol1', tenantId: seed.tenant.id, name: 'Terms', body: { en: '<p>Std</p>' }, eventTypeIds: [], depositPercent: 50, balanceDaysBefore: 14, ...p })
const cat = (policies: Policy[], rules: Rule[] = []): Catalog => ({ ...structuredClone(seed), policies, rules })
const ctx = { date: '2027-06-12', startTime: '18:00', endTime: '23:00', guests: 80 } // a Saturday
const eur = (c: number) => `€${(c / 100).toFixed(2)}`
const depRule = (percent: number, extra: Partial<Rule> = {}): Rule => ({ id: 'rd', tenantId: seed.tenant.id, title: { en: 'Saturday deposit' }, statement: { en: 'Saturdays need 70%.' }, scope: { ...emptyScope(), weekdays: [6] }, effect: { type: 'deposit', percent, dueDays: 7 }, status: 'active', sort: 1, ...extra })

describe('deposits', () => {
  it('uses the default from the terms, with the balance', () => {
    const d = depositFor(cat([policy()]), ctx, 240000)!
    expect(d).toMatchObject({ percent: 50, amount: 120000, balance: 120000, balanceDaysBefore: 14 })
    expect(depositLine(d, eur)).toBe('Deposit 50% = €1200.00, due on acceptance · Balance €1200.00 due 14 days before the event')
    expect(depositLine(d, eur, 'bg')).toContain('Депозит 50%')
  })
  it('a matching deposit rule overrides the default; outside its scope the default applies', () => {
    const c = cat([policy()], [depRule(70)])
    expect(depositFor(c, ctx, 100000)).toMatchObject({ percent: 70, amount: 70000, dueDays: 7, ruleId: 'rd', balanceDaysBefore: undefined })
    expect(depositLine(depositFor(c, ctx, 100000)!, eur)).toContain('due within 7 days of acceptance')
    expect(depositFor(c, { ...ctx, date: '2027-06-10' }, 100000)).toMatchObject({ percent: 50 })
  })
  it('no deposit when neither the terms nor a rule sets one; paused rules are ignored', () => {
    expect(depositFor(cat([policy({ depositPercent: undefined })]), ctx, 100000)).toBeUndefined()
    expect(depositFor(cat([policy({ depositPercent: undefined })], [depRule(30, { status: 'paused' })]), ctx, 100000)).toBeUndefined()
  })
  it('deposit rules are not printed again as a text term', () => {
    const c = cat([policy()], [depRule(70)])
    expect(termsFor(c, ctx)).toHaveLength(0)
  })
  it('one set of terms applies to every event type', () => {
    expect(policyFor(cat([policy()]), 'anything')?.id).toBe('pol1')
  })
  it('the AI can propose a deposit rule; a bad percentage is refused', () => {
    const ok = normalizeRule(seed, { title: { en: 'Weddings' }, statement: { en: 'Weddings: 30% deposit.' }, effect: { type: 'deposit', percent: 30, balanceDaysBefore: 30 } }, { id: 'x', sort: 0 })
    expect('rule' in ok && ok.rule.effect).toEqual({ type: 'deposit', percent: 30, balanceDaysBefore: 30 })
    expect('error' in normalizeRule(seed, { statement: { en: 'x' }, effect: { type: 'deposit', percent: 140 } }, { id: 'y', sort: 0 })).toBe(true)
  })
})

describe('rich text', () => {
  it('keeps the allowed formatting and palette colours, drops the rest', () => {
    const out = sanitizeHtml('<h1>Title</h1><p style="font-size:30px">A <b>bold</b> <span style="color: rgb(192, 53, 43)">red</span> <span style="color:#ff00ff">pink</span></p><script>alert(1)</script><img src=x onerror=1><a href="javascript:x">l</a>')
    expect(out).toBe('<h3>Title</h3><p>A <b>bold</b> <span style="color:#c0352b">red</span> pink</p><a>l</a>')
  })
  it('is stable when run twice (the editor re-cleans what it shows)', () => {
    const once = sanitizeHtml('<p>A &amp; B <b>x</b></p><ul><li>1 &lt; 2</li></ul><p><span style="color:#2f6bff">blue</span></p><p>Fish &amp; chips, 5 > 3</p>')
    expect(sanitizeHtml(once)).toBe(once)
    expect(textToHtml(once)).toBe(once)
  })
  it('turns plain text into paragraphs and lists', () => {
    expect(textToHtml('Deposit on acceptance.\n\n- one\n- two')).toBe('<p>Deposit on acceptance.</p><ul><li>one</li><li>two</li></ul>')
  })
})

describe("Joe's reply language", () => {
  it('answers in the language typed; English when only files', () => {
    expect(replyLanguage('Музиката спира в 23:00 в делнични дни')).toBe('Bulgarian')
    expect(replyLanguage('Music stops at 23:00 on weekdays')).toBe('English')
    expect(replyLanguage('')).toBe('English')
  })
})
