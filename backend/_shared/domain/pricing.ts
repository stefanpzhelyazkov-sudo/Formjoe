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
import type { Catalog, Cents, Id, Localized, Price, Space, Weekday } from './types.ts'

// ─────────────────────────────── Input ───────────────────────────────

export interface Selection {
  date: string // YYYY-MM-DD, in the tenant timezone
  startTime: string // HH:MM
  endTime: string // HH:MM; "00:00" or earlier than start = next day
  guests: number
  spaceId?: Id
  setupStyleId?: Id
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
  rooms?: { roomTypeId: Id; occupancy: 'single' | 'double'; rooms: number; nights: number; breakfast?: boolean }[]
}

// ─────────────────────────────── Output ───────────────────────────────

export type Section = 'space' | 'fnb' | 'extras' | 'rooms' | 'fees'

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
  meta: { hours: number; weekday: Weekday; minDrinkSpend?: Cents; drinksNet: Cents }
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

const label = (l: Localized, suffix: string): Localized =>
  Object.fromEntries(Object.entries(l).map(([k, v]) => [k, `${v}${suffix}`]))

// ─────────────────────────────── Engine ───────────────────────────────

export function priceSelection(catalog: Catalog, sel: Selection): PricedOffer {
  const lines: OfferLine[] = []
  const issues: Issue[] = []
  const hours = durationHours(sel.startTime, sel.endTime)
  const weekday = weekdayOf(sel.date)
  const space = sel.spaceId ? catalog.spaces.find((s) => s.id === sel.spaceId) : undefined
  const L = catalog.tenant.defaultLocale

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

    const rule = space.weekdayRules?.[weekday]
    if (rule?.rent) {
      lines.push(line('space', space.id, space.name, 1, rule.rent))
    } else if (space.pricing.mode === 'flat') {
      lines.push(line('space', space.id, space.name, 1, space.pricing.rent))
    } else {
      const p = space.pricing
      const billed = Math.ceil(hours - 1e-9)
      const tier = [...p.discountTiers].reverse().find((t) => billed >= t.minHours)
      const byHours = p.hourly.amount * billed * (1 - (tier?.percentOff ?? 0) / 100)
      const floor = p.minimumCharge?.amount ?? 0
      const exact = Math.max(byHours, floor)
      const sfx = floor > byHours ? ` (${billed}h, minimum charge)` : tier ? ` (${billed}h, −${tier.percentOff}%)` : ` (${billed}h)`
      lines.push(exactLine('space', space.id, label(space.name, sfx), exact, p.hourly))
    }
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
    const l = line('fnb', itemId, item.name, qty, item.price, { detail: cat?.name, group: cat?.id })
    if (cat?.countsTowardMinDrinkSpend) drinksNet += l.net
    lines.push(l)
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
    const l = line('fnb', menu.id, menu.name, qty, unit, { detail: detail ?? cat?.name, group: cat?.id })
    if (cat?.countsTowardMinDrinkSpend) drinksNet += l.net
    lines.push(l)
  }

  // Minimum beverage spend: charge only the shortfall.
  if (space && minDrinkSpend) {
    const minNet = minDrinkSpend.includesVat ? Math.round(minDrinkSpend.amount / (1 + minDrinkSpend.vatRate / 100)) : minDrinkSpend.amount
    const shortfall = minNet - drinksNet
    if (shortfall > 0)
      lines.push(netLine('space', `${space.id}:min_drinks`, { en: 'Minimum beverage spend top-up', bg: 'Доплащане до минимална консумация на напитки' }, shortfall, minDrinkSpend.vatRate))
  }

  // ── Extras ──
  for (const x of sel.extras ?? []) {
    if (x.qty <= 0) continue
    const extra = catalog.extras.find((e) => e.id === x.extraId)
    if (!extra) {
      issues.push({ code: 'unknown_ref', ref: x.extraId, message: 'Unknown extra.' })
      continue
    }
    if (space && extra.spaceIds.length && !extra.spaceIds.includes(space.id))
      issues.push({ code: 'extra_not_in_space', ref: extra.id, message: `${extra.name[L]} is not available in ${space.name[L]}.` })
    if (x.qty > extra.maxQty) issues.push({ code: 'over_max_qty', ref: extra.id, message: `Maximum ${extra.maxQty} × ${extra.name[L]}.` })
    const option = x.optionId ? extra.options.find((o) => o.id === x.optionId) : undefined
    const free = !!space && extra.complimentaryInSpaceIds.includes(space.id)
    const price = free ? { ...extra.price, amount: 0 } : (option?.price ?? extra.price)
    const name = option ? label(extra.name, ` — ${option.name[L] ?? ''}`) : extra.name
    lines.push(line('extras', extra.id, name, x.qty, price, free ? { complimentary: true } : {}))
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

  // ── Service fee: % of F&B net turnover, plus standard VAT ──
  if (space?.serviceFeePercent) {
    const fnbNet = lines.filter((l) => l.section === 'fnb').reduce((s, l) => s + l.net, 0)
    const fee = (fnbNet * space.serviceFeePercent) / 100
    if (fee > 0)
      lines.push(netLine('fees', 'service_fee', { en: `Service fee (${space.serviceFeePercent}%)`, bg: `Такса обслужване (${space.serviceFeePercent}%)` }, fee, catalog.tenant.vat.standard))
  }

  return { lines, totals: totalsOf(lines), issues, meta: { hours, weekday, minDrinkSpend: minDrinkSpend?.amount, drinksNet } }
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
