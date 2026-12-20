/**
 * Catalog patches: the only way the setup assistant (AI) can change a venue's
 * catalog. The model proposes a CatalogPatch; staff see it as a review card;
 * nothing is written until they approve. `applyPatch` validates every op
 * (references, prices, required text) and fills defaults, so a hallucinated
 * id or a float price can never reach the database.
 */
import { packMenuToItem } from './packs.ts'
import { normalizeFee } from './fees.ts'
import { toCents } from './money.ts'
import type { Blackout, Catalog, EventType, Extra, FnbCategory, FnbItem, Id, Localized, Location, Package, PresetMenu, Price, RateSeason, RoomType, ServiceCategory, SetupStyle, Space, Weekday } from './types.ts'

// deno-lint-ignore no-explicit-any
type Any = any

export type PatchOp =
  | { op: 'upsert_category'; value: Partial<FnbCategory> }
  | { op: 'upsert_item'; value: Partial<FnbItem> }
  | { op: 'upsert_menu'; value: Partial<PresetMenu> }
  | { op: 'upsert_space'; value: Partial<Space> }
  | { op: 'upsert_extra'; value: Partial<Extra> }
  | { op: 'upsert_room'; value: Partial<RoomType> }
  | { op: 'upsert_event_type'; value: Partial<EventType> }
  | { op: 'upsert_setup_style'; value: Partial<SetupStyle> }
  | { op: 'upsert_location'; value: Partial<Location> }
  | { op: 'upsert_service_category'; value: Partial<ServiceCategory> }
  | { op: 'upsert_package'; value: Partial<Package> }
  | { op: 'upsert_rate_season'; value: Partial<RateSeason> }
  | { op: 'upsert_blackout'; value: Partial<Blackout> }
  | { op: 'upsert_fee'; value: Record<string, unknown> & { id?: Id } }
  | { op: 'delete'; entity: Entity; id: Id }

export type Entity =
  | 'category'
  | 'item'
  | 'menu'
  | 'space'
  | 'extra'
  | 'room'
  | 'event_type'
  | 'setup_style'
  | 'location'
  | 'service_category'
  | 'package'
  | 'rate_season'
  | 'blackout'
  | 'fee'

export interface CatalogPatch {
  summary?: Localized
  ops: PatchOp[]
  /** Set once new ids have been made unique (see scopePatch), so every later preview and apply agree on ids. */
  scoped?: boolean
  /** Filled when applied: what it takes to put things back (see undoFor). */
  undo?: UndoInfo
}

/** Per applied change: the entity as it was before (null when the import created it). */
export interface UndoInfo {
  items: { entity: Entity; id: Id; kind: AppliedOp['kind']; before: unknown | null }[]
  undone?: boolean
}

export interface AppliedOp {
  index: number
  entity: Entity
  id: Id
  kind: 'create' | 'update' | 'delete'
  label: string
}

export interface PatchResult {
  catalog: Catalog
  applied: AppliedOp[]
  errors: { index: number; message: string }[]
}

const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`

function localized(v: unknown): Localized {
  if (typeof v === 'string') return v.trim() ? { en: v.trim() } : {}
  if (v && typeof v === 'object') {
    const o: Localized = {}
    for (const k of ['en', 'bg'] as const) if (typeof (v as Any)[k] === 'string' && (v as Any)[k].trim()) o[k] = (v as Any)[k].trim()
    return o
  }
  return {}
}

/** Accepts a Price, or the friendlier shape {eur: 2.9, vatIncluded: true} the AI may emit. */
export function normalizePrice(v: unknown, defaultVat: number): Price | null {
  if (v == null) return null
  if (typeof v === 'number') return { amount: toCents(v), vatRate: defaultVat, includesVat: true }
  const o = v as Any
  if (typeof o.amount === 'number' && Number.isInteger(o.amount)) {
    return { amount: Math.max(0, o.amount), vatRate: typeof o.vatRate === 'number' ? o.vatRate : defaultVat, includesVat: o.includesVat !== false }
  }
  const major = o.eur ?? o.value ?? o.price ?? o.major
  if (typeof major === 'number' || typeof major === 'string') {
    return { amount: Math.max(0, toCents(major)), vatRate: typeof o.vatRate === 'number' ? o.vatRate : defaultVat, includesVat: o.vatIncluded ?? o.includesVat ?? true }
  }
  return null
}

const hasText = (l: Localized) => Object.values(l).some((x) => !!x)
const isDate = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
const label = (l: Localized | undefined) => l?.en ?? l?.bg ?? ''

/**
 * Ids are global across venues, so an id the assistant invents for a NEW entity (e.g. "cat_beer",
 * "setup_theater") is replaced by a unique one, everywhere it is referenced in the patch.
 * A new setup whose key the venue already has points to that existing setup instead.
 */
function scopeNewIds(c: Catalog, patch: CatalogPatch): CatalogPatch {
  const known = new Set<string>()
  for (const list of [c.fnbCategories, c.fnbItems, c.presetMenus, c.spaces, c.extras, c.roomTypes, c.eventTypes, c.setupStyles, c.locations, c.serviceCategories, c.packages, c.rateSeasons, c.blackouts, c.fees ?? []] as { id: Id }[][]) for (const x of list) known.add(x.id)
  const map = new Map<string, string>()
  for (const op of patch.ops) {
    if (!op.op.startsWith('upsert_')) continue
    const v = (op as { value?: Any }).value
    const id = v?.id
    if (typeof id !== 'string' || !id || known.has(id) || map.has(id)) continue
    const sameKey = op.op === 'upsert_setup_style' && v.key ? c.setupStyles.find((x) => x.key === v.key) : undefined
    map.set(id, sameKey ? sameKey.id : newId(id.replace(/[^\w-]+/g, '_').slice(0, 24) || 'id'))
  }
  if (!map.size) return patch
  const swap = (x: unknown): unknown => (typeof x === 'string' ? (map.get(x) ?? x) : Array.isArray(x) ? x.map(swap) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, val]) => [k, swap(val)])) : x)
  return { ...patch, ops: patch.ops.map((op) => swap(op) as PatchOp) }
}

export function applyPatch(input: Catalog, rawPatch: CatalogPatch): PatchResult {
  const c: Catalog = structuredClone(input)
  const patch = rawPatch.scoped ? rawPatch : scopeNewIds(c, rawPatch)
  const applied: AppliedOp[] = []
  const errors: PatchResult['errors'] = []
  const vat = c.tenant.vat.standard
  const tid = c.tenant.id

  patch.ops.forEach((op, index) => {
    const fail = (message: string) => errors.push({ index, message })
    try {
      switch (op.op) {
        case 'upsert_category': {
          const v = op.value
          const existing = v.id ? c.fnbCategories.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Category needs a name.')
          const presentation = v.presentation ?? existing?.presentation ?? 'per_item'
          if (!['per_item', 'preset_menu', 'build_your_own'].includes(presentation)) return fail('Unknown presentation mode.')
          const cat: FnbCategory = {
            id: existing?.id ?? v.id ?? newId('cat'),
            tenantId: tid,
            name,
            description: v.description ? localized(v.description) : existing?.description ?? {},
            icon: v.icon ?? existing?.icon,
            presentation,
            countsTowardMinDrinkSpend: v.countsTowardMinDrinkSpend ?? existing?.countsTowardMinDrinkSpend ?? false,
            minQtyPerItem: v.minQtyPerItem ?? existing?.minQtyPerItem,
            minSpend: v.minSpend ? normalizePrice(v.minSpend, vat) ?? undefined : existing?.minSpend,
            note: v.note ? localized(v.note) : existing?.note,
            sort: v.sort ?? existing?.sort ?? c.fnbCategories.length,
          }
          c.fnbCategories = existing ? c.fnbCategories.map((x) => (x.id === cat.id ? cat : x)) : [...c.fnbCategories, cat]
          applied.push({ index, entity: 'category', id: cat.id, kind: existing ? 'update' : 'create', label: label(cat.name) })
          return
        }
        case 'upsert_item': {
          const v = op.value
          const existing = v.id ? c.fnbItems.find((x) => x.id === v.id) : undefined
          const categoryId = v.categoryId ?? existing?.categoryId
          if (!categoryId || !c.fnbCategories.some((x) => x.id === categoryId)) return fail(`Item "${label(localized(v.name))}" points to an unknown category.`)
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Item needs a name.')
          const price = v.price !== undefined ? normalizePrice(v.price, vat) : existing?.price
          if (!price) return fail(`Item "${label(name)}" needs a price.`)
          const item: FnbItem = {
            id: existing?.id ?? v.id ?? newId('item'),
            categoryId,
            name,
            description: v.description ? localized(v.description) : existing?.description ?? {},
            price,
            unit: v.unit ?? existing?.unit ?? 'piece',
            serving: v.serving ?? existing?.serving,
            portionQty: v.portionQty ?? existing?.portionQty,
            imageUrl: v.imageUrl ?? existing?.imageUrl,
            dietary: v.dietary ?? existing?.dietary ?? [],
            course: v.course ?? existing?.course,
            sort: v.sort ?? existing?.sort ?? c.fnbItems.filter((x) => x.categoryId === categoryId).length,
          }
          c.fnbItems = existing ? c.fnbItems.map((x) => (x.id === item.id ? item : x)) : [...c.fnbItems, item]
          applied.push({ index, entity: 'item', id: item.id, kind: existing ? 'update' : 'create', label: label(item.name) })
          return
        }
        case 'upsert_menu': {
          const v = op.value
          const existing = v.id ? c.presetMenus.find((x) => x.id === v.id) : undefined
          const categoryId = v.categoryId ?? existing?.categoryId
          if (!categoryId || !c.fnbCategories.some((x) => x.id === categoryId)) return fail('Menu points to an unknown category.')
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Menu needs a name.')
          const price = v.price !== undefined ? normalizePrice(v.price, vat) : existing?.price ?? { amount: 0, vatRate: vat, includesVat: true }
          if (!price) return fail(`Menu "${label(name)}" has an invalid price.`)
          const courses = (v.courses ?? existing?.courses ?? []).map((co: Any, i: number) => ({
            id: co.id ?? newId('course'),
            name: localized(co.name) ?? { en: `Course ${i + 1}` },
            dishes: (co.dishes ?? []).map((d: Any) => ({
              id: d.id ?? newId('dish'),
              name: localized(d.name),
              dietary: d.dietary ?? [],
              price: d.price !== undefined && d.price !== null ? normalizePrice(d.price, vat) ?? undefined : undefined,
            })),
          }))
          const includes = (v.includes ?? existing?.includes ?? []).filter((x: Any) => c.fnbItems.some((i) => i.id === x.itemId))
          const menu: PresetMenu = {
            id: existing?.id ?? v.id ?? newId('menu'),
            categoryId,
            name,
            description: v.description ? localized(v.description) : existing?.description ?? {},
            pricing: v.pricing ?? existing?.pricing ?? 'per_person',
            price,
            minPeople: v.minPeople ?? existing?.minPeople,
            courses,
            includes,
            promoLabel: v.promoLabel ? localized(v.promoLabel) : existing?.promoLabel,
            imageUrl: v.imageUrl ?? existing?.imageUrl,
            sort: v.sort ?? existing?.sort ?? c.presetMenus.filter((x) => x.categoryId === categoryId).length,
          }
          if (menu.pricing === 'per_pack' && !existing) {
            // Packs are items now ("10 mini burgers", unit 'pack').
            const item = packMenuToItem(c, menu)
            c.fnbItems = [...c.fnbItems, item]
            applied.push({ index, entity: 'item', id: item.id, kind: 'create', label: label(item.name) })
            return
          }
          c.presetMenus = existing ? c.presetMenus.map((x) => (x.id === menu.id ? menu : x)) : [...c.presetMenus, menu]
          applied.push({ index, entity: 'menu', id: menu.id, kind: existing ? 'update' : 'create', label: label(menu.name) })
          return
        }
        case 'upsert_space': {
          const v = op.value
          const existing = v.id ? c.spaces.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Space needs a name.')
          const setups = (v.setups ?? existing?.setups ?? [])
            .filter((s) => c.setupStyles.some((x) => x.id === s.setupStyleId))
            .map((s) => ({ ...s, minGuests: s.minGuests && s.minGuests > 0 ? Math.round(s.minGuests) : undefined, note: s.note && hasText(localized(s.note)) ? localized(s.note) : undefined }))
          let pricing = v.pricing ?? existing?.pricing
          if (pricing?.mode === 'flat') {
            const rent = normalizePrice((pricing as Any).rent, vat)
            if (!rent) return fail('Space rent is invalid.')
            pricing = { mode: 'flat', rent }
          } else if (pricing?.mode === 'hourly') {
            const hourly = normalizePrice((pricing as Any).hourly, vat)
            if (!hourly) return fail('Hourly price is invalid.')
            pricing = { mode: 'hourly', hourly, minimumCharge: normalizePrice((pricing as Any).minimumCharge, vat) ?? undefined, discountTiers: (pricing as Any).discountTiers ?? [] }
          } else pricing = { mode: 'flat', rent: { amount: 0, vatRate: vat, includesVat: true } }
          const locationId = v.locationId !== undefined ? v.locationId : existing?.locationId
          if (locationId && !c.locations.some((l) => l.id === locationId)) return fail(`Space "${label(name)}" points to an unknown location.`)
          const space: Space = {
            id: existing?.id ?? v.id ?? newId('space'),
            tenantId: tid,
            locationId: locationId || undefined,
            areaSqm: v.areaSqm !== undefined ? (v.areaSqm && v.areaSqm > 0 ? v.areaSqm : undefined) : existing?.areaSqm,
            features: (v.features ?? existing?.features ?? []).map(localized).filter(hasText),
            floorPlanUrl: v.floorPlanUrl ?? existing?.floorPlanUrl,
            name,
            description: v.description ? localized(v.description) : existing?.description ?? {},
            capacity: v.capacity ?? existing?.capacity ?? Math.max(0, ...setups.map((s) => s.capacity)),
            images: v.images ?? existing?.images ?? [],
            setups,
            eventTypeIds: (v.eventTypeIds ?? existing?.eventTypeIds ?? []).filter((id) => c.eventTypes.some((e) => e.id === id)),
            fnbCategoryIds: (v.fnbCategoryIds ?? existing?.fnbCategoryIds ?? []).filter((id) => c.fnbCategories.some((e) => e.id === id)),
            availability: v.availability ?? existing?.availability ?? [],
            overtime: v.overtime ?? existing?.overtime,
            pricing,
            weekdayRules: v.weekdayRules ?? existing?.weekdayRules,
            minDrinkSpend: v.minDrinkSpend ? normalizePrice(v.minDrinkSpend, vat) ?? undefined : existing?.minDrinkSpend,
            addOnSpaces: v.addOnSpaces ?? existing?.addOnSpaces ?? [],
            exclusivity: v.exclusivity ?? existing?.exclusivity ?? 'unspecified',
            tags: v.tags ?? existing?.tags ?? [],
            sort: v.sort ?? existing?.sort ?? c.spaces.length,
            // A space without setups cannot be booked: keep it as a draft.
            active: setups.length > 0 && (v.active ?? existing?.active ?? true),
          }
          c.spaces = existing ? c.spaces.map((x) => (x.id === space.id ? space : x)) : [...c.spaces, space]
          applied.push({ index, entity: 'space', id: space.id, kind: existing ? 'update' : 'create', label: label(space.name) })
          return
        }
        case 'upsert_extra': {
          const v = op.value
          const existing = v.id ? c.extras.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Extra needs a name.')
          const price = v.price !== undefined ? normalizePrice(v.price, vat) : existing?.price
          if (!price) return fail(`Extra "${label(name)}" needs a price.`)
          const valid = (ids?: Id[]) => (ids ?? []).filter((id) => c.spaces.some((s) => s.id === id))
          const categoryId = v.categoryId !== undefined ? v.categoryId : existing?.categoryId
          if (categoryId && !c.serviceCategories.some((x) => x.id === categoryId)) return fail(`Service "${label(name)}" points to an unknown service category.`)
          const extra: Extra = {
            id: existing?.id ?? v.id ?? newId('extra'),
            tenantId: tid,
            categoryId: categoryId || undefined,
            description: v.description ? localized(v.description) : existing?.description,
            imageUrl: v.imageUrl ?? existing?.imageUrl,
            name,
            price,
            unit: v.unit ?? existing?.unit ?? 'event',
            maxQty: v.maxQty ?? existing?.maxQty ?? 1,
            options: (v.options ?? existing?.options ?? []).map((o: Any) => ({ id: o.id ?? newId('opt'), name: localized(o.name), description: localized(o.description), price: normalizePrice(o.price, vat) ?? price })),
            spaceIds: valid(v.spaceIds ?? existing?.spaceIds),
            complimentaryInSpaceIds: valid(v.complimentaryInSpaceIds ?? existing?.complimentaryInSpaceIds),
            sort: v.sort ?? existing?.sort ?? c.extras.length,
          }
          c.extras = existing ? c.extras.map((x) => (x.id === extra.id ? extra : x)) : [...c.extras, extra]
          applied.push({ index, entity: 'extra', id: extra.id, kind: existing ? 'update' : 'create', label: label(extra.name) })
          return
        }
        case 'upsert_room': {
          const v = op.value
          const existing = v.id ? c.roomTypes.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Room type needs a name.')
          const acc = c.tenant.vat.accommodation
          const single = v.priceSingle !== undefined ? normalizePrice(v.priceSingle, acc) : existing?.priceSingle
          const double = v.priceDouble !== undefined ? normalizePrice(v.priceDouble, acc) : existing?.priceDouble ?? single
          if (!single || !double) return fail(`Room "${label(name)}" needs a price.`)
          const room: RoomType = {
            id: existing?.id ?? v.id ?? newId('room'),
            tenantId: tid,
            name,
            amenities: v.amenities ? localized(v.amenities) : existing?.amenities ?? {},
            images: v.images ?? existing?.images ?? [],
            priceSingle: { ...single, vatRate: acc },
            priceDouble: { ...double, vatRate: acc },
            rackSingle: v.rackSingle ? normalizePrice(v.rackSingle, acc) ?? undefined : existing?.rackSingle,
            rackDouble: v.rackDouble ? normalizePrice(v.rackDouble, acc) ?? undefined : existing?.rackDouble,
            breakfastPerPerson: v.breakfastPerPerson ? normalizePrice(v.breakfastPerPerson, vat) ?? undefined : existing?.breakfastPerPerson,
            sort: v.sort ?? existing?.sort ?? c.roomTypes.length,
          }
          c.roomTypes = existing ? c.roomTypes.map((x) => (x.id === room.id ? room : x)) : [...c.roomTypes, room]
          applied.push({ index, entity: 'room', id: room.id, kind: existing ? 'update' : 'create', label: label(room.name) })
          return
        }
        case 'upsert_event_type': {
          const v = op.value
          const existing = v.id ? c.eventTypes.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Event type needs a name.')
          const et: EventType = {
            id: existing?.id ?? v.id ?? newId('et'),
            tenantId: tid,
            name,
            icon: v.icon ?? existing?.icon,
            fnbCategoryIds: (v.fnbCategoryIds ?? existing?.fnbCategoryIds ?? []).filter((id) => c.fnbCategories.some((x) => x.id === id)),
            policyId: v.policyId ?? existing?.policyId,
          }
          c.eventTypes = existing ? c.eventTypes.map((x) => (x.id === et.id ? et : x)) : [...c.eventTypes, et]
          applied.push({ index, entity: 'event_type', id: et.id, kind: existing ? 'update' : 'create', label: label(et.name) })
          return
        }
        case 'upsert_setup_style': {
          const v = op.value
          const existing = (v.id ? c.setupStyles.find((x) => x.id === v.id) : undefined) ?? (v.key ? c.setupStyles.find((x) => x.key === v.key) : undefined)
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Setup needs a name.')
          const key = existing?.key ?? (v.key || label(name).toLowerCase().replace(/[^a-z0-9]+/g, '_')).slice(0, 40)
          const description = v.description ? localized(v.description) : existing?.description
          const st: SetupStyle = { id: existing?.id ?? v.id ?? newId(`setup_${key}`.slice(0, 24)), key, name, ...(description && hasText(description) ? { description } : {}) }
          c.setupStyles = existing ? c.setupStyles.map((x) => (x.id === st.id ? st : x)) : [...c.setupStyles, st]
          applied.push({ index, entity: 'setup_style', id: st.id, kind: existing ? 'update' : 'create', label: label(st.name) })
          return
        }
        case 'upsert_location': {
          const v = op.value
          const existing = v.id ? c.locations.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Location needs a name.')
          const loc: Location = {
            id: existing?.id ?? v.id ?? newId('loc'),
            tenantId: tid,
            name,
            description: v.description ? localized(v.description) : existing?.description ?? {},
            address: v.address ?? existing?.address,
            city: v.city ?? existing?.city,
            country: v.country ?? existing?.country,
            timezone: v.timezone ?? existing?.timezone,
            images: v.images ?? existing?.images ?? [],
            sort: v.sort ?? existing?.sort ?? c.locations.length,
            active: v.active ?? existing?.active ?? true,
          }
          c.locations = existing ? c.locations.map((x) => (x.id === loc.id ? loc : x)) : [...c.locations, loc]
          applied.push({ index, entity: 'location', id: loc.id, kind: existing ? 'update' : 'create', label: label(loc.name) })
          return
        }
        case 'upsert_service_category': {
          const v = op.value
          const existing = v.id ? c.serviceCategories.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Service category needs a name.')
          const sc: ServiceCategory = {
            id: existing?.id ?? v.id ?? newId('svc'),
            tenantId: tid,
            name,
            description: v.description ? localized(v.description) : existing?.description ?? {},
            icon: v.icon ?? existing?.icon,
            sort: v.sort ?? existing?.sort ?? c.serviceCategories.length,
          }
          c.serviceCategories = existing ? c.serviceCategories.map((x) => (x.id === sc.id ? sc : x)) : [...c.serviceCategories, sc]
          applied.push({ index, entity: 'service_category', id: sc.id, kind: existing ? 'update' : 'create', label: label(sc.name) })
          return
        }
        case 'upsert_package': {
          const v = op.value
          const existing = v.id ? c.packages.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Package needs a name.')
          const price = v.price !== undefined ? normalizePrice(v.price, vat) : existing?.price
          if (!price) return fail(`Package "${label(name)}" needs a price.`)
          const pricing = v.pricing ?? existing?.pricing ?? 'per_person'
          if (!['per_person', 'flat'].includes(pricing)) return fail('Package pricing must be per person or flat.')
          const pkg: Package = {
            id: existing?.id ?? v.id ?? newId('pkg'),
            tenantId: tid,
            name,
            description: v.description ? localized(v.description) : existing?.description ?? {},
            pricing,
            price,
            minGuests: v.minGuests ?? existing?.minGuests,
            maxGuests: v.maxGuests ?? existing?.maxGuests,
            spaceIds: (v.spaceIds ?? existing?.spaceIds ?? []).filter((id) => c.spaces.some((s) => s.id === id)),
            includesSpaceRent: v.includesSpaceRent ?? existing?.includesSpaceRent ?? false,
            waivesMinDrinkSpend: v.waivesMinDrinkSpend ?? existing?.waivesMinDrinkSpend ?? false,
            menuIds: (v.menuIds ?? existing?.menuIds ?? []).filter((id) => c.presetMenus.some((m) => m.id === id)),
            items: (v.items ?? existing?.items ?? [])
              .filter((x: Any) => c.fnbItems.some((i) => i.id === x.itemId))
              .map((x: Any) => ({ itemId: x.itemId, qtyPerGuest: Math.max(0, Number(x.qtyPerGuest ?? x.qty ?? 1)) })),
            extraIds: (v.extraIds ?? existing?.extraIds ?? []).filter((id) => c.extras.some((x) => x.id === id)),
            imageUrl: v.imageUrl ?? existing?.imageUrl,
            sort: v.sort ?? existing?.sort ?? c.packages.length,
            active: v.active ?? existing?.active ?? true,
          }
          c.packages = existing ? c.packages.map((x) => (x.id === pkg.id ? pkg : x)) : [...c.packages, pkg]
          applied.push({ index, entity: 'package', id: pkg.id, kind: existing ? 'update' : 'create', label: label(pkg.name) })
          return
        }
        case 'upsert_rate_season': {
          const v = op.value
          const existing = v.id ? c.rateSeasons.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Price period needs a name.')
          const from = v.from ?? existing?.from
          const to = v.to ?? existing?.to
          if (!isDate(from) || !isDate(to) || from! > to!) return fail(`Price period "${label(name)}" needs valid from/to dates.`)
          const raw = (v.adjust ?? existing?.adjust) as Any
          let adjust: RateSeason['adjust']
          if (raw?.kind === 'percent' && Number.isFinite(Number(raw.value)) && Number(raw.value) > -100) adjust = { kind: 'percent', value: Number(raw.value) }
          else if (raw?.kind === 'fixed' && normalizePrice(raw.rent, vat)) adjust = { kind: 'fixed', rent: normalizePrice(raw.rent, vat)! }
          else return fail(`Price period "${label(name)}" needs a percentage or a fixed hall price.`)
          const rs: RateSeason = {
            id: existing?.id ?? v.id ?? newId('season'),
            tenantId: tid,
            name,
            from: from!,
            to: to!,
            weekdays: (v.weekdays ?? existing?.weekdays ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) as Weekday[],
            spaceIds: (v.spaceIds ?? existing?.spaceIds ?? []).filter((id) => c.spaces.some((s) => s.id === id)),
            adjust,
            sort: v.sort ?? existing?.sort ?? c.rateSeasons.length,
          }
          c.rateSeasons = existing ? c.rateSeasons.map((x) => (x.id === rs.id ? rs : x)) : [...c.rateSeasons, rs]
          applied.push({ index, entity: 'rate_season', id: rs.id, kind: existing ? 'update' : 'create', label: label(rs.name) })
          return
        }
        case 'upsert_blackout': {
          const v = op.value
          const existing = v.id ? c.blackouts.find((x) => x.id === v.id) : undefined
          const from = v.from ?? existing?.from
          const to = v.to ?? existing?.to
          if (!isDate(from) || !isDate(to) || from! > to!) return fail('Closed dates need valid from/to dates.')
          const reason = v.reason !== undefined ? localized(v.reason) : existing?.reason
          const b: Blackout = {
            id: existing?.id ?? v.id ?? newId('closed'),
            tenantId: tid,
            from: from!,
            to: to!,
            spaceIds: (v.spaceIds ?? existing?.spaceIds ?? []).filter((id) => c.spaces.some((s) => s.id === id)),
            reason: reason && hasText(reason) ? reason : undefined,
          }
          c.blackouts = existing ? c.blackouts.map((x) => (x.id === b.id ? b : x)) : [...c.blackouts, b]
          applied.push({ index, entity: 'blackout', id: b.id, kind: existing ? 'update' : 'create', label: `${b.from} – ${b.to}` })
          return
        }
        case 'upsert_fee': {
          const v = op.value
          const existing = v.id ? (c.fees ?? []).find((x) => x.id === v.id) : undefined
          const merged = existing ? { ...existing, ...v, charge: v.charge ?? existing.charge, when: v.when ?? existing.when } : v
          const out = normalizeFee(c, merged, { id: existing?.id ?? (v.id as Id | undefined) ?? newId('fee'), sort: (v.sort as number | undefined) ?? existing?.sort ?? (c.fees ?? []).length, active: (v.active as boolean | undefined) ?? existing?.active })
          if ('error' in out) return fail(out.error)
          c.fees = existing ? c.fees.map((x) => (x.id === out.fee.id ? out.fee : x)) : [...(c.fees ?? []), out.fee]
          applied.push({ index, entity: 'fee', id: out.fee.id, kind: existing ? 'update' : 'create', label: label(out.fee.name) })
          return
        }
        case 'delete': {
          const lists: Record<Entity, keyof Catalog> = {
            category: 'fnbCategories', item: 'fnbItems', menu: 'presetMenus', space: 'spaces', extra: 'extras', room: 'roomTypes', event_type: 'eventTypes', setup_style: 'setupStyles',
            location: 'locations', service_category: 'serviceCategories', package: 'packages', rate_season: 'rateSeasons', blackout: 'blackouts', fee: 'fees',
          }
          const key = lists[op.entity]
          const list = c[key] as unknown as { id: Id; name?: Localized }[]
          const found = list?.find((x) => x.id === op.id)
          if (!found) return fail(`Nothing to delete: ${op.entity} ${op.id}.`)
          ;(c as Any)[key] = list.filter((x) => x.id !== op.id)
          if (op.entity === 'category') {
            c.fnbItems = c.fnbItems.filter((i) => i.categoryId !== op.id)
            c.presetMenus = c.presetMenus.filter((m) => m.categoryId !== op.id)
          }
          // Children of a deleted location / service category stay, unassigned (never silently deleted).
          if (op.entity === 'location') c.spaces = c.spaces.map((x) => (x.locationId === op.id ? { ...x, locationId: undefined } : x))
          if (op.entity === 'service_category') c.extras = c.extras.map((x) => (x.categoryId === op.id ? { ...x, categoryId: undefined } : x))
          applied.push({ index, entity: op.entity, id: op.id, kind: 'delete', label: label(found.name) })
          return
        }
        default:
          return fail('Unknown operation.')
      }
    } catch (e) {
      fail(`Invalid operation: ${(e as Error).message}`)
    }
  })

  return { catalog: c, applied, errors }
}

/** Setup progress for the checklist. */
export function setupProgress(c: Catalog) {
  const checks = {
    spaces: c.spaces.some((s) => s.active),
    fnb: c.fnbItems.length + c.presetMenus.length > 0,
    extras: c.extras.length > 0,
    rooms: c.roomTypes.length > 0,
    eventTypes: c.eventTypes.length > 0,
    policies: c.policies.length > 0,
    rules: (c.rules ?? []).some((r) => r.status === 'active'),
  }
  const done = Object.values(checks).filter(Boolean).length
  return { checks, percent: Math.round((done / Object.keys(checks).length) * 100), canGoLive: checks.spaces && checks.fnb }
}

/** Make the ids a proposal invents unique once, and remember that, so previews, edits and apply agree. */
export function scopePatch(c: Catalog, patch: CatalogPatch): CatalogPatch {
  return patch.scoped ? patch : { ...scopeNewIds(c, patch), scoped: true }
}

/** Where each kind of entity lives in a Catalog. */
export const ENTITY_LIST: Record<Entity, keyof Catalog> = {
  category: 'fnbCategories', item: 'fnbItems', menu: 'presetMenus', space: 'spaces', extra: 'extras', room: 'roomTypes',
  event_type: 'eventTypes', setup_style: 'setupStyles', location: 'locations', service_category: 'serviceCategories',
  package: 'packages', rate_season: 'rateSeasons', blackout: 'blackouts', fee: 'fees',
}

const listOf = (c: Catalog, e: Entity) => ((c as unknown as Record<string, { id: Id }[] | undefined>)[ENTITY_LIST[e]] ??= [])

export function entityOf(c: Catalog, entity: Entity, id: Id): unknown | undefined {
  return listOf(c, entity).find((x) => x.id === id)
}

/**
 * Staff may correct a proposed item in the normal editor before it is saved. Those corrected entities
 * replace what the proposal produced (same id, same tenant); anything else stays as proposed.
 */
export function withEdits(result: PatchResult, edits: { index: number; value: unknown }[]): PatchResult {
  const c = structuredClone(result.catalog)
  for (const e of edits) {
    const a = result.applied.find((x) => x.index === e.index)
    if (!a || a.kind === 'delete' || !e.value || typeof e.value !== 'object') continue
    const list = listOf(c, a.entity)
    const v = { ...(e.value as Record<string, unknown>), id: a.id }
    if ('tenantId' in v) v.tenantId = c.tenant.id
    const i = list.findIndex((x) => x.id === a.id)
    if (i >= 0) list[i] = v as { id: Id }
    else list.push(v as { id: Id })
  }
  return { ...result, catalog: c }
}

/** Remember, before applying, how every touched entity looked. */
export function undoFor(before: Catalog, applied: AppliedOp[]): UndoInfo {
  return { items: applied.map((a) => ({ entity: a.entity, id: a.id, kind: a.kind, before: a.kind === 'create' ? null : structuredClone(entityOf(before, a.entity, a.id) ?? null) })) }
}

/** Put back what an import changed: remove what it created, restore what it updated or deleted. */
export function applyUndo(current: Catalog, undo: UndoInfo): { catalog: Catalog; applied: AppliedOp[] } {
  const c = structuredClone(current)
  const applied: AppliedOp[] = []
  undo.items.forEach((u, index) => {
    const list = listOf(c, u.entity)
    const i = list.findIndex((x) => x.id === u.id)
    if (u.kind === 'create') {
      if (i >= 0) {
        list.splice(i, 1)
        applied.push({ index, entity: u.entity, id: u.id, kind: 'delete', label: u.id })
      }
    } else if (u.before) {
      if (i >= 0) list[i] = u.before as { id: Id }
      else list.push(u.before as { id: Id })
      applied.push({ index, entity: u.entity, id: u.id, kind: i >= 0 ? 'update' : 'create', label: u.id })
    }
  })
  return { catalog: c, applied }
}
