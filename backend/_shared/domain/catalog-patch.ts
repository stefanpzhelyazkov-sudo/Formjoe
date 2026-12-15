/**
 * Catalog patches: the only way the setup assistant (AI) can change a venue's
 * catalog. The model proposes a CatalogPatch; staff see it as a review card;
 * nothing is written until they approve. `applyPatch` validates every op
 * (references, prices, required text) and fills defaults, so a hallucinated
 * id or a float price can never reach the database.
 */
import { toCents } from './money.ts'
import type { Catalog, EventType, Extra, FnbCategory, FnbItem, Id, Localized, PresetMenu, Price, RoomType, SetupStyle, Space } from './types.ts'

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
  | { op: 'delete'; entity: Entity; id: Id }

export type Entity = 'category' | 'item' | 'menu' | 'space' | 'extra' | 'room' | 'event_type' | 'setup_style'

export interface CatalogPatch {
  summary?: Localized
  ops: PatchOp[]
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
const label = (l: Localized | undefined) => l?.en ?? l?.bg ?? ''

export function applyPatch(input: Catalog, patch: CatalogPatch): PatchResult {
  const c: Catalog = structuredClone(input)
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
          c.presetMenus = existing ? c.presetMenus.map((x) => (x.id === menu.id ? menu : x)) : [...c.presetMenus, menu]
          applied.push({ index, entity: 'menu', id: menu.id, kind: existing ? 'update' : 'create', label: label(menu.name) })
          return
        }
        case 'upsert_space': {
          const v = op.value
          const existing = v.id ? c.spaces.find((x) => x.id === v.id) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Space needs a name.')
          const setups = (v.setups ?? existing?.setups ?? []).filter((s) => c.setupStyles.some((x) => x.id === s.setupStyleId))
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
          const space: Space = {
            id: existing?.id ?? v.id ?? newId('space'),
            tenantId: tid,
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
            serviceFeePercent: v.serviceFeePercent ?? existing?.serviceFeePercent,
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
          const extra: Extra = {
            id: existing?.id ?? v.id ?? newId('extra'),
            tenantId: tid,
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
          const existing = v.id ? c.setupStyles.find((x) => x.id === v.id) : v.key ? c.setupStyles.find((x) => x.key === v.key) : undefined
          const name = v.name ? localized(v.name) : existing?.name ?? {}
          if (!hasText(name)) return fail('Setup needs a name.')
          const key = existing?.key ?? (v.key || label(name).toLowerCase().replace(/[^a-z0-9]+/g, '_')).slice(0, 40)
          const st: SetupStyle = { id: existing?.id ?? v.id ?? `setup_${key}`, key, name }
          c.setupStyles = existing ? c.setupStyles.map((x) => (x.id === st.id ? st : x)) : [...c.setupStyles, st]
          applied.push({ index, entity: 'setup_style', id: st.id, kind: existing ? 'update' : 'create', label: label(st.name) })
          return
        }
        case 'delete': {
          const lists: Record<Entity, keyof Catalog> = {
            category: 'fnbCategories', item: 'fnbItems', menu: 'presetMenus', space: 'spaces', extra: 'extras', room: 'roomTypes', event_type: 'eventTypes', setup_style: 'setupStyles',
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
  }
  const done = Object.values(checks).filter(Boolean).length
  return { checks, percent: Math.round((done / Object.keys(checks).length) * 100), canGoLive: checks.spaces && checks.fnb }
}
