/**
 * Deterministic pricing engine. Given a Catalog and a Selection it returns
 * every offer line, the totals per VAT rate, and a list of issues (rule
 * violations the UI or the AI must resolve before the client can submit).
 *
 * Rounding policy (one rule, everywhere):
 *  - Each line is priced from its unit price in cents.
 *  - A gross-entered price: line gross = unit × qty, net = round(gross / (1 + r)).
 *  - A net-entered price:   line net   = unit × qty, gross = net + round(net × r).
 *  - Percent-derived amounts (hour tiers, service fee, min-spend top-up) are
 *    computed exactly and rounded to the cent once.
 *  - Totals are sums of line values, so the PDF always adds up.
 *
 * The AI never calls anything but this function to talk about money.
 */
import { availabilityIssues, hoursAfter, requiredExtras, rulesFor, type RuleContext } from './rules.ts'
import type { Blackout, Catalog, Cents, Extra, Id, Localized, Package, Price, RateSeason, Space, Weekday } from './types.ts'
import { catalogAt } from './sites.ts'

// ─────────────────────────────── Input ───────────────────────────────

export interface Selection {
  date: string // YYYY-MM-DD, in the tenant timezone
  startTime: string // HH:MM
  endTime: string // HH:MM; "00:00" or earlier than start = next day
  guests: number
  spaceId?: Id
  setupStyleId?: Id
  /** A package sold at one price; its components are listed at zero. */
  packageId?: Id
  /** The event type from the brief; venue rules can depend on it. */
  eventTypeId?: Id
  /** Today in the venue timezone (YYYY-MM-DD), for lead-time rules. */
  today?: string
  overtimeHours?: number
  addOnSpaceIds?: Id[]
  items?: { itemId: Id; qty: number }[]
  /**
   * per_person menus: qty = servings (defaults to guests).
   * per_pack: qty = packs.
   * Course menus priced per dish: dishIds = the chosen dish per course.
   */
  menus?: { menuId: Id; qty?: number; dishIds?: Id[] }[]
  extras?: { extraId: Id; optionId?: Id; qty: number }[]
  /** Always-added extras that staff waived for this event. */
  waivedExtras?: Id[]
  rooms?: { roomTypeId: Id; occupancy: 'single' | 'double'; rooms: number; nights: number; breakfast?: boolean }[]
}

// ─────────────────────────────── Output ───────────────────────────────

export type Section = 'package' | 'space' | 'fnb' | 'extras' | 'rooms' | 'fees'
/** Display order on offers, sheets and the client summary. */
export const SECTIONS: readonly Section[] = ['package', 'space', 'fnb', 'extras', 'rooms', 'fees']

export interface OfferLine {
  section: Section
  ref: string // catalog id the line came from (or a synthetic key)
  label: Localized
  detail?: Localized
  /** F&B category id, for kitchen grouping. */
  group?: Id
  qty: number
  unit: Cents // as entered (gross if includesVat)
  includesVat: boolean
  vatRate: number
  net: Cents
  vat: Cents
  gross: Cents
  complimentary?: boolean
}

export interface Issue {
  code:
    | 'space_not_found'
    | 'space_inactive'
    | 'over_capacity'
    | 'setup_not_offered'
    | 'outside_hours'
    | 'overtime_not_allowed'
    | 'below_min_qty'
    | 'below_min_people'
    | 'item_not_in_space'
    | 'extra_not_in_space'
    | 'over_max_qty'
    | 'unknown_ref'
    | 'dish_missing'
    | 'date_unavailable'
    | 'package_not_available'
    | 'package_guests'
    | 'rule_unavailable'
    | 'rule_required'
  ref?: string
  message: string
}

export interface Totals {
  net: Cents
  vat: Cents
  gross: Cents
  byVatRate: { rate: number; net: Cents; vat: Cents; gross: Cents }[]
}

export interface PricedOffer {
  lines: OfferLine[]
  totals: Totals
  issues: Issue[]
  meta: { hours: number; weekday: Weekday; minDrinkSpend?: Cents; drinksNet: Cents; seasonId?: Id; packageId?: Id }
}

// ─────────────────────────────── Helpers ───────────────────────────────

function line(
  section: Section,
  ref: string,
  label: Localized,
  qty: number,
  price: Price,
  extra: Partial<OfferLine> = {},
): OfferLine {
  const r = price.vatRate / 100
  let net: Cents, gross: Cents
  if (price.includesVat) {
    gross = price.amount * qty
    net = Math.round(gross / (1 + r))
  } else {
    net = price.amount * qty
    gross = net + Math.round(net * r)
  }
  return { section, ref, label, qty, unit: price.amount, includesVat: price.includesVat, vatRate: price.vatRate, net, vat: gross - net, gross, ...extra }
}

/** A line from an exact (unrounded) NET amount, e.g. a percentage. */
function netLine(section: Section, ref: string, label: Localized, exactNet: number, vatRate: number, extra: Partial<OfferLine> = {}): OfferLine {
  const net = Math.round(exactNet)
  const vat = Math.round(net * (vatRate / 100))
  return { section, ref, label, qty: 1, unit: net, includesVat: false, vatRate, net, vat, gross: net + vat, ...extra }
}

/** A line from an exact (unrounded) amount in the price's own basis (gross or net). */
function exactLine(section: Section, ref: string, label: Localized, exactAmount: number, basis: Price, extra: Partial<OfferLine> = {}): OfferLine {
  return line(section, ref, label, 1, { ...basis, amount: Math.round(exactAmount) }, extra)
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}

/** Duration in hours; an end at or before the start rolls over midnight. */
export function durationHours(start: string, end: string): number {
  let mins = toMin(end) - toMin(start)
  if (mins <= 0) mins += 24 * 60
  return mins / 60
}

/** Day of week of a calendar date (date-only strings carry no timezone). */
export function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as Weekday
}

function withinWindow(space: Space, start: string, end: string): boolean {
  if (!space.availability.length) return true
  const s = toMin(start)
  const e = s + durationHours(start, end) * 60
  return space.availability.some((w) => {
    const ws = toMin(w.from)
    let we = toMin(w.to)
    if (we <= ws) we += 24 * 60
    return s >= ws && e <= we
  })
}

const inRange = (date: string, from: string, to: string) => !!date && date >= from && date <= to
const appliesTo = (ids: Id[], spaceId: Id) => !ids.length || ids.includes(spaceId)

/** The closure covering this space on this date, if any. */
export function blackoutFor(catalog: Catalog, spaceId: Id, date: string): Blackout | undefined {
  return (catalog.blackouts ?? []).find((b) => inRange(date, b.from, b.to) && appliesTo(b.spaceIds, spaceId))
}

/** The price period for this space and date; the last one in the list wins. */
export function seasonFor(catalog: Catalog, spaceId: Id, date: string): RateSeason | undefined {
  const wd = date ? weekdayOf(date) : undefined
  const hits = (catalog.rateSeasons ?? []).filter(
    (r) => inRange(date, r.from, r.to) && appliesTo(r.spaceIds, spaceId) && (!r.weekdays.length || (wd !== undefined && r.weekdays.includes(wd))),
  )
  return hits.sort((a, b) => a.sort - b.sort).at(-1)
}

/** Packages that can be booked for this space and headcount. */
export function packagesFor(catalog: Catalog, spaceId: Id | undefined, guests?: number): Package[] {
  return (catalog.packages ?? []).filter(
    (p) =>
      p.active &&
      (!spaceId || appliesTo(p.spaceIds, spaceId)) &&
      (guests === undefined || ((!p.minGuests || guests >= p.minGuests) && (!p.maxGuests || guests <= p.maxGuests))),
  )
}

const INCLUDED: Localized = { en: 'Included in package', bg: 'Включено в пакета' }

const label = (l: Localized, suffix: string): Localized =>
  Object.fromEntries(Object.entries(l).map(([k, v]) => [k, `${v}${suffix}`]))

// ─────────────────────────────── Engine ───────────────────────────────

export function priceSelection(shared: Catalog, sel: Selection): PricedOffer {
  const lines: OfferLine[] = []
  const issues: Issue[] = []
  const hours = durationHours(sel.startTime, sel.endTime)
  const weekday = weekdayOf(sel.date)
  const space = sel.spaceId ? shared.spaces.find((s) => s.id === sel.spaceId) : undefined
  // Prices and items as sold at the hall's site.
  const catalog = catalogAt(shared, space?.locationId)
  const L = catalog.tenant.defaultLocale

  const ctx: RuleContext = { date: sel.date, startTime: sel.startTime, endTime: sel.endTime, guests: sel.guests, spaceId: sel.spaceId, eventTypeId: sel.eventTypeId, today: sel.today }
  for (const a of availabilityIssues(catalog, ctx)) issues.push({ code: 'rule_unavailable', ref: a.rule.id, message: a.message[L] ?? a.message.en ?? '' })

  // ── Package ──
  let season: RateSeason | undefined
  const pkg = sel.packageId ? catalog.packages?.find((p) => p.id === sel.packageId) : undefined
  if (sel.packageId && !pkg) issues.push({ code: 'unknown_ref', ref: sel.packageId, message: 'Unknown package.' })
  if (pkg) {
    if (!pkg.active || (space && !appliesTo(pkg.spaceIds, space.id)))
      issues.push({ code: 'package_not_available', ref: pkg.id, message: `${pkg.name[L]} is not offered${space ? ` in ${space.name[L]}` : ''}.` })
    if ((pkg.minGuests && sel.guests < pkg.minGuests) || (pkg.maxGuests && sel.guests > pkg.maxGuests))
      issues.push({ code: 'package_guests', ref: pkg.id, message: `${pkg.name[L]} is for ${pkg.minGuests ?? 1}–${pkg.maxGuests ?? '∞'} guests.` })
    lines.push(line('package', pkg.id, pkg.name, pkg.pricing === 'per_person' ? sel.guests : 1, pkg.price, { detail: pkg.description }))
  }
  const pkgMenus = new Set(pkg?.menuIds ?? [])
  const pkgItems = new Map((pkg?.items ?? []).map((x) => [x.itemId, Math.ceil(x.qtyPerGuest * sel.guests - 1e-9)]))
  const pkgExtras = new Set(pkg?.extraIds ?? [])

  // ── Space ──
  let minDrinkSpend: Price | undefined
  if (sel.spaceId && !space) issues.push({ code: 'space_not_found', ref: sel.spaceId, message: 'Unknown space.' })
  if (space) {
    if (!space.active) issues.push({ code: 'space_inactive', ref: space.id, message: `${space.name[L]} is not bookable.` })
    if (sel.setupStyleId) {
      const setup = space.setups.find((s) => s.setupStyleId === sel.setupStyleId)
      if (!setup) issues.push({ code: 'setup_not_offered', ref: sel.setupStyleId, message: `${space.name[L]} does not offer this setup.` })
      else if (sel.guests > setup.capacity)
        issues.push({ code: 'over_capacity', ref: space.id, message: `${sel.guests} guests exceed the ${setup.capacity} capacity of this setup.` })
    } else if (sel.guests > space.capacity) {
      issues.push({ code: 'over_capacity', ref: space.id, message: `${sel.guests} guests exceed the ${space.capacity} capacity.` })
    }
    if (!withinWindow(space, sel.startTime, sel.endTime))
      issues.push({ code: 'outside_hours', ref: space.id, message: `${space.name[L]} is not available for the whole requested time.` })

    const closed = blackoutFor(catalog, space.id, sel.date)
    if (closed)
      issues.push({ code: 'date_unavailable', ref: space.id, message: closed.reason?.[L] ? `${space.name[L]}: ${closed.reason[L]}` : `${space.name[L]} is not available on ${sel.date}.` })

    // Hall hire: weekday rule or base pricing, then the dated price period on top.
    const rule = space.weekdayRules?.[weekday]
    let basis: Price
    let exact: number
    let sfx = ''
    if (rule?.rent) {
      basis = rule.rent
      exact = rule.rent.amount
    } else if (space.pricing.mode === 'flat') {
      basis = space.pricing.rent
      exact = space.pricing.rent.amount
    } else {
      const p = space.pricing
      const billed = Math.ceil(hours - 1e-9)
      const tier = [...p.discountTiers].reverse().find((t) => billed >= t.minHours)
      const byHours = p.hourly.amount * billed * (1 - (tier?.percentOff ?? 0) / 100)
      const floor = p.minimumCharge?.amount ?? 0
      basis = p.hourly
      exact = Math.max(byHours, floor)
      sfx = floor > byHours ? ` (${billed}h, minimum charge)` : tier ? ` (${billed}h, −${tier.percentOff}%)` : ` (${billed}h)`
    }
    season = seasonFor(catalog, space.id, sel.date)
    if (season) {
      const sn = season.name[L] ?? season.name.en ?? ''
      if (season.adjust.kind === 'fixed') {
        basis = season.adjust.rent
        exact = season.adjust.rent.amount
        sfx = ` (${sn})`
      } else {
        exact = exact * (1 + season.adjust.value / 100)
        sfx += ` (${sn} ${season.adjust.value > 0 ? '+' : ''}${season.adjust.value}%)`
      }
    }
    if (pkg?.includesSpaceRent) lines.push(line('space', space.id, space.name, 1, { ...basis, amount: 0 }, { complimentary: true, detail: INCLUDED }))
    else lines.push(exactLine('space', space.id, sfx ? label(space.name, sfx) : space.name, exact, basis))
    minDrinkSpend = rule?.minDrinkSpend ?? space.minDrinkSpend

    if (sel.overtimeHours && sel.overtimeHours > 0) {
      if (!space.overtime) issues.push({ code: 'overtime_not_allowed', ref: space.id, message: 'Overtime is not offered for this space.' })
      else {
        if (sel.overtimeHours > space.overtime.maxHours)
          issues.push({ code: 'overtime_not_allowed', ref: space.id, message: `Maximum ${space.overtime.maxHours}h overtime.` })
        lines.push(line('space', `${space.id}:overtime`, { en: `Overtime ${sel.overtimeHours}h`, bg: `Удължаване ${sel.overtimeHours} ч.` }, sel.overtimeHours, space.overtime.feePerHour))
      }
    }

    for (const addId of sel.addOnSpaceIds ?? []) {
      const link = space.addOnSpaces.find((a) => a.spaceId === addId)
      const other = catalog.spaces.find((s) => s.id === addId)
      if (!link || !other) {
        issues.push({ code: 'unknown_ref', ref: addId, message: 'This space cannot be added on.' })
        continue
      }
      const price = link.price ?? (other.pricing.mode === 'flat' ? other.pricing.rent : undefined)
      if (price) lines.push(line('space', addId, label(other.name, ' (add-on)'), 1, price))
    }
  }

  // ── Food & beverage ──
  const catOf = new Map(catalog.fnbCategories.map((c) => [c.id, c]))
  let drinksNet = 0
  for (const { itemId, qty } of sel.items ?? []) {
    if (qty <= 0) continue
    const item = catalog.fnbItems.find((i) => i.id === itemId)
    if (!item) {
      issues.push({ code: 'unknown_ref', ref: itemId, message: 'Unknown item.' })
      continue
    }
    const cat = catOf.get(item.categoryId)
    if (cat?.minQtyPerItem && qty < cat.minQtyPerItem)
      issues.push({ code: 'below_min_qty', ref: itemId, message: `Minimum ${cat.minQtyPerItem} of ${item.name[L]}.` })
    if (space && cat && !space.fnbCategoryIds.includes(cat.id))
      issues.push({ code: 'item_not_in_space', ref: itemId, message: `${cat.name[L]} is not served in ${space.name[L]}.` })
    const free = Math.min(qty, pkgItems.get(itemId) ?? 0)
    if (free > 0) lines.push(line('fnb', itemId, item.name, free, { ...item.price, amount: 0 }, { detail: INCLUDED, group: cat?.id, complimentary: true }))
    if (qty - free > 0) {
      const l = line('fnb', itemId, item.name, qty - free, item.price, { detail: cat?.name, group: cat?.id })
      if (cat?.countsTowardMinDrinkSpend) drinksNet += l.net
      lines.push(l)
    }
  }

  for (const m of sel.menus ?? []) {
    const menu = catalog.presetMenus.find((x) => x.id === m.menuId)
    if (!menu) {
      issues.push({ code: 'unknown_ref', ref: m.menuId, message: 'Unknown menu.' })
      continue
    }
    const cat = catOf.get(menu.categoryId)
    const qty = m.qty ?? (menu.pricing === 'per_person' ? sel.guests : 1)
    if (menu.minPeople && menu.pricing === 'per_person' && qty < menu.minPeople)
      issues.push({ code: 'below_min_people', ref: menu.id, message: `${menu.name[L]} is for ${menu.minPeople}+ people.` })

    const dishes = menu.courses.flatMap((c) => c.dishes.map((d) => ({ ...d, course: c })))
    const pricedByDish = cat?.presentation === 'build_your_own' && dishes.some((d) => d.price)
    let unit: Price = menu.price
    let detail: Localized | undefined
    if (pricedByDish) {
      const chosen = (m.dishIds ?? []).map((id) => dishes.find((d) => d.id === id))
      if (chosen.some((d) => !d) || chosen.length === 0) {
        issues.push({ code: 'dish_missing', ref: menu.id, message: `Choose one dish per course for ${menu.name[L]}.` })
        continue
      }
      const basis = chosen[0]!.price ?? menu.price
      unit = { ...basis, amount: chosen.reduce((s, d) => s + (d!.price?.amount ?? 0), 0) }
      detail = { [L]: chosen.map((d) => `${d!.course.name[L]}: ${d!.name[L]}`).join(' · ') }
    }
    if (pkgMenus.has(menu.id)) {
      lines.push(line('fnb', menu.id, menu.name, qty, { ...unit, amount: 0 }, { detail: detail ?? INCLUDED, group: cat?.id, complimentary: true }))
      continue
    }
    const l = line('fnb', menu.id, menu.name, qty, unit, { detail: detail ?? cat?.name, group: cat?.id })
    if (cat?.countsTowardMinDrinkSpend) drinksNet += l.net
    lines.push(l)
  }

  // Minimum beverage spend: charge only the shortfall.
  if (space && minDrinkSpend && !pkg?.waivesMinDrinkSpend) {
    const minNet = minDrinkSpend.includesVat ? Math.round(minDrinkSpend.amount / (1 + minDrinkSpend.vatRate / 100)) : minDrinkSpend.amount
    const shortfall = minNet - drinksNet
    if (shortfall > 0)
      lines.push(netLine('space', `${space.id}:min_drinks`, { en: 'Minimum beverage spend top-up', bg: 'Доплащане до минимална консумация на напитки' }, shortfall, minDrinkSpend.vatRate))
  }

  // ── Extras (plus services a venue rule makes mandatory) ──
  const requiredBy = new Map<Id, Localized>()
  const chosenExtras = (sel.extras ?? []).map((x) => ({ ...x }))
  const waived = new Set(sel.waivedExtras ?? [])
  const fits = (e: Extra) => !space || !e.spaceIds.length || e.spaceIds.includes(space.id)
  for (const e of catalog.extras)
    if (e.addedBy === 'auto' && fits(e) && !waived.has(e.id) && !chosenExtras.some((x) => x.extraId === e.id)) chosenExtras.push({ extraId: e.id, qty: 1 })
  const percentExtras: { extra: Extra; name: Localized }[] = []
  for (const req of requiredExtras(catalog, ctx)) {
    const extra = catalog.extras.find((e) => e.id === req.extraId)!
    if (space && extra.spaceIds.length && !extra.spaceIds.includes(space.id)) continue
    const have = chosenExtras.find((x) => x.extraId === req.extraId)
    if (have) have.qty = Math.max(have.qty, req.qty)
    else chosenExtras.push({ extraId: req.extraId, qty: req.qty })
    requiredBy.set(req.extraId, req.rule.title)
  }
  for (const x of chosenExtras) {
    if (x.qty <= 0) continue
    const extra = catalog.extras.find((e) => e.id === x.extraId)
    if (!extra) {
      issues.push({ code: 'unknown_ref', ref: x.extraId, message: 'Unknown extra.' })
      continue
    }
    if (space && extra.spaceIds.length && !extra.spaceIds.includes(space.id))
      issues.push({ code: 'extra_not_in_space', ref: extra.id, message: `${extra.name[L]} is not available in ${space.name[L]}.` })
    if (extra.percent) {
      percentExtras.push({ extra, name: extra.name })
      continue
    }
    if (x.qty > extra.maxQty && !requiredBy.has(extra.id)) issues.push({ code: 'over_max_qty', ref: extra.id, message: `Maximum ${extra.maxQty} × ${extra.name[L]}.` })
    const option = x.optionId ? extra.options.find((o) => o.id === x.optionId) : undefined
    const free = !!space && extra.complimentaryInSpaceIds.includes(space.id)
    const unitPrice = option?.price ?? extra.price
    const name = option ? label(extra.name, ` — ${option.name[L] ?? ''}`) : extra.name
    const inPkg = !free && pkgExtras.has(extra.id) ? 1 : 0
    if (free) lines.push(line('extras', extra.id, name, x.qty, { ...unitPrice, amount: 0 }, { complimentary: true }))
    else {
      if (inPkg) lines.push(line('extras', extra.id, name, 1, { ...unitPrice, amount: 0 }, { complimentary: true, detail: INCLUDED }))
      if (x.qty - inPkg > 0) lines.push(line('extras', extra.id, name, x.qty - inPkg, unitPrice, requiredBy.has(extra.id) ? { detail: requiredBy.get(extra.id) } : {}))
    }
  }

  // ── Rooms ──
  for (const r of sel.rooms ?? []) {
    const room = catalog.roomTypes.find((t) => t.id === r.roomTypeId)
    if (!room) {
      issues.push({ code: 'unknown_ref', ref: r.roomTypeId, message: 'Unknown room type.' })
      continue
    }
    const roomNights = r.rooms * r.nights
    const occ = r.occupancy === 'single' ? { en: 'single use', bg: 'единично настаняване' } : { en: 'double use', bg: 'двойно настаняване' }
    lines.push(line('rooms', room.id, label(room.name, ` — ${occ[L as 'en'] ?? occ.en}`), roomNights, r.occupancy === 'single' ? room.priceSingle : room.priceDouble, {
      detail: { en: `${r.rooms} room(s) × ${r.nights} night(s)`, bg: `${r.rooms} стаи × ${r.nights} нощувки` },
    }))
    if (r.breakfast && room.breakfastPerPerson) {
      const people = r.occupancy === 'single' ? 1 : 2
      lines.push(line('rooms', `${room.id}:breakfast`, label(room.name, ' — breakfast'), roomNights * people, room.breakfastPerPerson))
    }
  }

  // ── Percentage add-ons (service fee, tips…): % of the net of what they are based on ──
  const beforePercent = [...lines]
  for (const { extra, name } of percentExtras) {
    const p = extra.percent!
    const inBase = (l: OfferLine) =>
      p.of === 'all' ? true : p.of === 'space' ? (l.section === 'space' || l.section === 'package') && !l.ref.endsWith(':min_drinks') : l.section === p.of
    const base = beforePercent.filter(inBase).reduce((sum, l) => sum + l.net, 0)
    const amount = (base * p.value) / 100
    if (Math.round(amount) !== 0) lines.push(netLine('fees', extra.id, label(name, ` (${p.value}%)`), amount, extra.price.vatRate))
  }

  // ── Venue rules: required F&B, then pricing (after everything else, so nothing compounds) ──
  for (const r of rulesFor(catalog, ctx, ['requirement'])) {
    if (r.effect.type !== 'require_fnb') continue
    const cat = r.effect.categoryId
    if (!lines.some((l) => l.section === 'fnb' && l.group === cat)) issues.push({ code: 'rule_required', ref: r.id, message: r.statement[L] ?? r.statement.en ?? '' })
  }
  const baseLines = [...lines]
  const netByRate = (pick: (l: OfferLine) => boolean) => {
    const m = new Map<number, number>()
    for (const l of baseLines) if (pick(l) && l.net) m.set(l.vatRate, (m.get(l.vatRate) ?? 0) + l.net)
    return m
  }
  const ruleHours = hours + (sel.overtimeHours ?? 0)
  for (const r of rulesFor(catalog, ctx, ['pricing'])) {
    const e = r.effect
    const ref = `rule:${r.id}`
    if (e.type === 'surcharge') {
      const qty = e.basis === 'person' ? sel.guests : e.basis === 'hour' ? Math.ceil(ruleHours - 1e-9) : e.basis === 'hour_after' ? hoursAfter(sel.startTime, sel.endTime, r.scope.endsAfter ?? '23:59') + (sel.overtimeHours ?? 0) : 1
      if (qty > 0) lines.push(line('fees', ref, r.title, qty, e.amount, { detail: r.statement }))
    } else if (e.type === 'percent') {
      const pick = e.target === 'space' ? (l: OfferLine) => l.section === 'space' && !l.ref.endsWith(':min_drinks') : e.target === 'fnb' ? (l: OfferLine) => l.section === 'fnb' : () => true
      for (const [rate, net] of netByRate(pick)) {
        const amount = (net * e.value) / 100
        if (Math.round(amount) !== 0) lines.push(netLine('fees', `${ref}:${rate}`, label(r.title, ` (${e.value > 0 ? '+' : ''}${e.value}%)`), amount, rate, { detail: r.statement }))
      }
    } else if (e.type === 'min_spend') {
      const minNet = e.amount.includesVat ? Math.round(e.amount.amount / (1 + e.amount.vatRate / 100)) : e.amount.amount
      const have = [...netByRate(e.target === 'fnb' ? (l) => l.section === 'fnb' : () => true).values()].reduce((a, b) => a + b, 0)
      if (minNet - have > 0) lines.push(netLine('fees', ref, r.title, minNet - have, e.amount.vatRate, { detail: r.statement }))
    }
  }

  return { lines, totals: totalsOf(lines), issues, meta: { hours, weekday, minDrinkSpend: pkg?.waivesMinDrinkSpend ? undefined : minDrinkSpend?.amount, drinksNet, seasonId: season?.id, packageId: pkg?.id } }
}

export function totalsOf(lines: OfferLine[]): Totals {
  const by = new Map<number, { rate: number; net: Cents; vat: Cents; gross: Cents }>()
  for (const l of lines) {
    if (l.gross === 0 && l.net === 0) continue
    const b = by.get(l.vatRate) ?? { rate: l.vatRate, net: 0, vat: 0, gross: 0 }
    b.net += l.net
    b.vat += l.vat
    b.gross += l.gross
    by.set(l.vatRate, b)
  }
  const byVatRate = [...by.values()].sort((a, b) => b.rate - a.rate)
  return {
    net: byVatRate.reduce((s, b) => s + b.net, 0),
    vat: byVatRate.reduce((s, b) => s + b.vat, 0),
    gross: byVatRate.reduce((s, b) => s + b.gross, 0),
    byVatRate,
  }
}
