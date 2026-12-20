import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyPatch } from '../catalog-patch.ts'
import { CATALOG_TABLES, catalogFromRows, setupStyleToRow, spaceToRows } from '../db.ts'
import { matchSpaces } from '../flow.ts'
import { priceSelection } from '../pricing.ts'
import type { Catalog } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const clone = (): Catalog => structuredClone(seed)

describe('setups', () => {
  it('a new setup with a description, minimum and note round-trips through rows', () => {
    const c = clone()
    const space = c.spaces.find((s) => s.active && s.setups.length)!
    const r = applyPatch(c, {
      ops: [
        { op: 'upsert_setup_style', value: { id: 'setup_imperial', key: 'imperial', name: { en: 'Imperial', bg: 'Империал' }, description: { en: 'One long table', bg: 'Една дълга маса' } } },
        { op: 'upsert_space', value: { id: space.id, setups: [...space.setups, { setupStyleId: 'setup_imperial', capacity: 30, minGuests: 12, note: { en: 'Linen included' } }] } },
      ],
    })
    expect(r.errors).toEqual([])
    const st = r.catalog.setupStyles.find((s) => s.key === 'imperial')!
    expect(st.id).not.toBe('setup_imperial') // ids are made unique across venues
    expect(st.description).toEqual({ en: 'One long table', bg: 'Една дълга маса' })
    const sp = r.catalog.spaces.find((s) => s.id === space.id)!
    const added = sp.setups.find((s) => s.setupStyleId === st.id)!
    expect([added.capacity, added.minGuests, added.note]).toEqual([30, 12, { en: 'Linen included' }])

    const rows = Object.fromEntries(CATALOG_TABLES.map((t) => [t, [] as Record<string, unknown>[]])) as Parameters<typeof catalogFromRows>[1]
    const sr = spaceToRows(sp)
    rows.spaces = [sr.space]
    rows.space_setups = sr.setups
    rows.setup_styles = r.catalog.setupStyles.map((s) => setupStyleToRow(s, c.tenant.id))
    const back = catalogFromRows({ id: c.tenant.id, slug: 'k', name: 'K', currency: 'EUR', locales: ['en'], default_locale: 'en', timezone: 'Europe/Sofia' }, rows)
    expect(back.setupStyles.find((s) => s.id === st.id)).toEqual(st)
    expect(back.spaces[0].setups).toEqual(sp.setups)
  })

  it('a new setup with a key the venue already has reuses the existing one', () => {
    const c = clone()
    const existing = c.setupStyles[0]
    const r = applyPatch(c, { ops: [{ op: 'upsert_setup_style', value: { id: 'made_up', key: existing.key, name: existing.name } }] })
    expect(r.catalog.setupStyles.filter((s) => s.key === existing.key)).toHaveLength(1)
    expect(r.applied[0]).toMatchObject({ id: existing.id, kind: 'update' })
  })

  it('a group under the setup minimum gets a pricing issue and a matching problem', () => {
    const c = clone()
    const space = c.spaces.find((s) => s.active && s.setups.length)!
    const setup = space.setups[0]
    setup.minGuests = setup.capacity
    const sel = { date: '2027-03-10', startTime: '10:00', endTime: '14:00', guests: Math.max(1, setup.capacity - 1), spaceId: space.id, setupStyleId: setup.setupStyleId, items: [], menus: [], extras: [], rooms: [] }
    expect(priceSelection(c, sel).issues.map((i) => i.code)).toContain('below_setup_min_guests')
    expect(priceSelection(c, { ...sel, guests: setup.capacity }).issues.map((i) => i.code)).not.toContain('below_setup_min_guests')
    if (space.setups.length === 1) {
      const cand = matchSpaces(c, sel, { text: '', setupStyleId: setup.setupStyleId, fnbCategoryIds: [], wantsRooms: false, facts: {} } as never).find((x) => x.spaceId === space.id)!
      expect(cand.problems.some((p) => /at least/.test(p.en ?? ''))).toBe(true)
    }
  })
})
