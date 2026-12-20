import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyPatch, applyUndo, scopePatch, undoFor, withEdits, type CatalogPatch } from '../catalog-patch.ts'
import type { Catalog, Space } from '../types.ts'

const seed: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))
const clone = (): Catalog => structuredClone(seed)

const proposal = (c: Catalog): CatalogPatch => ({
  ops: [
    { op: 'upsert_category', value: { id: 'cat_new', name: { en: 'Coffee breaks' } } },
    { op: 'upsert_item', value: { id: 'it_new', categoryId: 'cat_new', name: { en: 'Croissant' }, price: { eur: 3.5, vatIncluded: true } as never, unit: 'piece' } },
    { op: 'upsert_space', value: { id: c.spaces[0].id, areaSqm: 999 } },
  ],
})

describe('import review', () => {
  it('ids are fixed once proposed, so previews and apply agree', () => {
    const c = clone()
    const p = scopePatch(c, proposal(c))
    const a = applyPatch(c, p).applied.map((x) => x.id)
    const b = applyPatch(c, p).applied.map((x) => x.id)
    expect(a).toEqual(b)
    expect(a[0]).not.toBe('cat_new')
    // The item still points at its (renamed) category.
    const r = applyPatch(c, p)
    expect(r.catalog.fnbItems.find((i) => i.id === a[1])!.categoryId).toBe(a[0])
  })

  it('an item corrected before saving replaces what was proposed', () => {
    const c = clone()
    const r = applyPatch(c, scopePatch(c, proposal(c)))
    const sp = r.catalog.spaces.find((s) => s.id === c.spaces[0].id)!
    const fixed = withEdits(r, [{ index: 2, value: { ...sp, areaSqm: 120, tenantId: 'someone-else' } as Space }])
    const out = fixed.catalog.spaces.find((s) => s.id === sp.id)!
    expect(out.areaSqm).toBe(120)
    expect(out.tenantId).toBe(c.tenant.id)
  })

  it('undo removes what the import created and restores what it changed', () => {
    const c = clone()
    const r = applyPatch(c, scopePatch(c, proposal(c)))
    const undo = undoFor(c, r.applied)
    const back = applyUndo(r.catalog, undo)
    expect(back.catalog.fnbCategories.map((x) => x.id).sort()).toEqual(c.fnbCategories.map((x) => x.id).sort())
    expect(back.catalog.fnbItems).toHaveLength(c.fnbItems.length)
    expect(back.catalog.spaces[0].areaSqm).toBe(c.spaces[0].areaSqm)
    expect(back.applied.filter((x) => x.kind === 'delete').map((x) => x.entity).sort()).toEqual(['category', 'item'])
  })
})
