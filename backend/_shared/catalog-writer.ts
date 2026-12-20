/** Persist the result of an approved CatalogPatch (service role; caller already authorized). */
import type { AppliedOp } from './domain/catalog-patch.ts'
import { blackoutToRow, categoryToRow, feeToRow, eventTypeToRow, extraToRow, itemToRow, locationToRow, menuToRow, packageToRow, rateSeasonToRow, roomToRow, serviceCategoryToRow, setupStyleToRow, spaceToRows } from './domain/db.ts'
import type { Catalog } from './domain/types.ts'
import { db } from './store.ts'

const TABLE: Record<AppliedOp['entity'], string> = {
  category: 'fnb_categories',
  item: 'fnb_items',
  menu: 'preset_menus',
  space: 'spaces',
  extra: 'extras',
  room: 'room_types',
  event_type: 'event_types',
  setup_style: 'setup_styles',
  location: 'locations',
  service_category: 'service_categories',
  package: 'packages',
  rate_season: 'rate_seasons',
  blackout: 'blackouts',
  fee: 'fees',
}

// Parents before children so foreign keys hold within one patch.
const ORDER: AppliedOp['entity'][] = ['setup_style', 'location', 'category', 'service_category', 'event_type', 'space', 'item', 'menu', 'extra', 'room', 'package', 'rate_season', 'blackout', 'fee']

export async function writeApplied(c: Catalog, applied: AppliedOp[]) {
  const tid = c.tenant.id
  // Children before parents (items before their category, setups before their hall).
  const deletes = applied.filter((a) => a.kind === 'delete').sort((a, b) => ORDER.indexOf(b.entity) - ORDER.indexOf(a.entity))
  const upserts = applied.filter((a) => a.kind !== 'delete').sort((a, b) => ORDER.indexOf(a.entity) - ORDER.indexOf(b.entity))
  for (const a of upserts) {
    let row: Record<string, unknown> | undefined
    switch (a.entity) {
      case 'category': row = categoryToRow(c.fnbCategories.find((x) => x.id === a.id)!); break
      case 'item': row = itemToRow(c.fnbItems.find((x) => x.id === a.id)!, tid); break
      case 'menu': row = menuToRow(c.presetMenus.find((x) => x.id === a.id)!, tid); break
      case 'extra': row = extraToRow(c.extras.find((x) => x.id === a.id)!); break
      case 'room': row = roomToRow(c.roomTypes.find((x) => x.id === a.id)!); break
      case 'event_type': row = eventTypeToRow(c.eventTypes.find((x) => x.id === a.id)!, c.eventTypes.findIndex((x) => x.id === a.id)); break
      case 'setup_style': row = setupStyleToRow(c.setupStyles.find((x) => x.id === a.id)!, tid); break
      case 'location': row = locationToRow(c.locations.find((x) => x.id === a.id)!); break
      case 'service_category': row = serviceCategoryToRow(c.serviceCategories.find((x) => x.id === a.id)!); break
      case 'package': row = packageToRow(c.packages.find((x) => x.id === a.id)!); break
      case 'rate_season': row = rateSeasonToRow(c.rateSeasons.find((x) => x.id === a.id)!); break
      case 'blackout': row = blackoutToRow(c.blackouts.find((x) => x.id === a.id)!); break
      case 'fee': row = feeToRow(c.fees.find((x) => x.id === a.id)!); break
      case 'space': {
        const { space, setups } = spaceToRows(c.spaces.find((x) => x.id === a.id)!)
        await check(db().from('spaces').upsert(space))
        await check(db().from('space_setups').delete().eq('space_id', a.id))
        if (setups.length) await check(db().from('space_setups').insert(setups))
        continue
      }
    }
    await check(db().from(TABLE[a.entity]).upsert(row!))
  }
  for (const a of deletes) await check(db().from(TABLE[a.entity]).delete().eq('id', a.id).eq('tenant_id', tid))
}

async function check(p: PromiseLike<{ error: unknown }>) {
  const { error } = await p
  if (error) throw error
}
