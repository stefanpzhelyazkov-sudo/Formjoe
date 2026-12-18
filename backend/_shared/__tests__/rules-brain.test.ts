// @vitest-environment node
/** The rules brain: AI output is validated, unknown things are skipped with a reason, conflicts surface. */
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rulesTurn } from '../rules-brain.ts'
import { emptyScope } from '../domain/rules.ts'
import type { Catalog } from '../domain/types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const ROOFTOP = 'v_1774966243624'
const FLIPCHART = 'svc_1774869010306'

const aiSays = (payload: unknown) => {
  process.env.LOVABLE_API_KEY = 'test'
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }), { status: 200, headers: { 'content-type': 'application/json' } }))
}
afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.LOVABLE_API_KEY
})

describe('rulesTurn', () => {
  it('validates AI proposals into drafts and explains what it skipped', async () => {
    const c: Catalog = {
      ...structuredClone(seed),
      rules: [{ id: 'old', tenantId: seed.tenant.id, title: { en: 'Weekend minimum' }, statement: { en: 'Saturdays: minimum spend €1000.' }, scope: { ...emptyScope(), weekdays: [6] }, effect: { type: 'min_spend', target: 'total', amount: { amount: 100000, vatRate: 20, includesVat: true } }, status: 'active', sort: 0 }],
    }
    aiSays({
      reply: 'Found 4 rules.',
      rules: [
        { title: { en: 'Late fee', bg: 'Късна такса' }, statement: { en: '€100 per hour after 23:00.', bg: '100 € на час след 23:00.' }, scope: { endsAfter: '23:00', spaceIds: [ROOFTOP, 'ghost'] }, effect: { type: 'surcharge', basis: 'hour_after', amount: { eur: 100, vatIncluded: true } } },
        { title: { en: 'Saturday uplift' }, statement: { en: 'Saturdays cost 5% more.' }, scope: { weekdays: [6] }, effect: { type: 'percent', target: 'total', value: 5 } },
        { title: { en: 'Saturday minimum' }, statement: { en: 'Saturdays: minimum spend €800.' }, scope: { weekdays: [6] }, effect: { type: 'min_spend', target: 'total', amount: { eur: 800, vatIncluded: true } } },
        { statement: { en: 'Security staff required for 100+ guests.' }, scope: { minGuests: 100 }, effect: { type: 'require_extra', extraId: 'security' } },
        { title: { en: 'Flipchart for seminars' }, statement: { en: 'We recommend a flipchart.' }, effect: { type: 'suggest', extraIds: [FLIPCHART] } },
      ],
      skipped: [{ text: 'Be nice', reason: 'Not a rule' }],
      questions: ['How much is the cleaning fee?'],
    })
    let i = 0
    const turn = await rulesTurn(c, 'our rules…', [], () => `d${i++}`)
    expect(turn.drafts.map((d) => [d.id, d.effect.type, d.status])).toEqual([
      ['d2', 'min_spend', 'draft'],
      ['d4', 'suggest', 'draft'],
    ])
    // Charges become fees, switched off until the team turns them on.
    expect(turn.feeDrafts.map((f) => [f.id, f.charge.kind, f.active, f.auto])).toEqual([
      ['fee_d0', 'fixed', false, true],
      ['fee_d1', 'percent', false, true],
    ])
    expect(turn.feeDrafts[0].when.spaceIds).toEqual([ROOFTOP]) // unknown id dropped
    expect(turn.feeDrafts[0].when.endsAfter).toBe('23:00')
    expect(turn.feeDrafts[0].charge).toEqual({ kind: 'fixed', price: { amount: 10000, vatRate: 20, includesVat: true }, per: 'hour_after' })
    expect(turn.feeDrafts[1].charge).toEqual({ kind: 'percent', value: 5, of: 'all', vatRate: 20 })
    expect(turn.skipped.map((s) => s.reason)).toEqual(['Not a rule', 'The required service is not in your catalog yet. Add it first.'])
    expect(turn.questions).toEqual(['How much is the cleaning fee?'])
    expect(turn.problems.map((p) => [p.ruleId, p.otherId])).toContainEqual(['d2', 'old']) // stacks with the active weekend minimum
    expect(turn.drafts[0].source).toEqual({ kind: 'typed', text: 'our rules…' })
  })

  it('without AI keeps every sentence as a guidance draft', async () => {
    const turn = await rulesTurn(structuredClone(seed), 'No confetti. Music off at 23:00!\nDeposit 30%.', [], (n) => `g${n}`)
    expect(turn.fallback).toBe(true)
    expect(turn.drafts.map((d) => [d.effect.type, d.statement.en])).toEqual([
      ['guidance', 'No confetti.'],
      ['guidance', 'Music off at 23:00!'],
      ['guidance', 'Deposit 30%.'],
    ])
  })
})
