/**
 * Row ⇄ domain mappers for the Postgres schema (db/migrations).
 * Pure functions: the caller does the I/O (supabase-js in the browser or in Deno).
 */
import type {
  Catalog,
  EventType,
  Extra,
  FnbCategory,
  FnbItem,
  Locale,
  Policy,
  PresetMenu,
  RoomType,
  SetupStyle,
  Space,
  Tenant,
} from './types.ts'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export const CATALOG_TABLES = [
  'setup_styles',
  'event_types',
  'spaces',
  'space_setups',
  'fnb_categories',
  'fnb_items',
  'preset_menus',
  'extras',
  'room_types',
  'policies',
] as const
export type CatalogTable = (typeof CATALOG_TABLES)[number]

const u = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v)

export function tenantFromRow(r: Row): Tenant {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    currency: r.currency,
    locales: r.locales as Locale[],
    defaultLocale: r.default_locale as Locale,
    timezone: r.timezone,
    vat: r.vat ?? { standard: 20, accommodation: 9 },
    legal: r.legal ?? undefined,
    branding: r.branding ?? {},
  }
}

export function catalogFromRows(tenantRow: Row, rows: Record<CatalogTable, Row[]>): Catalog {
  const setups = rows.space_setups
  const spaces: Space[] = rows.spaces.map((s) => ({
    id: s.id,
    tenantId: s.tenant_id,
    name: s.name,
    description: s.description,
    capacity: s.capacity,
    images: s.images ?? [],
    setups: setups
      .filter((x) => x.space_id === s.id)
      .map((x) => ({ setupStyleId: x.setup_style_id, capacity: x.capacity, imageUrl: u(x.image_url) })),
    eventTypeIds: s.event_type_ids ?? [],
    fnbCategoryIds: s.fnb_category_ids ?? [],
    availability: s.availability ?? [],
    overtime: u(s.overtime),
    pricing: s.pricing,
    weekdayRules: u(s.weekday_rules),
    minDrinkSpend: u(s.min_drink_spend),
    addOnSpaces: s.add_on_spaces ?? [],
    serviceFeePercent: s.service_fee_percent == null ? undefined : Number(s.service_fee_percent),
    exclusivity: s.exclusivity,
    tags: s.tags ?? [],
    sort: s.sort,
    active: s.active,
  }))
  return {
    tenant: tenantFromRow(tenantRow),
    spaces: spaces.sort((a, b) => a.sort - b.sort),
    setupStyles: rows.setup_styles.map((r): SetupStyle => ({ id: r.id, key: r.key, name: r.name })),
    eventTypes: rows.event_types
      .sort((a, b) => a.sort - b.sort)
      .map((r): EventType => ({ id: r.id, tenantId: r.tenant_id, name: r.name, icon: u(r.icon), fnbCategoryIds: r.fnb_category_ids ?? [], policyId: u(r.policy_id) })),
    fnbCategories: rows.fnb_categories
      .sort((a, b) => a.sort - b.sort)
      .map((r): FnbCategory => ({
        id: r.id,
        tenantId: r.tenant_id,
        name: r.name,
        description: r.description,
        icon: u(r.icon),
        presentation: r.presentation,
        countsTowardMinDrinkSpend: !!r.counts_toward_min_drink_spend,
        minQtyPerItem: u(r.min_qty_per_item),
        minSpend: u(r.min_spend),
        note: u(r.note),
        sort: r.sort,
      })),
    fnbItems: rows.fnb_items
      .sort((a, b) => a.sort - b.sort)
      .map((r): FnbItem => ({
        id: r.id,
        categoryId: r.category_id,
        name: r.name,
        description: r.description,
        price: r.price,
        unit: r.unit,
        serving: u(r.serving),
        portionQty: u(r.portion_qty),
        imageUrl: u(r.image_url),
        dietary: r.dietary ?? [],
        course: u(r.course),
        sort: r.sort,
      })),
    presetMenus: rows.preset_menus
      .sort((a, b) => a.sort - b.sort)
      .map((r): PresetMenu => ({
        id: r.id,
        categoryId: r.category_id,
        name: r.name,
        description: r.description,
        pricing: r.pricing,
        price: r.price,
        minPeople: u(r.min_people),
        courses: r.courses ?? [],
        includes: r.includes ?? [],
        promoLabel: u(r.promo_label),
        imageUrl: u(r.image_url),
        sort: r.sort,
      })),
    extras: rows.extras
      .sort((a, b) => a.sort - b.sort)
      .map((r): Extra => ({
        id: r.id,
        tenantId: r.tenant_id,
        name: r.name,
        price: r.price,
        unit: r.unit,
        maxQty: r.max_qty,
        options: r.options ?? [],
        spaceIds: r.space_ids ?? [],
        complimentaryInSpaceIds: r.complimentary_in_space_ids ?? [],
        sort: r.sort,
      })),
    roomTypes: rows.room_types
      .sort((a, b) => a.sort - b.sort)
      .map((r): RoomType => ({
        id: r.id,
        tenantId: r.tenant_id,
        name: r.name,
        amenities: r.amenities,
        images: r.images ?? [],
        priceSingle: r.price_single,
        priceDouble: r.price_double,
        rackSingle: u(r.rack_single),
        rackDouble: u(r.rack_double),
        breakfastPerPerson: u(r.breakfast_per_person),
        sort: r.sort,
      })),
    policies: rows.policies.map((r): Policy => ({
      id: r.id,
      tenantId: r.tenant_id,
      name: r.name,
      body: r.body,
      eventTypeIds: r.event_type_ids ?? [],
      depositPercent: r.deposit_percent == null ? undefined : Number(r.deposit_percent),
    })),
  }
}

// ─────────────── domain → rows (for writes) ───────────────

export function spaceToRows(s: Space): { space: Row; setups: Row[] } {
  return {
    space: {
      id: s.id,
      tenant_id: s.tenantId,
      name: s.name,
      description: s.description,
      capacity: s.capacity,
      images: s.images,
      event_type_ids: s.eventTypeIds,
      fnb_category_ids: s.fnbCategoryIds,
      availability: s.availability,
      overtime: s.overtime ?? null,
      pricing: s.pricing,
      weekday_rules: s.weekdayRules ?? null,
      min_drink_spend: s.minDrinkSpend ?? null,
      add_on_spaces: s.addOnSpaces,
      service_fee_percent: s.serviceFeePercent ?? null,
      exclusivity: s.exclusivity,
      tags: s.tags,
      sort: s.sort,
      active: s.active,
    },
    setups: s.setups.map((x) => ({
      space_id: s.id,
      setup_style_id: x.setupStyleId,
      tenant_id: s.tenantId,
      capacity: x.capacity,
      image_url: x.imageUrl ?? null,
    })),
  }
}

export const categoryToRow = (c: FnbCategory): Row => ({
  id: c.id,
  tenant_id: c.tenantId,
  name: c.name,
  description: c.description,
  icon: c.icon ?? null,
  presentation: c.presentation,
  counts_toward_min_drink_spend: c.countsTowardMinDrinkSpend,
  min_qty_per_item: c.minQtyPerItem ?? null,
  min_spend: c.minSpend ?? null,
  note: c.note ?? null,
  sort: c.sort,
})

export const itemToRow = (i: FnbItem, tenantId: string): Row => ({
  id: i.id,
  tenant_id: tenantId,
  category_id: i.categoryId,
  name: i.name,
  description: i.description,
  price: i.price,
  unit: i.unit,
  serving: i.serving ?? null,
  portion_qty: i.portionQty ?? null,
  image_url: i.imageUrl ?? null,
  dietary: i.dietary,
  course: i.course ?? null,
  sort: i.sort,
})

export const menuToRow = (m: PresetMenu, tenantId: string): Row => ({
  id: m.id,
  tenant_id: tenantId,
  category_id: m.categoryId,
  name: m.name,
  description: m.description,
  pricing: m.pricing,
  price: m.price,
  min_people: m.minPeople ?? null,
  courses: m.courses,
  includes: m.includes,
  promo_label: m.promoLabel ?? null,
  image_url: m.imageUrl ?? null,
  sort: m.sort,
})

export const extraToRow = (x: Extra): Row => ({
  id: x.id,
  tenant_id: x.tenantId,
  name: x.name,
  price: x.price,
  unit: x.unit,
  max_qty: x.maxQty,
  options: x.options,
  space_ids: x.spaceIds,
  complimentary_in_space_ids: x.complimentaryInSpaceIds,
  sort: x.sort,
})

export const roomToRow = (r: RoomType): Row => ({
  id: r.id,
  tenant_id: r.tenantId,
  name: r.name,
  amenities: r.amenities,
  images: r.images,
  price_single: r.priceSingle,
  price_double: r.priceDouble,
  rack_single: r.rackSingle ?? null,
  rack_double: r.rackDouble ?? null,
  breakfast_per_person: r.breakfastPerPerson ?? null,
  sort: r.sort,
})

export const eventTypeToRow = (e: EventType, sort = 0): Row => ({
  id: e.id,
  tenant_id: e.tenantId,
  name: e.name,
  icon: e.icon ?? null,
  fnb_category_ids: e.fnbCategoryIds,
  policy_id: e.policyId ?? null,
  sort,
})

export const policyToRow = (p: Policy): Row => ({
  id: p.id,
  tenant_id: p.tenantId,
  name: p.name,
  body: p.body,
  event_type_ids: p.eventTypeIds,
  deposit_percent: p.depositPercent ?? null,
})

export const setupStyleToRow = (s: SetupStyle, tenantId: string): Row => ({ id: s.id, tenant_id: tenantId, key: s.key, name: s.name })
