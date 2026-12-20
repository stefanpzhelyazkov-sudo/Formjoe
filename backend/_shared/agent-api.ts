/** Operations exposed to machines (REST API and MCP). Tenant comes from the API key. */
import { matchSpaces, shortlist } from './domain/flow.ts'
import { tx } from './domain/i18n.ts'
import { ruleKind } from './domain/rules.ts'
import { priceSelection, type Selection } from './domain/pricing.ts'
import type { Catalog, Locale } from './domain/types.ts'
import { HttpError } from './http.ts'
import { appUrl, db, loadCatalog } from './store.ts'
import { sendClientLink } from './workflows.ts'

export function catalogSummary(c: Catalog, locale: Locale = c.tenant.defaultLocale) {
  const n = (x: Record<string, string | undefined>) => tx(x, locale)
  const money = (x: { amount: number; includesVat: boolean; vatRate: number }) => ({ amount: x.amount / 100, currency: c.tenant.currency, includesVat: x.includesVat, vatRate: x.vatRate })
  return {
    venue: { name: c.tenant.name, slug: c.tenant.slug, currency: c.tenant.currency, bookingUrl: appUrl(`/${c.tenant.slug}`) },
    eventTypes: c.eventTypes.map((e) => ({ id: e.id, name: n(e.name) })),
    locations: c.locations.filter((l) => l.active).map((l) => ({ id: l.id, name: n(l.name), address: l.address, city: l.city, country: l.country })),
    spaces: c.spaces.filter((s) => s.active).map((s) => ({
      id: s.id,
      locationId: s.locationId,
      name: n(s.name),
      description: n(s.description),
      areaSqm: s.areaSqm,
      features: s.features.map(n),
      maxCapacity: s.capacity,
      setups: s.setups.map((x) => { const st = c.setupStyles.find((y) => y.id === x.setupStyleId); return { setupStyleId: x.setupStyleId, name: n(st?.name ?? {}), ...(st?.description ? { description: n(st.description) } : {}), capacity: x.capacity, ...(x.minGuests ? { minGuests: x.minGuests } : {}), ...(x.note ? { note: n(x.note) } : {}) } }),
      availability: s.availability,
      images: s.images.slice(0, 3),
    })),
    fnb: c.fnbCategories.map((f) => ({
      id: f.id,
      name: n(f.name),
      items: c.fnbItems.filter((i) => i.categoryId === f.id).map((i) => ({ id: i.id, name: n(i.name), price: money(i.price), unit: i.unit })),
      menus: c.presetMenus.filter((m) => m.categoryId === f.id).map((m) => ({ id: m.id, name: n(m.name), pricing: m.pricing, price: money(m.price) })),
    })),
    serviceCategories: c.serviceCategories.map((x) => ({ id: x.id, name: n(x.name) })),
    extras: c.extras.map((x) => ({ id: x.id, categoryId: x.categoryId, name: n(x.name), price: money(x.price), maxQty: x.maxQty, spaceIds: x.spaceIds })),
    packages: c.packages.filter((p) => p.active).map((p) => ({ id: p.id, name: n(p.name), description: n(p.description), pricing: p.pricing, price: money(p.price), minGuests: p.minGuests, maxGuests: p.maxGuests, spaceIds: p.spaceIds, includesSpaceRent: p.includesSpaceRent, menuIds: p.menuIds, extraIds: p.extraIds })),
    houseRules: c.rules.filter((r) => r.status === 'active' && r.effect.type !== 'guidance').map((r) => ({ id: r.id, kind: ruleKind(r), title: n(r.title), rule: n(r.statement) })),
    closedDates: c.blackouts.map((b) => ({ from: b.from, to: b.to, spaceIds: b.spaceIds, reason: b.reason ? n(b.reason) : undefined })),
    rooms: c.roomTypes.map((r) => ({ id: r.id, name: n(r.name), single: money(r.priceSingle), double: money(r.priceDouble) })),
  }
}

export async function opCatalog(tenantId: string, locale?: Locale) {
  return catalogSummary(await loadCatalog({ id: tenantId }), locale)
}

export async function opSearchSpaces(tenantId: string, q: { date: string; startTime: string; endTime: string; guests: number }) {
  const c = await loadCatalog({ id: tenantId })
  return shortlist(matchSpaces(c, { ...q }), 5).map((x) => ({
    spaceId: x.spaceId,
    name: tx(c.spaces.find((s) => s.id === x.spaceId)!.name, c.tenant.defaultLocale),
    fits: x.fits,
    capacity: x.capacity,
    reasons: x.reasons.map((r) => r.en),
    problems: x.problems.map((p) => p.en),
    estimate: { gross: x.estimateGross / 100, currency: c.tenant.currency },
  }))
}

export async function opQuote(tenantId: string, sel: Selection) {
  if (!sel?.date || !sel.startTime || !sel.endTime || !sel.guests) throw new HttpError(400, 'date, startTime, endTime and guests are required.', 'bad_input')
  const c = await loadCatalog({ id: tenantId })
  const o = priceSelection(c, { ...sel, today: sel.today ?? new Date().toISOString().slice(0, 10) })
  return {
    currency: c.tenant.currency,
    lines: o.lines.map((l) => ({ section: l.section, ref: l.ref, label: l.label.en ?? l.label.bg, qty: l.qty, net: l.net / 100, vat: l.vat / 100, gross: l.gross / 100, vatRate: l.vatRate, complimentary: !!l.complimentary })),
    totals: { net: o.totals.net / 100, vat: o.totals.vat / 100, gross: o.totals.gross / 100, byVatRate: o.totals.byVatRate.map((b) => ({ rate: b.rate, net: b.net / 100, vat: b.vat / 100, gross: b.gross / 100 })) },
    issues: o.issues,
  }
}

export async function opCreateInquiry(tenantId: string, source: 'api' | 'mcp', i: { firstName: string; lastName: string; email: string; company?: string; phone?: string; date?: string; startTime?: string; endTime?: string; guests?: number; brief?: string; locale?: Locale; sendEmail?: boolean }) {
  if (!i?.firstName || !i.email) throw new HttpError(400, 'firstName and email are required.', 'bad_input')
  const c = await loadCatalog({ id: tenantId })
  const { data, error } = await db()
    .from('inquiries')
    .insert({
      tenant_id: tenantId, source, first_name: i.firstName, last_name: i.lastName ?? '', email: i.email, company: i.company, phone: i.phone,
      event_date: i.date || null, start_time: i.startTime, end_time: i.endTime, guests: i.guests || null, brief: i.brief, locale: i.locale ?? c.tenant.defaultLocale,
    })
    .select('*')
    .single()
  if (error) throw new HttpError(400, error.message, 'bad_input')
  const url = i.sendEmail ? await sendClientLink(data, c) : appUrl(`/${c.tenant.slug}/i/${data.token}`)
  return { id: data.id, status: data.status, clientUrl: url }
}

export async function opGetInquiry(tenantId: string, id: string) {
  const { data } = await db().from('inquiries').select('id, status, first_name, last_name, company, email, event_date, guests, current_offer_version, created_at, submitted_at, confirmed_at').eq('tenant_id', tenantId).eq('id', id).maybeSingle()
  if (!data) throw new HttpError(404, 'Inquiry not found.', 'not_found')
  const { data: offer } = await db().from('offers').select('version, totals, created_at').eq('inquiry_id', id).order('version', { ascending: false }).limit(1).maybeSingle()
  return { ...data, offer: offer ? { version: offer.version, gross: offer.totals.gross / 100, createdAt: offer.created_at } : null }
}
