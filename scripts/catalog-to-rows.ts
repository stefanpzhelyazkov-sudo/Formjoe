/**
 * Usage: node scripts/catalog-to-rows.ts <catalog.json> > rows.json
 * Emits { table: rows[] } in insert order, for loading with jsonb_populate_recordset
 * (see docs/DEPLOY.md → "Load Kitchen59").
 */
import { readFileSync } from 'node:fs'
import type { Catalog } from '../supabase/functions/_shared/domain/types.ts'
import { categoryToRow, eventTypeToRow, extraToRow, itemToRow, menuToRow, policyToRow, roomToRow, setupStyleToRow, spaceToRows } from '../supabase/functions/_shared/domain/db.ts'

const c: Catalog = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const t = c.tenant
const spaces = c.spaces.map(spaceToRows)
const out = {
  tenants: [{ id: t.id, slug: t.slug, name: t.name, currency: t.currency, locales: t.locales, default_locale: t.defaultLocale, timezone: t.timezone, vat: t.vat, branding: t.branding }],
  setup_styles: c.setupStyles.map((s) => setupStyleToRow(s, t.id)),
  fnb_categories: c.fnbCategories.map(categoryToRow),
  policies: c.policies.map(policyToRow),
  event_types: c.eventTypes.map((e, i) => eventTypeToRow(e, i)),
  spaces: spaces.map((s) => s.space),
  space_setups: spaces.flatMap((s) => s.setups),
  fnb_items: c.fnbItems.map((i) => itemToRow(i, t.id)),
  preset_menus: c.presetMenus.map((m) => menuToRow(m, t.id)),
  extras: c.extras.map(extraToRow),
  room_types: c.roomTypes.map(roomToRow),
}
console.log(JSON.stringify(out))
