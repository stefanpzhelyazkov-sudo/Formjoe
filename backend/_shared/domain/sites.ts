/**
 * Sites (locations) share one catalog. A site can re-price an item or hide it there.
 * `catalogAt` returns the catalog as one site sees it; pricing and the client flow use it
 * once the hall (and so the site) is known.
 */
import type { Catalog, Id, LocationOverride, OverrideKind } from './types.ts'

export function overridesAt(catalog: Catalog, locationId: Id | undefined): Map<string, LocationOverride> {
  const m = new Map<string, LocationOverride>()
  if (!locationId) return m
  for (const o of catalog.locationOverrides ?? []) if (o.locationId === locationId) m.set(`${o.kind}:${o.itemId}`, o)
  return m
}

/** The catalog as sold at one site. Without a site (or overrides) the catalog is returned as is. */
export function catalogAt(catalog: Catalog, locationId: Id | undefined): Catalog {
  const ov = overridesAt(catalog, locationId)
  if (!ov.size) return catalog
  const get = (k: OverrideKind, id: Id) => ov.get(`${k}:${id}`)
  const keep = (k: OverrideKind) => (x: { id: Id }) => !get(k, x.id)?.hidden
  return {
    ...catalog,
    fnbItems: catalog.fnbItems.filter(keep('fnb_item')).map((i) => ({ ...i, price: get('fnb_item', i.id)?.price ?? i.price })),
    presetMenus: catalog.presetMenus.filter(keep('preset_menu')).map((m) => ({ ...m, price: get('preset_menu', m.id)?.price ?? m.price })),
    extras: catalog.extras.filter(keep('extra')).map((x) => ({ ...x, price: get('extra', x.id)?.price ?? x.price })),
    packages: catalog.packages.filter(keep('package')).map((p) => ({ ...p, price: get('package', p.id)?.price ?? p.price })),
    roomTypes: catalog.roomTypes.filter(keep('room')).map((r) => {
      const o = get('room', r.id)
      return o ? { ...r, priceSingle: o.price ?? r.priceSingle, priceDouble: o.priceDouble ?? r.priceDouble } : r
    }),
  }
}

/** The site a hall belongs to. */
export const siteOfSpace = (catalog: Catalog, spaceId: Id | undefined) => catalog.spaces.find((s) => s.id === spaceId)?.locationId
