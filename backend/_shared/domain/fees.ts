/**
 * Fees: charges the venue decides on (service fee, late-night fee, weekend surcharge…).
 *
 * Clients never choose a fee. A fee is on an event when
 *  - it is automatic and its conditions match the event (and the team has not waived it there), or
 *  - the team added it to that event by hand.
 * A venue with no fees charges none.
 *
 * Pricing (in priceSelection): fees come after rooms and before rules, and every fee is computed
 * from the lines before any fee, so fees never compound.
 */
import { emptyScope, hoursAfter, scopeMatches, type RuleContext } from './rules.ts'
import { tx } from './i18n.ts'
import type { Catalog, Fee, Id, Localized, PercentBase, Price, RuleScope } from './types.ts'

export const PERCENT_BASE: Record<PercentBase, string> = {
  fnb: 'food and drinks',
  space: 'hall hire and packages',
  extras: 'services',
  rooms: 'rooms',
  all: 'the whole offer',
}

export const PER_LABEL: Record<'event' | 'guest' | 'hour' | 'hour_after', string> = {
  event: 'per event',
  guest: 'per guest',
  hour: 'per hour',
  hour_after: 'per hour after',
}

export { emptyScope }

export interface FeeChoice {
  /** Fees the team added by hand to this event. */
  added?: Id[]
  /** Automatic fees the team waived on this event. */
  waived?: Id[]
}

/** True when an automatic fee's conditions match the event. */
export function feeMatches(c: Catalog, f: Fee, ctx: RuleContext): boolean {
  return scopeMatches(c, f.when, ctx)
}

/** The fees on this event, in list order. */
export function feesOn(c: Catalog, ctx: RuleContext, choice: FeeChoice = {}): Fee[] {
  const added = new Set(choice.added ?? [])
  const waived = new Set(choice.waived ?? [])
  return (c.fees ?? [])
    .filter((f) => f.active && (added.has(f.id) || (f.auto && !waived.has(f.id) && feeMatches(c, f, ctx))))
    .sort((a, b) => a.sort - b.sort)
}

/** How many units a fixed fee charges for this event. */
export function feeQuantity(f: Fee, ctx: RuleContext, hours: number): number {
  if (f.charge.kind !== 'fixed') return 1
  switch (f.charge.per) {
    case 'guest':
      return ctx.guests
    case 'hour':
      return Math.ceil(hours - 1e-9)
    case 'hour_after':
      return ctx.startTime && ctx.endTime ? hoursAfter(ctx.startTime, ctx.endTime, f.when.endsAfter ?? '23:59') : 0
    default:
      return 1
  }
}

const money = (p: Price) => `€${(p.amount / 100).toFixed(2).replace(/\.00$/, '')}${p.includesVat ? '' : ' + VAT'}`

/** One line for staff lists: "7% of food and drinks · automatic: Garden Room, weddings". */
export function describeFee(c: Catalog, f: Fee): string {
  const amount =
    f.charge.kind === 'percent'
      ? `${f.charge.value}% of ${PERCENT_BASE[f.charge.of]}`
      : `${money(f.charge.price)} ${f.charge.per === 'hour_after' ? `per hour after ${f.when.endsAfter ?? '…'}` : PER_LABEL[f.charge.per]}`
  return `${amount} · ${f.auto ? 'automatic' : 'added by your team'}`
}

const num = (v: unknown) => (v === '' || v == null ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined)
const ids = (c: Catalog, v: unknown, pool: { id: Id }[]) => (Array.isArray(v) ? v.map(String).filter((id) => pool.some((x) => x.id === id)) : [])
const time = (v: unknown) => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v.padStart(5, '0') : undefined)
const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)

/** A clean scope from untrusted input (AI, imports): unknown ids are dropped. */
export function normalizeScope(c: Catalog, s: Record<string, unknown> = {}): RuleScope {
  return {
    locationIds: ids(c, s.locationIds, c.locations ?? []),
    spaceIds: ids(c, s.spaceIds, c.spaces),
    eventTypeIds: ids(c, s.eventTypeIds, c.eventTypes),
    weekdays: Array.isArray(s.weekdays) ? [...new Set(s.weekdays.map(Number).filter((d) => d >= 0 && d <= 6))] as RuleScope['weekdays'] : [],
    dateFrom: date(s.dateFrom),
    dateTo: date(s.dateTo),
    minGuests: num(s.minGuests),
    maxGuests: num(s.maxGuests),
    endsAfter: time(s.endsAfter),
    startsBefore: time(s.startsBefore),
  }
}

/** Prices from AI/imports come as {eur, vatIncluded}; stored prices as {amount, vatRate, includesVat}. */
function price(v: unknown, vat: number): Price | undefined {
  const p = v as { eur?: number; amount?: number; vatIncluded?: boolean; includesVat?: boolean; vatRate?: number } | undefined
  if (!p) return undefined
  const amount = p.amount != null ? Math.round(Number(p.amount)) : p.eur != null ? Math.round(Number(p.eur) * 100) : NaN
  if (!Number.isFinite(amount) || amount === 0) return undefined
  return { amount, vatRate: Number.isFinite(Number(p.vatRate)) ? Number(p.vatRate) : vat, includesVat: p.includesVat ?? p.vatIncluded ?? true }
}

/**
 * A fee from untrusted input. `raw.charge` is {kind:'percent', value, of, vatRate?} or
 * {kind:'fixed', price|amount, per}. Any percentage is allowed (negative = discount).
 */
export function normalizeFee(c: Catalog, raw: unknown, base: { id: Id; sort: number; active?: boolean }): { fee: Fee } | { error: string } {
  const r = (raw ?? {}) as Record<string, unknown>
  const name = (r.name ?? r.title) as Localized | undefined
  if (!name || !Object.values(name).some((x) => typeof x === 'string' && x.trim())) return { error: 'A fee needs a name.' }
  const ch = (r.charge ?? {}) as Record<string, unknown>
  const vat = c.tenant.vat.standard
  let charge: Fee['charge']
  if (ch.kind === 'percent') {
    const value = Number(ch.value)
    if (!Number.isFinite(value) || value === 0) return { error: 'A percentage fee needs a percentage.' }
    const of = (Object.keys(PERCENT_BASE) as PercentBase[]).find((k) => k === ch.of) ?? 'all'
    charge = { kind: 'percent', value, of, vatRate: Number.isFinite(Number(ch.vatRate)) ? Number(ch.vatRate) : vat }
  } else {
    const p = price(ch.price ?? ch.amount, vat)
    if (!p) return { error: 'A fixed fee needs an amount.' }
    const per = (['event', 'guest', 'hour', 'hour_after'] as const).find((k) => k === ch.per) ?? 'event'
    charge = { kind: 'fixed', price: p, per }
  }
  const when = normalizeScope(c, (r.when ?? r.scope) as Record<string, unknown>)
  if (charge.kind === 'fixed' && charge.per === 'hour_after' && !when.endsAfter) return { error: 'A per-hour-after fee needs the time it starts.' }
  return {
    fee: {
      id: base.id,
      tenantId: c.tenant.id,
      name,
      description: (r.description ?? r.statement) as Localized | undefined,
      charge,
      auto: r.auto === undefined ? true : !!r.auto,
      when,
      active: base.active ?? (r.active === undefined ? true : !!r.active),
      sort: base.sort,
    },
  }
}

export const feeName = (f: Fee, l: string) => tx(f.name, l as never)

/**
 * The AI and older data describe charges as rule effects ({type:'surcharge'|'percent'}); this
 * maps one to fee input for normalizeFee.
 */
export function feeInputFromRule(raw: { title?: Localized; statement?: Localized; scope?: unknown; effect?: Record<string, unknown> }): Record<string, unknown> {
  const e = raw.effect ?? {}
  const charge =
    e.type === 'percent'
      ? { kind: 'percent', value: e.value, of: e.target === 'space' ? 'space' : e.target === 'fnb' ? 'fnb' : 'all' }
      : { kind: 'fixed', price: e.amount, per: e.basis === 'person' ? 'guest' : e.basis }
  return { name: raw.title, description: raw.statement, when: raw.scope, charge, auto: true }
}
