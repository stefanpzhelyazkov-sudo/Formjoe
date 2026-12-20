// @vitest-environment node
/** Catalog polish: packs are items sold per pack; old pack menus convert with one click. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyPatch } from '../catalog-patch.ts'
import { isPackMenu, packMenuToItem } from '../packs.ts'
import { priceSelection } from '../pricing.ts'
import type { Catalog } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const PACK10 = 'cm_1774648075908'

describe('packs', () => {
  it('turns a pack menu into an item sold per pack, keeping price, category and contents', () => {
    const m = seed.presetMenus.find((x) => x.id === PACK10)!
    expect(isPackMenu(m)).toBe(true)
    const it = packMenuToItem(seed, m)
    expect(it).toMatchObject({ categoryId: m.categoryId, name: m.name, price: m.price, unit: 'pack', portionQty: m.includes.reduce((s, i) => s + i.qty, 0) })
    expect(it.description.en).toMatch(/^1 × /)
    expect(it.id).not.toBe(m.id)
  })
  it('prices the converted pack like before, and shows what is in it on the line', () => {
    const m = seed.presetMenus.find((x) => x.id === PACK10)!
    const item = packMenuToItem(seed, m)
    const before = priceSelection(seed, { date: '2027-03-11', startTime: '18:00', endTime: '22:00', guests: 30, menus: [{ menuId: m.id, qty: 3 }] })
    const after = priceSelection({ ...seed, fnbItems: [...seed.fnbItems, item], presetMenus: seed.presetMenus.filter((x) => x.id !== m.id) }, { date: '2027-03-11', startTime: '18:00', endTime: '22:00', guests: 30, items: [{ itemId: item.id, qty: 3 }] })
    expect(after.totals.gross).toBe(before.totals.gross)
    expect(after.lines[0].detail).toEqual(item.description)
  })
  it('a pack the AI reads from a file becomes an item, not a menu', () => {
    const cat = seed.fnbCategories[0].id
    const r = applyPatch(seed, { summary: { en: 'x' }, ops: [{ op: 'upsert_menu', value: { categoryId: cat, name: { en: 'Pack of 12 mini burgers' }, pricing: 'per_pack', price: { eur: 36, vatIncluded: true } } }] } as never)
    expect(r.catalog.presetMenus.some((m) => m.name.en === 'Pack of 12 mini burgers')).toBe(false)
    expect(r.catalog.fnbItems.find((i) => i.name.en === 'Pack of 12 mini burgers')).toMatchObject({ unit: 'pack', price: { amount: 3600 } })
  })
})
