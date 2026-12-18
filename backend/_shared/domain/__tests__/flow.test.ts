// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canSubmit, extractBriefHeuristic, initialState, matchSpaces, reduce, type FlowAction, type FlowState } from '../flow.ts'
import type { Catalog } from '../types.ts'

const catalog: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const GREEN = 'v_1774878922902'

function run(actions: FlowAction[], start: FlowState = initialState('en')) {
  let s = start
  for (const a of actions) {
    const r = reduce(catalog, s, a)
    if (r.error) throw new Error(`${a.type}: ${r.error.en}`)
    s = r.state
  }
  return s
}

const basics: FlowAction = {
  type: 'set_basics',
  contact: { firstName: 'Maria', lastName: 'Ivanova', email: 'maria@acme.bg' },
  date: '2026-11-10',
  startTime: '09:00',
  endTime: '17:00',
  guests: 20,
}

describe('brief extraction (heuristic fallback)', () => {
  it('finds event type, setup and catering from free text', () => {
    const b = extractBriefHeuristic(catalog, 'A one-day conference with presentations, coffee breaks and pastries, plus rooms for 5 speakers')
    expect(catalog.eventTypes.find((e) => e.id === b.eventTypeId)?.name.en).toBe('Conference')
    expect(catalog.setupStyles.find((s) => s.id === b.setupStyleId)?.key).toBe('theater')
    const cats = b.fnbCategoryIds.map((id) => catalog.fnbCategories.find((c) => c.id === id)!.name.en)
    expect(cats).toEqual(expect.arrayContaining(['Coffee Breaks', 'Pastries Section']))
    expect(b.wantsRooms).toBe(true)
  })
})

it('does not confuse "seated"/"style" with a long descriptive setup name', () => {
  const b = extractBriefHeuristic(catalog, 'A conference with presentations, theatre style, and a seated lunch.')
  expect(catalog.setupStyles.find((s) => s.id === b.setupStyleId)?.key).toBe('theater')
})

describe('space matching', () => {
  it('puts the room that fits a 20-person daytime conference first, with reasons', () => {
    const brief = extractBriefHeuristic(catalog, 'conference with coffee breaks')
    const c = matchSpaces(catalog, { date: '2026-11-10', startTime: '09:00', endTime: '17:00', guests: 20 }, brief)
    expect(c[0].spaceId).toBe(GREEN)
    expect(c[0].fits).toBe(true)
    expect(c[0].reasons[0].en).toContain('Fits 20 guests')
    expect(c[0].estimateGross).toBeGreaterThan(0)
    // An evening-only bar cannot host a 09:00–17:00 event
    const roof = c.find((x) => x.spaceId === 'v_1774966243624')!
    expect(roof.fits).toBe(false)
    expect(roof.problems.some((p) => p.en?.startsWith('Available'))).toBe(true)
  })

  it('never offers unconfigured (inactive) spaces', () => {
    const c = matchSpaces(catalog, { date: '2026-11-10', startTime: '12:00', endTime: '14:00', guests: 10 })
    expect(c.some((x) => x.spaceId === 'v_1793111250360')).toBe(false)
  })
})

describe('conversation state machine', () => {
  it('starts with the description and prefills the details from it', () => {
    let s = initialState('en')
    expect(s.step).toBe('brief')
    s = run([{ type: 'set_brief', brief: extractBriefHeuristic(catalog, 'A sales offsite for 25–30 people with lunch') }], s)
    expect(s.step).toBe('basics')
    expect(s.selection.guests).toBe(30)
    expect(s.brief!.facts).toEqual({ guests: 30 })
    s = run([basics], s)
    expect(s.step).toBe('space')
    expect(s.selection.guests).toBe((basics as { guests: number }).guests) // the client's confirmed number wins
  })

  it('skips details already given and walks brief → space → setup → fnb with smart defaults', () => {
    let s = run([basics])
    expect(s.step).toBe('brief')
    s = run([{ type: 'set_brief', brief: extractBriefHeuristic(catalog, 'conference, theatre style, coffee breaks') }], s)
    expect(s.step).toBe('space')
    expect(s.candidates![0].spaceId).toBe(GREEN)
    s = run([{ type: 'choose_space', spaceId: GREEN }], s)
    // Brief asked for theatre and the Green Room has it → setup pre-chosen, still shown to confirm
    expect(s.selection.setupStyleId).toBe('setup_theater')
    expect(s.step).toBe('setup')
    s = run([{ type: 'continue' }], s)
    expect(s.step).toBe('fnb')
    expect(s.fnbCategoryIds![0]).toBe('coffeeBreaks')
  })

  it('rejects invalid input with a bilingual error and keeps state', () => {
    const r = reduce(catalog, initialState('bg'), { ...basics, contact: { ...(basics as { contact: never }).contact, email: 'nope' } } as FlowAction)
    expect(r.error?.bg).toContain('имейл')
    expect(r.state.step).toBe('brief') // unchanged
  })

  it('keeps per-person menus in sync with the headcount', () => {
    let s = run([basics, { type: 'set_brief', brief: extractBriefHeuristic(catalog, 'meeting') }, { type: 'choose_space', spaceId: GREEN }, { type: 'set_menu', menuId: 'cc1', qty: 20 }])
    s = run([{ type: 'set_guests', guests: 25 }], s)
    expect(s.selection.menus!.find((m) => m.menuId === 'cc1')!.qty).toBe(25)
  })

  it('drops extras and F&B that the newly chosen space does not offer', () => {
    let s = run([basics, { type: 'set_brief', brief: extractBriefHeuristic(catalog, 'meeting') }, { type: 'choose_space', spaceId: GREEN }])
    s = run([{ type: 'set_extra', extraId: 'svc_1774869603580', qty: 1 }], s) // pointer, offered in Green Room
    s = run([{ type: 'set_time', startTime: '18:00', endTime: '22:00' }, { type: 'choose_space', spaceId: 'v_1774966243624' }], s) // Rooftop: no pointer
    expect(s.selection.extras).toEqual([])
  })

  it('only allows submit when complete and rule-clean', () => {
    let s = run([basics, { type: 'set_brief', brief: extractBriefHeuristic(catalog, 'meeting') }, { type: 'choose_space', spaceId: GREEN }, { type: 'choose_setup', setupStyleId: 'setup_boardroom' }])
    expect(canSubmit(catalog, s).ok).toBe(false) // 20 guests > boardroom 16
    s = run([{ type: 'choose_setup', setupStyleId: 'setup_theater' }], s)
    expect(canSubmit(catalog, s)).toEqual({ ok: true, reasons: [] })
  })

  it('respects staff-scoped links (F&B only)', () => {
    const start = { ...initialState('en', {}, ['basics', 'fnb']) }
    const s = run([basics], start)
    expect(s.step).toBe('fnb')
  })
})
