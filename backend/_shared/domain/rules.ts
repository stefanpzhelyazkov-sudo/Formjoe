/**
 * Rules & memory: deterministic evaluation of venue rules.
 *
 * Staff write rules in their own words; the AI turns them into a scope (when) and
 * an effect (what). Everything here is pure: the same catalog and selection always
 * give the same lines, issues and suggestions.
 *
 * Order inside priceSelection:
 *  1. required services are added to the selection before pricing (they price like any extra);
 *  2. availability and required-F&B checks raise issues (blocking submit);
 *  3. minimum-spend rules add a top-up line to the `fees` section after everything else, fees
 *     included. Charges and surcharges are Fees (fees.ts), not rules.
 */
import type { Catalog, DepositTerms, Id, Locale, Localized, Policy, Rule, RuleEffect, RuleKind, RuleScope, Weekday } from './types.ts'

/** What the engine needs to know about a booking to test a scope. */
export interface RuleContext {
  date: string
  startTime: string
  endTime: string
  guests: number
  spaceId?: Id
  eventTypeId?: Id
  /** YYYY-MM-DD; needed for lead-time rules. */
  today?: string
}

export const RULE_KIND: Record<RuleEffect['type'], RuleKind> = {
  min_spend: 'pricing',
  block: 'availability',
  lead_time: 'availability',
  latest_end: 'availability',
  require_extra: 'requirement',
  require_fnb: 'requirement',
  suggest: 'upsell',
  terms: 'terms',
  deposit: 'terms',
  guidance: 'guidance',
}

export const ruleKind = (r: Pick<Rule, 'effect'>): RuleKind => RULE_KIND[r.effect.type]

export const emptyScope = (): RuleScope => ({ locationIds: [], spaceIds: [], eventTypeIds: [], weekdays: [] })

const minutes = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}
/** End time in minutes from the start day's midnight (an end at or before the start is next day). */
export const endMinutes = (start: string, end: string) => {
  const s = minutes(start)
  const e = minutes(end)
  return e <= s ? e + 24 * 60 : e
}
const weekdayOf = (date: string): Weekday => new Date(`${date}T12:00:00Z`).getUTCDay() as Weekday
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** Does the rule's scope cover this booking? Spaces/locations only restrict once a space is chosen. */
export function scopeMatches(catalog: Catalog, scope: RuleScope, ctx: RuleContext): boolean {
  const space = ctx.spaceId ? catalog.spaces.find((s) => s.id === ctx.spaceId) : undefined
  if (scope.spaceIds.length && (!ctx.spaceId || !scope.spaceIds.includes(ctx.spaceId))) return false
  if (scope.locationIds.length && (!space?.locationId || !scope.locationIds.includes(space.locationId))) return false
  if (scope.eventTypeIds.length && (!ctx.eventTypeId || !scope.eventTypeIds.includes(ctx.eventTypeId))) return false
  if (scope.weekdays.length && (!ctx.date || !scope.weekdays.includes(weekdayOf(ctx.date)))) return false
  if (scope.dateFrom && (!ctx.date || ctx.date < scope.dateFrom)) return false
  if (scope.dateTo && (!ctx.date || ctx.date > scope.dateTo)) return false
  if (scope.minGuests && ctx.guests < scope.minGuests) return false
  if (scope.maxGuests && ctx.guests > scope.maxGuests) return false
  if (scope.endsAfter && !(ctx.startTime && ctx.endTime && endMinutes(ctx.startTime, ctx.endTime) > endMinutes(ctx.startTime, scope.endsAfter))) return false
  if (scope.startsBefore && !(ctx.startTime && minutes(ctx.startTime) < minutes(scope.startsBefore))) return false
  return true
}

/** Active rules whose scope covers this booking, in list order. */
export function rulesFor(catalog: Catalog, ctx: RuleContext, kinds?: RuleKind[]): Rule[] {
  return (catalog.rules ?? [])
    .filter((r) => r.status === 'active' && (!kinds || kinds.includes(ruleKind(r))) && scopeMatches(catalog, r.scope, ctx))
    .sort((a, b) => a.sort - b.sort)
}

/** Hours past `after` (rounded up), for "per hour after 23:00" surcharges. */
export function hoursAfter(start: string, end: string, after: string): number {
  const over = endMinutes(start, end) - endMinutes(start, after)
  return over > 0 ? Math.ceil(over / 60 - 1e-9) : 0
}

/** Availability problems for this booking: messages to show, keyed by rule. */
export function availabilityIssues(catalog: Catalog, ctx: RuleContext): { rule: Rule; message: Localized }[] {
  const out: { rule: Rule; message: Localized }[] = []
  for (const r of rulesFor(catalog, ctx, ['availability'])) {
    const e = r.effect
    if (e.type === 'block') out.push({ rule: r, message: r.statement })
    else if (e.type === 'lead_time' && ctx.today && ctx.date && daysBetween(ctx.today, ctx.date) < e.days) out.push({ rule: r, message: r.statement })
    else if (e.type === 'latest_end' && ctx.startTime && ctx.endTime && endMinutes(ctx.startTime, ctx.endTime) > endMinutes(ctx.startTime, e.time)) out.push({ rule: r, message: r.statement })
  }
  return out
}

/** Services a rule makes mandatory, with the quantity it requires. */
export function requiredExtras(catalog: Catalog, ctx: RuleContext): { rule: Rule; extraId: Id; qty: number }[] {
  const out: { rule: Rule; extraId: Id; qty: number }[] = []
  for (const r of rulesFor(catalog, ctx, ['requirement'])) {
    if (r.effect.type !== 'require_extra') continue
    const { extraId, perGuests } = r.effect
    if (!catalog.extras.some((x) => x.id === extraId)) continue
    out.push({ rule: r, extraId, qty: perGuests && perGuests > 0 ? Math.max(1, Math.ceil(ctx.guests / perGuests)) : 1 })
  }
  return out
}

/** Things the venue recommends for this booking, not yet chosen. */
export function suggestionsFor(
  catalog: Catalog,
  ctx: RuleContext,
  chosen: { extraIds: Id[]; menuIds: Id[]; packageId?: Id },
): { rule: Rule; extraIds: Id[]; menuIds: Id[]; packageIds: Id[] }[] {
  return rulesFor(catalog, ctx, ['upsell'])
    .map((rule) => {
      const e = rule.effect as Extract<RuleEffect, { type: 'suggest' }>
      return {
        rule,
        extraIds: e.extraIds.filter((id) => !chosen.extraIds.includes(id) && catalog.extras.some((x) => x.id === id)),
        menuIds: e.menuIds.filter((id) => !chosen.menuIds.includes(id) && catalog.presetMenus.some((m) => m.id === id)),
        packageIds: e.packageIds.filter((id) => id !== chosen.packageId && catalog.packages?.some((p) => p.id === id && p.active)),
      }
    })
    .filter((s) => s.extraIds.length || s.menuIds.length || s.packageIds.length)
}

/** Offer terms (text) from rules that apply to this booking. Deposit rules print as the deposit line instead. */
export const termsFor = (catalog: Catalog, ctx: RuleContext): Rule[] => rulesFor(catalog, ctx, ['terms']).filter((r) => r.effect.type === 'terms')

/** The terms for an event type; a venue with one set of terms uses it for everything. */
export const policyFor = (catalog: Catalog, eventTypeId?: Id): Policy | undefined =>
  catalog.policies.find((p) => p.eventTypeIds.includes(eventTypeId ?? '')) ?? (catalog.policies.length === 1 ? catalog.policies[0] : undefined)

/**
 * The deposit for this booking: the first matching deposit rule, else the default from the terms.
 * Undefined when neither sets one.
 */
export function depositFor(catalog: Catalog, ctx: RuleContext, totalGross: number): DepositTerms | undefined {
  const rule = rulesFor(catalog, ctx, ['terms']).find((r) => r.effect.type === 'deposit')
  const e = rule?.effect as Extract<RuleEffect, { type: 'deposit' }> | undefined
  const policy = policyFor(catalog, ctx.eventTypeId)
  const percent = e ? e.percent : policy?.depositPercent
  if (!percent || percent <= 0) return undefined
  const amount = Math.round((totalGross * Math.min(percent, 100)) / 100)
  return {
    percent: Math.min(percent, 100),
    amount,
    balance: totalGross - amount,
    dueDays: e ? e.dueDays : policy?.depositDueDays,
    balanceDaysBefore: e ? e.balanceDaysBefore : policy?.balanceDaysBefore,
    ...(rule ? { ruleId: rule.id } : {}),
  }
}

/** "Deposit 50% = €1,200, due on acceptance · Balance €1,200 due 14 days before the event". */
export function depositLine(d: DepositTerms, fmt: (cents: number) => string, locale: Locale = 'en'): string {
  const bg = locale === 'bg'
  const due = d.dueDays ? (bg ? `платим до ${d.dueDays} дни след приемане` : `due within ${d.dueDays} days of acceptance`) : bg ? 'платим при приемане' : 'due on acceptance'
  const first = `${bg ? 'Депозит' : 'Deposit'} ${d.percent}% = ${fmt(d.amount)}, ${due}`
  if (d.percent >= 100) return first
  const rest = d.balanceDaysBefore
    ? bg ? `Остатък ${fmt(d.balance)}, платим ${d.balanceDaysBefore} дни преди събитието` : `Balance ${fmt(d.balance)} due ${d.balanceDaysBefore} days before the event`
    : bg ? `Остатък ${fmt(d.balance)}` : `Balance ${fmt(d.balance)}`
  return `${first} · ${rest}`
}

/** Internal instructions for the AI concierge (never shown to clients). */
export const guidanceFor = (catalog: Catalog): string[] =>
  (catalog.rules ?? []).filter((r) => r.status === 'active' && r.effect.type === 'guidance').map((r) => r.statement.en ?? Object.values(r.statement)[0] ?? '')

// ─────────────────────────────── Checks for staff ───────────────────────────────

export interface RuleProblem {
  ruleId: Id
  otherId?: Id
  severity: 'error' | 'warning'
  message: string
}

/**
 * Problems a rule has on its own (broken references, impossible scope) and with
 * other active rules (duplicates, overlapping pricing on the same target).
 */
export function checkRules(catalog: Catalog, rules: Rule[] = catalog.rules ?? []): RuleProblem[] {
  const out: RuleProblem[] = []
  const name = (r: Rule) => r.title.en ?? Object.values(r.title)[0] ?? r.id
  for (const r of rules) {
    const s = r.scope
    const bad = (m: string) => out.push({ ruleId: r.id, severity: 'error', message: `${name(r)}: ${m}` })
    for (const id of s.spaceIds) if (!catalog.spaces.some((x) => x.id === id)) bad('refers to a space that no longer exists.')
    for (const id of s.locationIds) if (!catalog.locations?.some((x) => x.id === id)) bad('refers to a location that no longer exists.')
    for (const id of s.eventTypeIds) if (!catalog.eventTypes.some((x) => x.id === id)) bad('refers to an event type that no longer exists.')
    if (s.dateFrom && s.dateTo && s.dateFrom > s.dateTo) bad('its end date is before its start date.')
    if (s.minGuests && s.maxGuests && s.minGuests > s.maxGuests) bad('its minimum guests is above its maximum.')
    const e = r.effect
    if (e.type === 'require_extra' && !catalog.extras.some((x) => x.id === e.extraId)) bad('requires a service that no longer exists.')
    if (e.type === 'require_fnb' && !catalog.fnbCategories.some((x) => x.id === e.categoryId)) bad('requires a food & drinks category that no longer exists.')
    if (e.type === 'min_spend' && !(e.amount.amount > 0)) bad('has no amount.')
    if (e.type === 'deposit' && !(e.percent > 0 && e.percent <= 100)) bad('needs a deposit between 1% and 100%.')
    if (r.effect.type !== 'guidance' && !Object.values(r.statement).some((x) => x?.trim())) bad('has no wording for clients.')
  }
  const active = rules.filter((r) => r.status === 'active')
  for (let i = 0; i < active.length; i++)
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]
      const b = active[j]
      if (JSON.stringify([a.scope, a.effect, a.statement]) === JSON.stringify([b.scope, b.effect, b.statement]))
        out.push({ ruleId: b.id, otherId: a.id, severity: 'warning', message: `${name(b)} does the same as ${name(a)}; both will apply.` })
      else if (a.effect.type === b.effect.type && ['min_spend', 'latest_end', 'lead_time', 'deposit'].includes(a.effect.type) && scopesOverlap(a.scope, b.scope) && sameTarget(a.effect, b.effect))
        out.push({ ruleId: b.id, otherId: a.id, severity: 'warning', message: `${name(b)} and ${name(a)} can apply to the same booking; check they are meant to stack.` })
    }
  return out
}

const sameTarget = (a: RuleEffect, b: RuleEffect) => !('target' in a) || !('target' in b) || a.target === b.target
const listsOverlap = <T,>(a: T[], b: T[]) => !a.length || !b.length || a.some((x) => b.includes(x))
function scopesOverlap(a: RuleScope, b: RuleScope): boolean {
  if (!listsOverlap(a.spaceIds, b.spaceIds) || !listsOverlap(a.locationIds, b.locationIds)) return false
  if (!listsOverlap(a.eventTypeIds, b.eventTypeIds) || !listsOverlap(a.weekdays, b.weekdays)) return false
  if (a.dateTo && b.dateFrom && a.dateTo < b.dateFrom) return false
  if (b.dateTo && a.dateFrom && b.dateTo < a.dateFrom) return false
  if (a.maxGuests && b.minGuests && a.maxGuests < b.minGuests) return false
  if (b.maxGuests && a.minGuests && b.maxGuests < a.minGuests) return false
  return true
}

/** One-line summary of when a rule applies, for staff lists. */
export function describeScope(catalog: Catalog, s: RuleScope): string {
  const n = (l?: Localized) => l?.en ?? Object.values(l ?? {})[0] ?? '?'
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const parts: string[] = []
  if (s.spaceIds.length) parts.push(s.spaceIds.map((id) => n(catalog.spaces.find((x) => x.id === id)?.name)).join(', '))
  if (s.locationIds.length) parts.push(s.locationIds.map((id) => n(catalog.locations?.find((x) => x.id === id)?.name)).join(', '))
  if (s.eventTypeIds.length) parts.push(s.eventTypeIds.map((id) => n(catalog.eventTypes.find((x) => x.id === id)?.name)).join(', '))
  if (s.weekdays.length) parts.push(s.weekdays.map((d) => DAYS[d]).join(', '))
  if (s.dateFrom || s.dateTo) parts.push(`${s.dateFrom ?? '…'} – ${s.dateTo ?? '…'}`)
  if (s.minGuests || s.maxGuests) parts.push(s.maxGuests ? `${s.minGuests ?? 1}–${s.maxGuests} guests` : `${s.minGuests}+ guests`)
  if (s.endsAfter) parts.push(`ending after ${s.endsAfter}`)
  if (s.startsBefore) parts.push(`starting before ${s.startsBefore}`)
  return parts.join(' · ') || 'Every booking'
}

// ─────────────────────────────── Normalising AI proposals ───────────────────────────────

// deno-lint-ignore no-explicit-any
type Any = any
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const loc = (v: unknown): Localized => {
  if (typeof v === 'string') return { en: v }
  const o: Localized = {}
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (typeof x === 'string' && x.trim()) o[k as keyof Localized] = x.trim()
  return o
}
const ids = (v: unknown, valid: (id: string) => boolean): Id[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && valid(x)) : [])
const posInt = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined)

/** A money amount from the AI: integer cents, {eur}, or a plain number of euros. */
function price(v: Any, vat: number): import('./types.ts').Price | null {
  if (v == null) return null
  if (typeof v === 'number') return { amount: Math.round(v * 100), vatRate: vat, includesVat: true }
  if (Number.isInteger(v.amount)) return { amount: v.amount, vatRate: typeof v.vatRate === 'number' ? v.vatRate : vat, includesVat: v.includesVat !== false }
  const major = Number(v.eur ?? v.value)
  if (Number.isFinite(major)) return { amount: Math.round(major * 100), vatRate: typeof v.vatRate === 'number' ? v.vatRate : vat, includesVat: (v.vatIncluded ?? v.includesVat) !== false }
  return null
}

/**
 * Turn a loosely-shaped proposal into a valid Rule, or explain why it can't be.
 * Unknown ids are dropped from scopes; an effect that points at something missing is refused.
 */
export function normalizeRule(catalog: Catalog, raw: Any, base: { id: Id; sort: number; source?: Rule['source'] }): { rule: Rule } | { error: string; isFee?: boolean } {
  const vat = catalog.tenant.vat.standard
  const s = raw?.scope ?? {}
  const scope: RuleScope = {
    spaceIds: ids(s.spaceIds, (id) => catalog.spaces.some((x) => x.id === id)),
    locationIds: ids(s.locationIds, (id) => (catalog.locations ?? []).some((x) => x.id === id)),
    eventTypeIds: ids(s.eventTypeIds, (id) => catalog.eventTypes.some((x) => x.id === id)),
    weekdays: (Array.isArray(s.weekdays) ? s.weekdays : []).map(Number).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6) as Weekday[],
  }
  if (DATE.test(s.dateFrom ?? '')) scope.dateFrom = s.dateFrom
  if (DATE.test(s.dateTo ?? '')) scope.dateTo = s.dateTo
  if (posInt(s.minGuests)) scope.minGuests = posInt(s.minGuests)
  if (posInt(s.maxGuests)) scope.maxGuests = posInt(s.maxGuests)
  if (TIME.test(s.endsAfter ?? '')) scope.endsAfter = s.endsAfter
  if (TIME.test(s.startsBefore ?? '')) scope.startsBefore = s.startsBefore

  const e = raw?.effect ?? {}
  let effect: RuleEffect
  switch (e.type) {
    case 'surcharge':
    case 'percent':
      // Charges are Fees (domain/fees.ts), not rules. rules-brain turns these into fee drafts.
      return { error: 'Charges and surcharges are fees. Add it under Fees.', isFee: true }
    case 'min_spend': {
      const amount = price(e.amount, vat)
      if (!amount || amount.amount <= 0) return { error: 'A minimum spend needs an amount.' }
      effect = { type: 'min_spend', target: e.target === 'fnb' ? 'fnb' : 'total', amount }
      break
    }
    case 'block':
      effect = { type: 'block' }
      break
    case 'lead_time':
      if (!posInt(e.days)) return { error: 'Lead time needs a number of days.' }
      effect = { type: 'lead_time', days: posInt(e.days)! }
      break
    case 'latest_end':
      if (!TIME.test(e.time ?? '')) return { error: 'Latest end needs a time (HH:MM).' }
      effect = { type: 'latest_end', time: e.time }
      break
    case 'require_extra':
      if (!catalog.extras.some((x) => x.id === e.extraId)) return { error: 'The required service is not in your catalog yet. Add it first.' }
      effect = { type: 'require_extra', extraId: e.extraId, ...(posInt(e.perGuests) ? { perGuests: posInt(e.perGuests) } : {}) }
      break
    case 'require_fnb':
      if (!catalog.fnbCategories.some((x) => x.id === e.categoryId)) return { error: 'The food & drinks category is not in your catalog yet.' }
      effect = { type: 'require_fnb', categoryId: e.categoryId }
      break
    case 'suggest': {
      const x = {
        extraIds: ids(e.extraIds, (id) => catalog.extras.some((y) => y.id === id)),
        menuIds: ids(e.menuIds, (id) => catalog.presetMenus.some((y) => y.id === id)),
        packageIds: ids(e.packageIds, (id) => (catalog.packages ?? []).some((y) => y.id === id)),
      }
      if (!x.extraIds.length && !x.menuIds.length && !x.packageIds.length) return { error: 'Nothing to recommend from your catalog.' }
      effect = { type: 'suggest', ...x }
      break
    }
    case 'terms':
    case 'guidance':
      effect = { type: e.type }
      break
    case 'deposit': {
      const pct = Number(e.percent)
      if (!(pct > 0 && pct <= 100)) return { error: 'A deposit needs a percentage between 1 and 100.' }
      effect = { type: 'deposit', percent: pct, ...(posInt(e.dueDays) ? { dueDays: posInt(e.dueDays) } : {}), ...(posInt(e.balanceDaysBefore) ? { balanceDaysBefore: posInt(e.balanceDaysBefore) } : {}) }
      break
    }
    default:
      return { error: `Unknown rule type "${e.type}".` }
  }
  const title = loc(raw?.title)
  const statement = loc(raw?.statement)
  if (!Object.keys(statement).length) return { error: 'The rule has no wording.' }
  if (!Object.keys(title).length) title.en = (statement.en ?? Object.values(statement)[0] ?? '').slice(0, 60)
  return { rule: { id: base.id, tenantId: catalog.tenant.id, title, statement, scope, effect, status: 'draft', source: base.source, sort: base.sort } }
}
