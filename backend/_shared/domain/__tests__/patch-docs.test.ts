// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyPatch, setupProgress } from '../catalog-patch.ts'
import { renderKitchenSheet, renderOffer, renderOpsSheet, type DocContext } from '../documents.ts'
import { priceSelection } from '../pricing.ts'
import type { Catalog } from '../types.ts'

const catalog: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))

describe('catalog patches from the setup assistant', () => {
  it('creates a new category with items from friendly AI output', () => {
    const r = applyPatch(catalog, {
      ops: [
        { op: 'upsert_category', value: { id: 'cat_beer', name: { en: 'Beer', bg: 'Бира' }, presentation: 'per_item', countsTowardMinDrinkSpend: true } },
        { op: 'upsert_item', value: { categoryId: 'cat_beer', name: { en: 'Corona 330ml' }, price: { eur: 4.2, vatIncluded: true } as never } },
        { op: 'upsert_item', value: { categoryId: 'cat_beer', name: { en: 'Stella Artois' }, price: 3.7 as never } },
      ],
    })
    expect(r.errors).toEqual([])
    // The invented id is replaced by a unique one, and the items follow it.
    const beer = r.catalog.fnbCategories.find((x) => x.name.en === 'Beer')!
    expect(beer.id).not.toBe('cat_beer')
    expect(beer.id.startsWith('cat_beer_')).toBe(true)
    const beers = r.catalog.fnbItems.filter((i) => i.categoryId === beer.id)
    expect(beers.map((b) => b.price)).toEqual([
      { amount: 420, vatRate: 20, includesVat: true },
      { amount: 370, vatRate: 20, includesVat: true },
    ])
    expect(r.applied.map((a) => a.kind)).toEqual(['create', 'create', 'create'])
  })

  it('rejects hallucinated references and missing prices without touching the rest', () => {
    const r = applyPatch(catalog, {
      ops: [
        { op: 'upsert_item', value: { categoryId: 'does_not_exist', name: { en: 'Ghost' }, price: 5 as never } },
        { op: 'upsert_item', value: { categoryId: 'cocktailBites', name: { en: 'No price' } } },
        { op: 'upsert_extra', value: { name: { en: 'Projector' }, price: 80 as never, spaceIds: ['v_1774878922902', 'nope'] } },
      ],
    })
    expect(r.errors.map((e) => e.index)).toEqual([0, 1])
    expect(r.catalog.extras.find((x) => x.name.en === 'Projector')!.spaceIds).toEqual(['v_1774878922902'])
  })

  it('keeps a space without setups as a draft, and rooms at the accommodation VAT rate', () => {
    const r = applyPatch(catalog, {
      ops: [
        { op: 'upsert_space', value: { name: { en: 'Library' }, pricing: { mode: 'flat', rent: { eur: 300 } } as never } },
        { op: 'upsert_room', value: { name: { en: 'Suite' }, priceSingle: { eur: 150, vatIncluded: false } as never } },
      ],
    })
    expect(r.errors).toEqual([])
    expect(r.catalog.spaces.find((s) => s.name.en === 'Library')!.active).toBe(false)
    expect(r.catalog.roomTypes.find((s) => s.name.en === 'Suite')!.priceSingle).toEqual({ amount: 15000, vatRate: 9, includesVat: false })
  })

  it('deleting a category removes its items and menus', () => {
    const r = applyPatch(catalog, { ops: [{ op: 'delete', entity: 'category', id: 'cocktailBites' }] })
    expect(r.catalog.fnbItems.some((i) => i.categoryId === 'cocktailBites')).toBe(false)
    expect(r.catalog.presetMenus.some((i) => i.categoryId === 'cocktailBites')).toBe(false)
  })

  it('reports setup progress', () => {
    // Kitchen59 has no house rules yet: 6 of 7 checks.
    expect(setupProgress(catalog)).toMatchObject({ percent: 86, canGoLive: true })
    expect(setupProgress(catalog).checks.rules).toBe(false)
  })
})

describe('documents from one offer', () => {
  const sel = {
    date: '2026-11-14', startTime: '09:30', endTime: '12:30', guests: 25,
    spaceId: 'v_1774878922902', setupStyleId: 'setup_theater',
    menus: [{ menuId: 'cat_mu3vdpmds8od_1789549186549_0', qty: 25, dishIds: ['d_1789549186549_0_1_2', 'd_1789549186549_0_2_4', 'd_1789549186549_0_3_3'] }, { menuId: 'cc1', qty: 25 }],
    items: [{ itemId: 'cb_1789549567031', qty: 25 }],
    extras: [{ extraId: 'svc_1774869010306', qty: 1 }],
  }
  const offer = priceSelection(catalog, sel)
  const ctx: DocContext = {
    catalog, locale: 'en', version: 1, lines: offer.lines, totals: offer.totals,
    inquiry: { token: 't', firstName: 'Maria', lastName: 'Ivanova', company: 'Acme', date: sel.date, startTime: sel.startTime, endTime: sel.endTime, guests: 25, spaceId: sel.spaceId, setupStyleId: sel.setupStyleId, eventTypeId: 'et_1774873029578', notes: '2 vegetarians <script>' },
  }

  it('offer shows totals, terms and escapes client text', () => {
    const html = renderOffer(ctx)
    expect(html).toContain('Total incl. VAT')
    expect(html).toContain('50% deposit')
    expect(renderKitchenSheet(ctx)).toContain('2 vegetarians &lt;script&gt;')
  })

  it('kitchen sheet has only F&B, grouped by category, with the chosen dishes', () => {
    const html = renderKitchenSheet(ctx)
    expect(html).toContain('Coffee Breaks')
    expect(html).toContain('Horiatiki')
    expect(html).not.toContain('Flipchart')
  })

  it('ops sheet lists space and equipment', () => {
    const html = renderOpsSheet(ctx)
    expect(html).toContain('Green Room')
    expect(html).toContain('Flipchart')
  })

  it('prints the venue legal entity on the offer', () => {
    const withLegal = { ...ctx, catalog: { ...catalog, tenant: { ...catalog.tenant, legal: { legalName: 'Kitchen 59 EOOD', vatNumber: 'BG123456789' } } } }
    expect(renderOffer(withLegal)).toContain('Kitchen 59 EOOD · VAT BG123456789')
  })

  it('renders in Bulgarian', () => {
    expect(renderOffer({ ...ctx, locale: 'bg' })).toContain('Общо с ДДС')
  })
})
