/**
 * Row ⇄ domain mappers for the Postgres schema (db/migrations).
 * Pure functions: the caller does the I/O (supabase-js in the browser or in Deno).
 */
import type {
  Blackout,
  Catalog,
  Location,
  LocationOverride,
  Fee,
  Package,
  RateSeason,
  Rule,
  ServiceCategory,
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
  'locations',
  'service_categories',
  'packages',
  'rate_seasons',
  'blackouts',
  'rules',
  'location_overrides',
  'fees',
] as const
export type CatalogTable = (typeof CATALOG_TABLES)[number]

const u = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v)

export function tenantFromRow(r: Row): Tenant {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    currency: r.currency,
    ...(r.date_hold_days != null ? { dateHoldDays: Number(r.date_hold_days) } : {}),
    ...(r.response_hours != null ? { responseHours: Number(r.response_hours) } : {}),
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
    locationId: u(s.location_id),
    areaSqm: s.area_sqm == null ? undefined : Number(s.area_sqm),
    features: s.features ?? [],
    floorPlanUrl: u(s.floor_plan_url),
    name: s.name,
    description: s.description,
    capacity: s.capacity,
    images: s.images ?? [],
    setups: setups
      .filter((x) => x.space_id === s.id)
      .map((x) => ({ setupStyleId: x.setup_style_id, capacity: x.capacity, imageUrl: u(x.image_url), minGuests: x.min_guests == null ? undefined : Number(x.min_guests), note: x.note && Object.values(x.note).some(Boolean) ? x.note : undefined })),
    eventTypeIds: s.event_type_ids ?? [],
    fnbCategoryIds: s.fnb_category_ids ?? [],
    availability: s.availability ?? [],
    overtime: u(s.overtime),
    pricing: s.pricing,
    weekdayRules: u(s.weekday_rules),
    minDrinkSpend: u(s.min_drink_spend),
    addOnSpaces: s.add_on_spaces ?? [],
    exclusivity: s.exclusivity,
    tags: s.tags ?? [],
    sort: s.sort,
    active: s.active,
  }))
  const rowsOf = (t: CatalogTable) => rows[t] ?? []
  const bySort = (a: Row, b: Row) => (a.sort ?? 0) - (b.sort ?? 0)
  return {
    tenant: tenantFromRow(tenantRow),
    locations: rowsOf('locations')
      .sort(bySort)
      .map((r): Location => ({
        id: r.id,
        tenantId: r.tenant_id,
        name: r.name,
        description: r.description ?? {},
        address: u(r.address),
        city: u(r.city),
        country: u(r.country),
        timezone: u(r.timezone),
        images: r.images ?? [],
        sort: r.sort ?? 0,
        active: r.active ?? true,
      })),
    serviceCategories: rowsOf('service_categories')
      .sort(bySort)
      .map((r): ServiceCategory => ({ id: r.id, tenantId: r.tenant_id, name: r.name, description: r.description ?? {}, icon: u(r.icon), sort: r.sort ?? 0 })),
    packages: rowsOf('packages')
      .sort(bySort)
      .map((r): Package => ({
        id: r.id,
        tenantId: r.tenant_id,
        name: r.name,
        description: r.description ?? {},
        pricing: r.pricing,
        price: r.price,
        minGuests: u(r.min_guests),
        maxGuests: u(r.max_guests),
        spaceIds: r.space_ids ?? [],
        includesSpaceRent: !!r.includes_space_rent,
        waivesMinDrinkSpend: !!r.waives_min_drink_spend,
        menuIds: r.menu_ids ?? [],
        items: r.items ?? [],
        extraIds: r.extra_ids ?? [],
        imageUrl: u(r.image_url),
        sort: r.sort ?? 0,
        active: r.active ?? true,
      })),
    rateSeasons: rowsOf('rate_seasons')
      .sort(bySort)
      .map((r): RateSeason => ({
        id: r.id,
        tenantId: r.tenant_id,
        name: r.name,
        from: r.date_from,
        to: r.date_to,
        weekdays: r.weekdays ?? [],
        spaceIds: r.space_ids ?? [],
        adjust: r.adjust,
        sort: r.sort ?? 0,
      })),
    rules: rowsOf('rules').sort(bySort).map(ruleFromRow),
    locationOverrides: rowsOf('location_overrides').map(overrideFromRow),
    fees: rowsOf('fees').sort(bySort).map(feeFromRow),
    blackouts: rowsOf('blackouts').map((r): Blackout => ({ id: r.id, tenantId: r.tenant_id, from: r.date_from, to: r.date_to, spaceIds: r.space_ids ?? [], reason: u(r.reason) })),
    spaces: spaces.sort((a, b) => a.sort - b.sort),
    setupStyles: rows.setup_styles.map((r): SetupStyle => ({ id: r.id, key: r.key, name: r.name, description: r.description && Object.values(r.description).some(Boolean) ? r.description : undefined })),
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
        categoryId: u(r.category_id),
        name: r.name,
        description: u(r.description),
        imageUrl: u(r.image_url),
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
      depositDueDays: r.deposit_due_days == null ? undefined : Number(r.deposit_due_days),
      balanceDaysBefore: r.balance_days_before == null ? undefined : Number(r.balance_days_before),
      source: r.source ?? undefined,
    })),
  }
}

// ─────────────── domain → rows (for writes) ───────────────

export function spaceToRows(s: Space): { space: Row; setups: Row[] } {
  return {
    space: {
      id: s.id,
      tenant_id: s.tenantId,
      location_id: s.locationId ?? null,
      area_sqm: s.areaSqm ?? null,
      features: s.features ?? [],
      floor_plan_url: s.floorPlanUrl ?? null,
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
      min_guests: x.minGuests && x.minGuests > 0 ? Math.round(x.minGuests) : null,
      note: x.note ?? {},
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
  category_id: x.categoryId ?? null,
  name: x.name,
  description: x.description ?? null,
  image_url: x.imageUrl ?? null,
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
  deposit_due_days: p.depositDueDays ?? null,
  balance_days_before: p.balanceDaysBefore ?? null,
  source: p.source ?? null,
})

export const setupStyleToRow = (s: SetupStyle, tenantId: string): Row => ({ id: s.id, tenant_id: tenantId, key: s.key, name: s.name, description: s.description ?? {} })

export const locationToRow = (l: Location): Row => ({
  id: l.id,
  tenant_id: l.tenantId,
  name: l.name,
  description: l.description,
  address: l.address ?? null,
  city: l.city ?? null,
  country: l.country ?? null,
  timezone: l.timezone ?? null,
  images: l.images,
  sort: l.sort,
  active: l.active,
})

export const serviceCategoryToRow = (c: ServiceCategory): Row => ({
  id: c.id,
  tenant_id: c.tenantId,
  name: c.name,
  description: c.description,
  icon: c.icon ?? null,
  sort: c.sort,
})

export const packageToRow = (p: Package): Row => ({
  id: p.id,
  tenant_id: p.tenantId,
  name: p.name,
  description: p.description,
  pricing: p.pricing,
  price: p.price,
  min_guests: p.minGuests ?? null,
  max_guests: p.maxGuests ?? null,
  space_ids: p.spaceIds,
  includes_space_rent: p.includesSpaceRent,
  waives_min_drink_spend: p.waivesMinDrinkSpend,
  menu_ids: p.menuIds,
  items: p.items,
  extra_ids: p.extraIds,
  image_url: p.imageUrl ?? null,
  sort: p.sort,
  active: p.active,
})

export const rateSeasonToRow = (r: RateSeason): Row => ({
  id: r.id,
  tenant_id: r.tenantId,
  name: r.name,
  date_from: r.from,
  date_to: r.to,
  weekdays: r.weekdays,
  space_ids: r.spaceIds,
  adjust: r.adjust,
  sort: r.sort,
})

export const blackoutToRow = (b: Blackout): Row => ({
  id: b.id,
  tenant_id: b.tenantId,
  date_from: b.from,
  date_to: b.to,
  space_ids: b.spaceIds,
  reason: b.reason ?? null,
})

export const ruleFromRow = (r: Row): Rule => ({
  id: r.id,
  tenantId: r.tenant_id,
  title: r.title ?? {},
  statement: r.statement ?? {},
  scope: { locationIds: [], spaceIds: [], eventTypeIds: [], weekdays: [], ...(r.scope ?? {}) },
  effect: r.effect,
  status: r.status ?? 'draft',
  source: u(r.source),
  sort: r.sort ?? 0,
})

export const ruleToRow = (r: Rule): Row => ({
  id: r.id,
  tenant_id: r.tenantId,
  title: r.title,
  statement: r.statement,
  scope: r.scope,
  effect: r.effect,
  status: r.status,
  source: r.source ?? null,
  sort: r.sort,
})

export const overrideFromRow = (r: Row): LocationOverride => ({
  id: r.id,
  tenantId: r.tenant_id,
  locationId: r.location_id,
  kind: r.kind,
  itemId: r.item_id,
  price: u(r.price),
  priceDouble: u(r.price_double),
  hidden: !!r.hidden,
})

export const overrideToRow = (o: LocationOverride): Row => ({
  id: o.id,
  tenant_id: o.tenantId,
  location_id: o.locationId,
  kind: o.kind,
  item_id: o.itemId,
  price: o.price ?? null,
  price_double: o.priceDouble ?? null,
  hidden: o.hidden,
})

export const feeFromRow = (r: Row): Fee => ({
  id: r.id,
  tenantId: r.tenant_id,
  name: r.name ?? {},
  description: u(r.description),
  charge: r.charge,
  auto: !!r.auto,
  when: { locationIds: [], spaceIds: [], eventTypeIds: [], weekdays: [], ...(r.conditions ?? {}) },
  active: r.active !== false,
  sort: r.sort ?? 0,
})

export const feeToRow = (f: Fee): Row => ({
  id: f.id,
  tenant_id: f.tenantId,
  name: f.name,
  description: f.description ?? null,
  charge: f.charge,
  auto: f.auto,
  conditions: f.when,
  active: f.active,
  sort: f.sort,
})
