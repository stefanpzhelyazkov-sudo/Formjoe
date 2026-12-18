/**
 * Converts a legacy FormJoe `cms_configs.config_data` blob into the v2 Catalog.
 *
 * The legacy app stored everything as one loosely-typed JSON document with
 * magic keys (`cat_xxx__min`, `cat_xxx__menus`, `cocktailBitesMinimum`...).
 * This is the only place that knows about those quirks. It is pure and
 * deterministic (same input → same ids), and returns warnings for anything it
 * had to guess or drop, so an admin can review before going live.
 *
 * Legacy semantics verified against the old HotelEventBuilder.jsx:
 *  - VAT strings "incl_20" / "excl_9"; missing → net 0% (items) / net 20% (drinks).
 *  - Hourly venues: `price` is a minimum charge floor, rent = max(rate×h×(1−tier), price).
 *  - weekdayPricing keys are 0=Monday … 6=Sunday (converted to JS 0=Sunday here).
 *  - Min drink spend is NET at 20% unless stated, charged only as a shortfall top-up.
 *  - `${cat}__min` / `cocktailBitesMinimum` = minimum quantity per selected item.
 *  - Extras: `complimentaryVenues` lists the venues where the extra is offered;
 *    `complimentary: true` makes it free there.
 *  - Room prices carry 9% VAT (accommodation rate).
 */
import { legacyPrice } from './money.ts'
import type {
  Catalog,
  EventType,
  Extra,
  FnbCategory,
  FnbItem,
  HourDiscountTier,
  Locale,
  Localized,
  Policy,
  PresetMenu,
  Price,
  RoomType,
  SetupStyle,
  Space,
  Tenant,
  Weekday,
  WeekdayRule,
} from './types.ts'

// deno-lint-ignore no-explicit-any
type Any = any

/** How the LEGACY app behaved per category. Used only to read old data; v2 has no category kinds. */
type LegacyKind = 'bites' | 'drinks' | 'menu' | 'package'

export interface ImportResult {
  catalog: Catalog
  warnings: string[]
}

const BUILTIN_SETUPS: Record<string, string> = {
  theater: 'Theatre',
  classroom: 'Classroom',
  boardroom: 'Boardroom',
  u_shape: 'U-shape',
  t_shape: 'T-shape',
  banquet: 'Banquet',
  cocktail: 'Cocktail',
  reception: 'Reception',
  conference: 'Conference',
  custom: 'Custom',
}

// The legacy app shipped these keys built in. They are imported as ordinary,
// fully editable tenant categories.
const BUILTIN_CATEGORIES: Record<string, { label: string; kind: LegacyKind; icon: string }> = {
  cocktailBites: { label: 'Cocktail Bites', kind: 'bites', icon: '🍢' },
  coffeeBreaks: { label: 'Coffee Breaks', kind: 'package', icon: '☕' },
  drinks: { label: 'Drinks', kind: 'drinks', icon: '🍷' },
  breakfast: { label: 'Breakfast', kind: 'package', icon: '🥐' },
  lunch: { label: 'Lunch', kind: 'menu', icon: '🍽️' },
  dinner: { label: 'Dinner', kind: 'menu', icon: '🍷' },
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const loc = (locale: Locale, v: unknown): Localized => (str(v) ? { [locale]: str(v) } : {})
const arr = <T = Any>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
const isPrice = (p?: Price) => !!p && p.amount > 0

/** Strip legacy rich-text noise (classes, inline styles, spans) but keep structure. */
export function cleanHtml(html: string): string {
  return html
    .replace(/\s(class|style)="[^"]*"/g, '')
    .replace(/<\/?span>/g, '')
    .replace(/<p><br><\/p>/g, '')
    .trim()
}

function mapCategoryKind(legacyKind: string): LegacyKind {
  switch (legacyKind) {
    case 'bites':
      return 'bites'
    case 'drinks':
      return 'drinks'
    case 'menu':
      return 'menu'
    default:
      return 'package'
  }
}

/** Walk any value and set vatRate on every Price object found. */
function forceVat<T>(value: T, rate: number): T {
  if (Array.isArray(value)) value.forEach((v) => forceVat(v, rate))
  else if (value && typeof value === 'object') {
    const o = value as Any
    if (typeof o.amount === 'number' && typeof o.includesVat === 'boolean' && 'vatRate' in o) o.vatRate = rate
    else for (const k of Object.keys(o)) forceVat(o[k], rate)
  }
  return value
}

export function importLegacyConfig(
  config: Any,
  tenant: Tenant,
): ImportResult {
  // The legacy app let every line carry its own (often wrong) VAT rate; v2 enforces
  // the tenant's policy: standard rate everywhere, accommodation rate on rooms only.
  const vatPolicy = tenant.vat
  const warnings: string[] = []
  const L = tenant.defaultLocale
  const tid = tenant.id
  const cat = config.catering ?? {}

  // ── Setup styles ──
  const setupNames: Record<string, string> = config.setupNames ?? {}
  const usedSetupKeys = new Set<string>()
  for (const v of arr(config.venues)) for (const k of arr<string>(v.setups)) usedSetupKeys.add(k)
  for (const v of arr(config.venues)) for (const k of Object.keys(v.setupCapacities ?? {})) usedSetupKeys.add(k)
  const setupStyles: SetupStyle[] = [...usedSetupKeys].sort().map((key) => {
    const name = setupNames[key] || BUILTIN_SETUPS[key]
    if (!name) warnings.push(`Setup "${key}" has no name; using the key.`)
    return { id: `setup_${key}`, key, name: { [L]: name || key } }
  })

  // ── Event types ──
  const eventTypes: EventType[] = arr(config.eventTypes).map((e) => ({
    id: str(e.id),
    tenantId: tid,
    name: loc(L, e.label),
    icon: str(e.icon) || undefined,
    fnbCategoryIds: arr<string>(e.cateringCategories),
  }))
  const eventTypeIds = new Set(eventTypes.map((e) => e.id))

  // ── Policies ──
  const policies: Policy[] = arr(config.policies).map((p) => {
    const ets = arr<string>(p.eventTypes).filter((id) => eventTypeIds.has(id))
    const deposit = /(\d{1,3})%\s*deposit/i.exec(str(p.policyText))
    return {
      id: str(p.id),
      tenantId: tid,
      name: str(p.name),
      body: { [L]: cleanHtml(str(p.policyText)) },
      eventTypeIds: ets,
      depositPercent: deposit ? Number(deposit[1]) : undefined,
    }
  })
  for (const et of eventTypes) et.policyId = policies.find((p) => p.eventTypeIds.includes(et.id))?.id

  // ── F&B categories ──
  const hidden = new Set(arr<string>(cat.hiddenCategories))
  const custom = arr(cat.customCategories)
  const order: string[] = arr<string>(cat.categoryOrder)
  const catKeys = [...new Set([...order, ...Object.keys(BUILTIN_CATEGORIES), ...custom.map((c) => c.key)])]
  const fnbCategories: FnbCategory[] = []
  const fnbItems: FnbItem[] = []
  const presetMenus: PresetMenu[] = []

  catKeys.forEach((key, sortIdx) => {
    const builtin = BUILTIN_CATEGORIES[key]
    const cust = custom.find((c) => c.key === key)
    if (!builtin && !cust) return
    if (hidden.has(key)) {
      warnings.push(`Category "${key}" was hidden in the old app; skipped.`)
      return
    }
    const kind = builtin ? builtin.kind : mapCategoryKind(str(cust.kind))
    const rawItems = arr(cat[key])
    const minKey = key === 'cocktailBites' ? 'cocktailBitesMinimum' : `${key}__min`
    const menusKey = key === 'cocktailBites' ? 'cocktailMenus' : `${key}__menus`
    const minQty = Number(cat[minKey]) || 0
    const note = str(cat[`${key}__alaCarteText`])
    const id = key

    const anyDishPriced = rawItems.some((m) =>
      arr(m.courses).some((c: Any) => arr(c.dishes).some((d: Any) => Number(d.price) > 0)),
    )
    const presentation: FnbCategory['presentation'] =
      kind === 'bites' || kind === 'drinks'
        ? 'per_item'
        : kind === 'menu' && anyDishPriced
          ? 'build_your_own'
          : 'preset_menu'

    fnbCategories.push({
      id,
      tenantId: tid,
      name: { [L]: cust ? str(cust.label) : builtin.label },
      description: loc(L, cust?.desc),
      icon: str(cust?.icon) || builtin?.icon,
      countsTowardMinDrinkSpend: kind === 'drinks',
      presentation,
      minQtyPerItem: minQty > 0 ? minQty : undefined,
      note: note ? { [L]: note } : undefined,
      sort: sortIdx,
    })

    if (kind === 'bites' || kind === 'drinks') {
      rawItems.forEach((it, i) => {
        if (!str(it.name)) return
        const unit = str(it.priceUnit) === 'portion' ? 'portion' : 'piece'
        fnbItems.push({
          id: str(it.id),
          categoryId: id,
          name: loc(L, it.name),
          description: loc(L, it.description),
          price: legacyPrice(it.price, it.vatSetting, kind === 'drinks' ? 'excl_20' : 'excl_0'),
          unit,
          serving: kind === 'drinks' && str(it.unit) && str(it.unit) !== 'pc' ? str(it.unit) : undefined,
          portionQty: Number(it.portionQty) > 1 ? Number(it.portionQty) : undefined,
          imageUrl: str(it.image) || undefined,
          dietary: arr<string>(it.tags),
          sort: i,
        })
      })
      arr(cat[menusKey]).forEach((m, i) => {
        const includes = arr(m.items).map((x: Any) => ({ itemId: str(x.biteId), qty: Number(x.qty) || 1 }))
        let price: Price
        // Legacy custom pack prices were NET (verified against sent offers).
        if (m.useCustomPrice) price = legacyPrice(m.customPrice, 'excl_20')
        else {
          // Sum of included items (gross). All bites share one VAT setting in practice.
          const items = includes.map((x) => ({ x, it: fnbItems.find((f) => f.id === x.itemId) }))
          const missing = items.filter((p) => !p.it)
          if (missing.length) warnings.push(`Pack "${str(m.name)}" references ${missing.length} unknown item(s).`)
          const first = items.find((p) => p.it)?.it?.price
          price = {
            amount: items.reduce((s, p) => s + (p.it?.price.amount ?? 0) * p.x.qty, 0),
            vatRate: first?.vatRate ?? 20,
            includesVat: first?.includesVat ?? true,
          }
        }
        presetMenus.push({
          id: str(m.id),
          categoryId: id,
          name: loc(L, m.name),
          description: {},
          pricing: 'per_pack',
          price,
          courses: [],
          includes,
          promoLabel: m.showPromoLabel && str(m.promoLabel) ? { [L]: str(m.promoLabel) } : undefined,
          sort: i,
        })
      })
      return
    }

    // Packages (coffee breaks, breakfast) and course menus (lunch, dinner)
    rawItems.forEach((m, i) => {
      if (!str(m.name)) return
      const specs = str(m.menuSpecs)
      const desc = [str(m.description), specs].filter(Boolean).join('\n\n')
      const courses = arr(m.courses)
        .map((c: Any, ci: number) => ({
          id: str(c.id) || `${str(m.id)}_c${ci}`,
          name: loc(L, c.name),
          dishes: arr(c.dishes)
            .filter((d: Any) => str(d.name))
            .map((d: Any) => ({
              id: str(d.id),
              name: loc(L, d.name),
              dietary: arr<string>(d.tags),
              price: Number(d.price) > 0 ? legacyPrice(d.price, m.vatSetting, 'excl_9') : undefined,
            })),
        }))
        .filter((c) => c.dishes.length > 0)
      if (kind === 'menu' && courses.length === 0) {
        warnings.push(`Menu "${str(m.name)}" has no dishes; skipped.`)
        return
      }
      presetMenus.push({
        id: str(m.id),
        categoryId: id,
        name: loc(L, m.name),
        description: desc ? { [L]: desc } : {},
        pricing: m.perPerson === false ? 'per_pack' : 'per_person',
        price: legacyPrice(m.price, m.vatSetting, 'excl_9'),
        minPeople: Number(m.minPeople) > 0 ? Number(m.minPeople) : undefined,
        courses,
        includes: [],
        imageUrl: str(m.image) || undefined,
        sort: i,
      })
    })
  })
  const categoryIds = new Set(fnbCategories.map((c) => c.id))
  for (const et of eventTypes) et.fnbCategoryIds = et.fnbCategoryIds.filter((id) => categoryIds.has(id))

  // ── Spaces ──
  const venueIds = new Set(arr(config.venues).map((v) => str(v.id)))
  const spaces: Space[] = arr(config.venues).map((v, i) => {
    const vat = v.vatSetting ?? 'excl_20'
    const name = str(v.name)
    const pricing: Space['pricing'] =
      v.pricingMode === 'hourly'
        ? {
            mode: 'hourly',
            hourly: legacyPrice(v.hourlyPrice, vat),
            minimumCharge: Number(v.price) > 0 ? legacyPrice(v.price, vat) : undefined,
            discountTiers: arr(v.hourDiscounts)
              .map((d: Any): HourDiscountTier => ({ minHours: Number(d.minHours), percentOff: Number(d.discountPercent) }))
              .sort((a, b) => a.minHours - b.minHours),
          }
        : { mode: 'flat', rent: legacyPrice(v.price, vat) }

    let weekdayRules: Space['weekdayRules']
    if (v.weekdayPricingEnabled && v.weekdayPricing) {
      weekdayRules = {}
      for (const [k, wp] of Object.entries<Any>(v.weekdayPricing)) {
        const jsDay = ((Number(k) + 1) % 7) as Weekday // legacy 0=Mon → JS 0=Sun
        const rule: WeekdayRule = {}
        if (wp.rent !== '' && wp.rent != null) rule.rent = legacyPrice(wp.rent, vat)
        if (Number(wp.minDrinkSpend) > 0) rule.minDrinkSpend = legacyPrice(wp.minDrinkSpend, 'excl_20')
        weekdayRules[jsDay] = rule
      }
    }

    const ot = arr(v.availability).find((a: Any) => a.overtimeEnabled)
    const unknownEt = arr<string>(v.eventTypes).filter((id) => !eventTypeIds.has(id))
    if (unknownEt.length) warnings.push(`Space "${name}": dropped ${unknownEt.length} reference(s) to deleted event types.`)
    const caps = Object.entries<number>(v.setupCapacities ?? {})
    const setupKeys = [...new Set([...arr<string>(v.setups), ...caps.map(([k]) => k)])]
    const tags = arr<string>(v.tags)
    const tagText = tags.join(' ').toLowerCase()

    return {
      id: str(v.id),
      tenantId: tid,
      features: [],
      name: loc(L, name),
      description: loc(L, v.description),
      capacity: Number(v.capacity) || Math.max(0, ...caps.map(([, c]) => Number(c))),
      images: arr<string>(v.images),
      setups: setupKeys.map((key) => ({
        setupStyleId: `setup_${key}`,
        capacity: Number(v.setupCapacities?.[key]) || Number(v.capacity) || 0,
        imageUrl: str(v.setupImages?.[key]) || undefined,
      })),
      eventTypeIds: arr<string>(v.eventTypes).filter((id) => eventTypeIds.has(id)),
      fnbCategoryIds: arr<string>(v.cateringCategories).filter((id) => categoryIds.has(id)),
      availability: arr(v.availability).map((a: Any) => ({ from: str(a.from), to: str(a.to) })),
      overtime: ot ? { feePerHour: legacyPrice(ot.overtimeFee, ot.overtimeVatSetting ?? vat), maxHours: Number(ot.overtimeMaxHours) || 1 } : undefined,
      pricing,
      weekdayRules,
      addOnSpaces: arr<string>(v.linkedVenues)
        .filter((id) => venueIds.has(id))
        .map((spaceId) => ({ spaceId, price: Number(v.linkedVenuePrice) > 0 ? legacyPrice(v.linkedVenuePrice, vat) : undefined })),
      exclusivity: tagText.includes('exclusive') && !tagText.includes('non-exclusive') ? 'exclusive' : tagText.includes('shared') || tagText.includes('non-exclusive') ? 'shared' : 'unspecified',
      tags,
      sort: i,
      // A space with no setups was never configured: import it as an inactive draft.
      active: !v.addonOnly && setupKeys.length > 0,
    }
  })
  for (const s of spaces) {
    if (s.setups.length === 0) warnings.push(`Space "${s.name[L]}" has no setups — imported as an inactive draft to configure.`)
    else if (s.pricing.mode === 'flat' && !isPrice(s.pricing.rent) && !s.weekdayRules)
      warnings.push(`Space "${s.name[L]}" has a rent of 0 — confirm it is really free.`)
  }

  // ── Extras ──
  const rawExtras: Extra[] = arr(config.extraServices).map((x, i) => {
    const offered = arr<string>(x.complimentaryVenues).filter((id) => venueIds.has(id))
    return {
      id: str(x.id),
      tenantId: tid,
      name: loc(L, x.name),
      price: legacyPrice(x.price, x.vatSetting),
      unit: (['unit', 'event', 'hour', 'person'].includes(x.unit) ? x.unit : 'event') as Extra['unit'],
      maxQty: Number(x.maxQty) || 1,
      options: arr(x.options).map((o: Any) => ({
        id: str(o.id),
        name: loc(L, o.label),
        description: loc(L, o.description),
        price: legacyPrice(o.price, o.vatSetting ?? x.vatSetting),
      })),
      spaceIds: offered,
      complimentaryInSpaceIds: x.complimentary ? offered : [],
      addedBy: 'client',
      sort: i,
    }
  })
  // The legacy app could not express "included in space A, paid add-on elsewhere",
  // so admins duplicated the extra (one free, one paid). Merge those back into one.
  const extras: Extra[] = []
  for (const x of rawExtras) {
    const twin = extras.find((e) => e.name[L]?.toLowerCase() === x.name[L]?.toLowerCase())
    if (!twin) {
      extras.push(x)
      continue
    }
    const paid = x.price.amount >= twin.price.amount ? x : twin
    const freeSpaces = [twin, x].flatMap((v) => [...v.complimentaryInSpaceIds, ...(v.price.amount === 0 ? v.spaceIds : [])])
    twin.price = paid.price
    twin.options = paid.options.length ? paid.options : twin.options
    twin.maxQty = Math.max(twin.maxQty, x.maxQty)
    twin.spaceIds = [...new Set([...twin.spaceIds, ...x.spaceIds])]
    twin.complimentaryInSpaceIds = [...new Set(freeSpaces)]
    warnings.push(`Extra "${x.name[L]}" was duplicated (free + paid); merged into one add-on, included free where it was free.`)
  }

  // The legacy service fee was a per-hall setting. In v2 it is an ordinary add-on: one
  // always-added percentage extra per distinct rate, limited to the halls that charged it.
  const feeHalls = new Map<number, string[]>()
  for (const v of arr(config.venues)) {
    const pct = v.serviceFeeEnabled ? Number(v.serviceFeeAmount) : 0
    if (pct > 0 && venueIds.has(str(v.id))) feeHalls.set(pct, [...(feeHalls.get(pct) ?? []), str(v.id)])
  }
  for (const [pct, halls] of feeHalls) {
    extras.push({
      id: `ext_service_fee_${String(pct).replace(/\W/g, '_')}`,
      tenantId: tid,
      name: { en: 'Service fee', bg: 'Такса обслужване' },
      description: { en: 'Charged on food and drinks.', bg: 'Начислява се върху храната и напитките.' },
      price: { amount: 0, vatRate: vatPolicy.standard, includesVat: false },
      unit: 'event',
      maxQty: 1,
      options: [],
      spaceIds: halls,
      complimentaryInSpaceIds: [],
      percent: { value: pct, of: 'fnb' },
      addedBy: 'auto',
      sort: extras.length,
    })
  }

  // ── Rooms ──
  const roomTypes: RoomType[] = arr(config.accommodation).map((r, i) => ({
    id: str(r.id),
    tenantId: tid,
    name: loc(L, r.name),
    amenities: loc(L, r.amenities),
    images: arr<string>(r.images),
    // Legacy room and breakfast prices were NET (offers show €79 net + 9%).
    priceSingle: legacyPrice(r.priceSingle ?? r.price, 'excl_9'),
    priceDouble: legacyPrice(r.priceDouble ?? r.price, 'excl_9'),
    rackSingle: Number(r.originalPriceSingle) > 0 ? legacyPrice(r.originalPriceSingle, 'excl_9') : undefined,
    rackDouble: Number(r.originalPriceDouble) > 0 ? legacyPrice(r.originalPriceDouble, 'excl_9') : undefined,
    breakfastPerPerson: Number(r.breakfastPriceSingle) > 0 ? legacyPrice(r.breakfastPriceSingle, 'excl_20') : undefined,
    sort: i,
  }))

  // ── Enforce the tenant VAT policy ──
  const nonRoom = { spaces, fnbItems, presetMenus, extras }
  forceVat(nonRoom, vatPolicy.standard)
  for (const r of roomTypes) {
    forceVat([r.priceSingle, r.priceDouble, r.rackSingle, r.rackDouble], vatPolicy.accommodation)
    forceVat(r.breakfastPerPerson, vatPolicy.standard)
  }

  return {
    catalog: { tenant, locations: [], spaces, setupStyles, eventTypes, fnbCategories, fnbItems, presetMenus, serviceCategories: [], extras, packages: [], roomTypes, policies, rateSeasons: [], blackouts: [], rules: [], locationOverrides: [] },
    warnings,
  }
}
