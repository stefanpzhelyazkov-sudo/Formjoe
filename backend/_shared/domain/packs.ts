/**
 * Packs ("10 mini burgers") are items with unit 'pack', not menus. Older catalogs have them as
 * menus priced per pack; staff turn those into items with one click.
 */
import type { Catalog, FnbItem, Localized, PresetMenu } from './types.ts'

export const isPackMenu = (m: PresetMenu) => m.pricing === 'per_pack'

/** The item that replaces a pack menu: same name, price, picture and category; contents as its description. */
export function packMenuToItem(catalog: Catalog, m: PresetMenu): FnbItem {
  const pieces = m.includes.reduce((sum, i) => sum + (i.qty > 0 ? i.qty : 0), 0)
  const contents = (l: 'en' | 'bg') =>
    m.includes
      .map((i) => {
        const it = catalog.fnbItems.find((x) => x.id === i.itemId)
        const name = it?.name[l] ?? it?.name.en
        return name ? `${i.qty} × ${name}` : ''
      })
      .filter(Boolean)
      .join(', ')
  const description: Localized = {}
  for (const l of ['en', 'bg'] as const) {
    const own = m.description[l]?.trim()
    const list = contents(l)
    const text = [own, list].filter(Boolean).join(own && list ? ': ' : '')
    if (text) description[l] = text
  }
  const sort = Math.max(0, ...catalog.fnbItems.filter((i) => i.categoryId === m.categoryId).map((i) => i.sort + 1))
  return {
    id: m.id.startsWith('menu_') ? m.id.replace(/^menu_/, 'item_') : `item_${m.id}`,
    categoryId: m.categoryId,
    name: m.name,
    description,
    price: m.price,
    unit: 'pack',
    ...(pieces > 0 ? { portionQty: pieces } : {}),
    ...(m.imageUrl ? { imageUrl: m.imageUrl } : {}),
    dietary: [],
    sort,
  }
}
