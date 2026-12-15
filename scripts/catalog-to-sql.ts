/**
 * Usage: node scripts/catalog-to-sql.ts <catalog.json> > seed.sql
 * Emits idempotent INSERTs (upsert on id) for one tenant's catalog.
 */
import { readFileSync } from 'node:fs'
import type { Catalog } from '../supabase/functions/_shared/domain/types.ts'

const c: Catalog = JSON.parse(readFileSync(process.argv[2], 'utf8'))

const q = (v: unknown): string => {
  if (v === undefined || v === null) return 'null'
  if (typeof v === 'number') return String(v)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return `array[${v.map(q).join(',')}]::text[]`
  if (typeof v === 'object') return `${q(JSON.stringify(v))}::jsonb`
  return `'${String(v).replace(/'/g, "''")}'`
}
const json = (v: unknown) => (v === undefined || v === null ? 'null' : `${q(JSON.stringify(v))}::jsonb`)

function upsert(table: string, row: Record<string, string>, conflict = 'id') {
  const cols = Object.keys(row)
  const updates = cols.filter((k) => !conflict.split(',').includes(k)).map((k) => `${k} = excluded.${k}`)
  return `insert into public.${table} (${cols.join(', ')}) values (${cols.map((k) => row[k]).join(', ')})\n  on conflict (${conflict}) do update set ${updates.join(', ')};`
}

const t = c.tenant
const out: string[] = ['begin;']
out.push(upsert('tenants', {
  id: q(t.id), slug: q(t.slug), name: q(t.name), currency: q(t.currency), locales: q(t.locales),
  default_locale: q(t.defaultLocale), timezone: q(t.timezone), vat: json(t.vat), branding: json(t.branding),
}))
for (const s of c.setupStyles) out.push(upsert('setup_styles', { id: q(s.id), tenant_id: q(t.id), key: q(s.key), name: json(s.name) }))
for (const p of c.policies) out.push(upsert('policies', { id: q(p.id), tenant_id: q(t.id), name: q(p.name), body: json(p.body), event_type_ids: q(p.eventTypeIds), deposit_percent: q(p.depositPercent) }))
c.eventTypes.forEach((e, i) => out.push(upsert('event_types', { id: q(e.id), tenant_id: q(t.id), name: json(e.name), icon: q(e.icon), fnb_category_ids: q(e.fnbCategoryIds), policy_id: q(e.policyId), sort: q(i) })))
for (const s of c.spaces) {
  out.push(upsert('spaces', {
    id: q(s.id), tenant_id: q(t.id), name: json(s.name), description: json(s.description), capacity: q(s.capacity),
    images: q(s.images), event_type_ids: q(s.eventTypeIds), fnb_category_ids: q(s.fnbCategoryIds),
    availability: json(s.availability), overtime: json(s.overtime), pricing: json(s.pricing), weekday_rules: json(s.weekdayRules),
    min_drink_spend: json(s.minDrinkSpend), add_on_spaces: json(s.addOnSpaces), service_fee_percent: q(s.serviceFeePercent),
    exclusivity: q(s.exclusivity), tags: q(s.tags), sort: q(s.sort), active: q(s.active),
  }))
  for (const su of s.setups) out.push(upsert('space_setups', { space_id: q(s.id), setup_style_id: q(su.setupStyleId), tenant_id: q(t.id), capacity: q(su.capacity), image_url: q(su.imageUrl) }, 'space_id,setup_style_id'))
}
for (const f of c.fnbCategories) out.push(upsert('fnb_categories', {
  id: q(f.id), tenant_id: q(t.id), name: json(f.name), description: json(f.description), icon: q(f.icon), counts_toward_min_drink_spend: q(f.countsTowardMinDrinkSpend),
  presentation: q(f.presentation), min_qty_per_item: q(f.minQtyPerItem), min_spend: json(f.minSpend), note: json(f.note), sort: q(f.sort),
}))
for (const i of c.fnbItems) out.push(upsert('fnb_items', {
  id: q(i.id), tenant_id: q(t.id), category_id: q(i.categoryId), name: json(i.name), description: json(i.description), price: json(i.price),
  unit: q(i.unit), serving: q(i.serving), portion_qty: q(i.portionQty), image_url: q(i.imageUrl), dietary: q(i.dietary), course: q(i.course), sort: q(i.sort),
}))
for (const m of c.presetMenus) out.push(upsert('preset_menus', {
  id: q(m.id), tenant_id: q(t.id), category_id: q(m.categoryId), name: json(m.name), description: json(m.description), pricing: q(m.pricing),
  price: json(m.price), min_people: q(m.minPeople), courses: json(m.courses), includes: json(m.includes), promo_label: json(m.promoLabel), image_url: q(m.imageUrl), sort: q(m.sort),
}))
for (const x of c.extras) out.push(upsert('extras', {
  id: q(x.id), tenant_id: q(t.id), name: json(x.name), price: json(x.price), unit: q(x.unit), max_qty: q(x.maxQty), options: json(x.options),
  space_ids: q(x.spaceIds), complimentary_in_space_ids: q(x.complimentaryInSpaceIds), sort: q(x.sort),
}))
for (const r of c.roomTypes) out.push(upsert('room_types', {
  id: q(r.id), tenant_id: q(t.id), name: json(r.name), amenities: json(r.amenities), images: q(r.images), price_single: json(r.priceSingle),
  price_double: json(r.priceDouble), rack_single: json(r.rackSingle), rack_double: json(r.rackDouble), breakfast_per_person: json(r.breakfastPerPerson), sort: q(r.sort),
}))
out.push('commit;')
console.log(out.join('\n'))
