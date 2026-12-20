/**
 * Documents generated from ONE priced offer: the client offer, the kitchen
 * function sheet and the operations checklist. Because all three are rendered
 * from the same immutable offer lines, they can never diverge.
 * Output is self-contained, email-safe HTML (inline styles, tables).
 */
import { depositFor, depositLine, policyFor, termsFor } from './rules.ts'
import { sanitizeHtml } from './richtext.ts'
import { tx } from './i18n.ts'
import type { OfferLine, Totals } from './pricing.ts'
import type { Catalog, Locale, Localized } from './types.ts'

export interface DocContext {
  catalog: Catalog
  locale: Locale
  version: number
  inquiry: {
    token: string
    firstName?: string
    lastName?: string
    company?: string
    email?: string
    phone?: string
    date: string
    startTime: string
    endTime: string
    guests: number
    eventTypeId?: string
    spaceId?: string
    setupStyleId?: string
    notes?: string
  }
  lines: OfferLine[]
  totals: Totals
  offerUrl?: string
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function money(cents: number, currency: string, locale: Locale) {
  return new Intl.NumberFormat(locale === 'bg' ? 'bg-BG' : 'en-GB', { style: 'currency', currency }).format(cents / 100)
}

const T = {
  offer: { en: 'Event offer', bg: 'Оферта за събитие' },
  kitchen: { en: 'Kitchen function sheet', bg: 'Кухненски лист' },
  ops: { en: 'Operations checklist', bg: 'Оперативен списък' },
  client: { en: 'Client', bg: 'Клиент' },
  date: { en: 'Date', bg: 'Дата' },
  time: { en: 'Time', bg: 'Час' },
  guests: { en: 'Guests', bg: 'Гости' },
  space: { en: 'Space', bg: 'Пространство' },
  setup: { en: 'Setup', bg: 'Подредба' },
  item: { en: 'Item', bg: 'Позиция' },
  qty: { en: 'Qty', bg: 'К-во' },
  unit: { en: 'Unit', bg: 'Ед. цена' },
  total: { en: 'Total', bg: 'Общо' },
  net: { en: 'Net', bg: 'Нето' },
  vat: { en: 'VAT', bg: 'ДДС' },
  grand: { en: 'Total incl. VAT', bg: 'Общо с ДДС' },
  included: { en: 'Included', bg: 'Включено' },
  notes: { en: 'Notes from the client', bg: 'Бележки от клиента' },
  version: { en: 'Version', bg: 'Версия' },
  sections: {
    package: { en: 'Package', bg: 'Пакет' },
    space: { en: 'Venue', bg: 'Зала' },
    fnb: { en: 'Food & beverage', bg: 'Храна и напитки' },
    extras: { en: 'Extras', bg: 'Допълнителни услуги' },
    rooms: { en: 'Accommodation', bg: 'Настаняване' },
    fees: { en: 'Fees and adjustments', bg: 'Такси и корекции' },
  } as Record<string, Localized>,
  policy: { en: 'Terms', bg: 'Условия' },
  view: { en: 'View and download your offer', bg: 'Вижте и изтеглете офертата' },
  equipment: { en: 'Equipment and services', bg: 'Оборудване и услуги' },
  rooms: { en: 'Rooms', bg: 'Стаи' },
}

function head(ctx: DocContext, title: Localized) {
  const { catalog, locale, inquiry } = ctx
  const l = (x: Localized) => tx(x, locale)
  const space = catalog.spaces.find((s) => s.id === inquiry.spaceId)
  const setup = catalog.setupStyles.find((s) => s.id === inquiry.setupStyleId)
  const setupNote = space?.setups.find((s) => s.setupStyleId === inquiry.setupStyleId)?.note
  const et = catalog.eventTypes.find((e) => e.id === inquiry.eventTypeId)
  const who = [inquiry.company, [inquiry.firstName, inquiry.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
  const row = (k: Localized, v: string) => (v ? `<tr><td style="padding:3px 12px 3px 0;color:#4a4f5c">${esc(l(k))}</td><td style="padding:3px 0">${esc(v)}</td></tr>` : '')
  return `
<div style="font-family:'Literata',Georgia,serif;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#4a4f5c">${esc(catalog.tenant.name)}</div>
<h1 style="font-family:'Literata',Georgia,serif;font-weight:normal;font-size:26px;margin:6px 0 2px">${esc(l(title))}${et ? ` · ${esc(l(et.name))}` : ''}</h1>
<div style="color:#4a4f5c;font-size:12px;margin-bottom:16px">${esc(l(T.version))} ${ctx.version}</div>
<table style="border-collapse:collapse;font-size:14px;margin-bottom:20px">
${row(T.client, who)}${row(T.date, inquiry.date)}${row(T.time, `${inquiry.startTime}–${inquiry.endTime}`)}${row(T.guests, String(inquiry.guests))}
${row(T.space, space ? l(space.name) : '')}${row(T.setup, setup ? [l(setup.name), setupNote ? l(setupNote) : ''].filter(Boolean).join(' · ') : '')}
</table>`
}

function wrap(body: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#ffffff"><div style="max-width:720px;margin:0 auto;padding:28px 24px;background:#ffffff;color:#111111;font-family:Manrope,-apple-system,Segoe UI,Helvetica,Arial,sans-serif">${body}</div></body></html>`
}

export function renderOffer(ctx: DocContext): string {
  const { catalog, locale, lines, totals } = ctx
  const l = (x: Localized) => tx(x, locale)
  const cur = catalog.tenant.currency
  const m = (c: number) => money(c, cur, locale)
  const order = ['package', 'space', 'fnb', 'extras', 'rooms', 'fees']
  let body = head(ctx, T.offer)
  for (const sec of order) {
    const ls = lines.filter((x) => x.section === sec)
    if (!ls.length) continue
    body += `<h2 style="font-family:'Literata',Georgia,serif;font-weight:normal;font-size:18px;border-bottom:1px solid #d5d9e0;padding-bottom:6px;margin:22px 0 8px">${esc(l(T.sections[sec]))}</h2>
<table style="width:100%;border-collapse:collapse;font-size:14px">`
    for (const x of ls) {
      const unitGross = x.qty ? Math.round(x.gross / x.qty) : 0
      body += `<tr>
<td style="padding:6px 0;vertical-align:top">${esc(l(x.label))}${x.detail ? `<div style="color:#4a4f5c;font-size:12px">${esc(l(x.detail))}</div>` : ''}</td>
<td style="padding:6px 8px;text-align:right;white-space:nowrap;vertical-align:top;color:#4a4f5c">${x.qty} × ${x.complimentary ? esc(l(T.included)) : m(unitGross)}</td>
<td style="padding:6px 0;text-align:right;white-space:nowrap;vertical-align:top">${x.complimentary ? '—' : m(x.gross)}</td></tr>`
    }
    body += `</table>`
  }
  body += `<table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:20px;border-top:1px solid #111111">`
  for (const b of totals.byVatRate) {
    body += `<tr><td style="padding:4px 0;color:#4a4f5c">${esc(l(T.net))} (${b.rate}%)</td><td style="text-align:right">${m(b.net)}</td></tr>
<tr><td style="padding:4px 0;color:#4a4f5c">${esc(l(T.vat))} ${b.rate}%</td><td style="text-align:right">${m(b.vat)}</td></tr>`
  }
  body += `<tr><td style="padding:10px 0;font-size:18px;font-family:'Literata',Georgia,serif">${esc(l(T.grand))}</td><td style="text-align:right;font-size:18px;font-family:'Literata',Georgia,serif">${m(totals.gross)}</td></tr></table>`
  const policy = policyFor(catalog, ctx.inquiry.eventTypeId)
  const i = ctx.inquiry
  const rctx = { date: i.date, startTime: i.startTime, endTime: i.endTime, guests: i.guests, spaceId: i.spaceId, eventTypeId: i.eventTypeId }
  const ruleTerms = termsFor(catalog, rctx)
  const deposit = depositFor(catalog, rctx, totals.gross)
  if (deposit) body += `<p style="margin:12px 0 0;padding:10px 12px;border:1px solid #d5d9e0;border-radius:10px;font-size:14px">${esc(depositLine(deposit, m, locale))}</p>`
  if (policy || ruleTerms.length) {
    body += `<h2 style="font-family:'Literata',Georgia,serif;font-weight:normal;font-size:16px;margin:26px 0 6px">${esc(l(T.policy))}</h2><div style="font-size:12px;color:#4a4f5c;line-height:1.55">`
    if (policy) body += sanitizeHtml(tx(policy.body, locale))
    if (ruleTerms.length) body += `<ul style="padding-left:18px;margin:8px 0 0">${ruleTerms.map((r) => `<li>${esc(l(r.statement))}</li>`).join('')}</ul>`
    body += `</div>`
  }
  const lg = catalog.tenant.legal
  if (lg?.legalName) {
    const parts = [lg.legalName, lg.companyId && `ID ${lg.companyId}`, lg.vatNumber && `VAT ${lg.vatNumber}`, lg.address, lg.representative].filter(Boolean)
    body += `<p style="margin-top:24px;font-size:11px;color:#4a4f5c">${parts.map((p) => esc(String(p))).join(' · ')}</p>`
  }
  if (ctx.offerUrl) body += `<p style="margin-top:24px"><a href="${esc(ctx.offerUrl)}" style="display:inline-block;background:#2f6bff;color:#ffffff;padding:12px 18px;border-radius:10px;text-decoration:none">${esc(l(T.view))}</a></p>`
  return wrap(body)
}

/** Kitchen: only F&B, grouped by category, with quantities reconciled to headcount. */
export function renderKitchenSheet(ctx: DocContext): string {
  const { catalog, locale, lines, inquiry } = ctx
  const l = (x: Localized) => tx(x, locale)
  let body = head(ctx, T.kitchen)
  const fnb = lines.filter((x) => x.section === 'fnb')
  const groups = new Map<string, OfferLine[]>()
  for (const x of fnb) groups.set(x.group ?? '', [...(groups.get(x.group ?? '') ?? []), x])
  const ordered = [...groups.entries()].sort(
    (a, b) => (catalog.fnbCategories.find((c) => c.id === a[0])?.sort ?? 99) - (catalog.fnbCategories.find((c) => c.id === b[0])?.sort ?? 99),
  )
  for (const [catId, ls] of ordered) {
    const cat = catalog.fnbCategories.find((c) => c.id === catId)
    body += `<h2 style="font-size:16px;margin:18px 0 6px">${esc(cat ? l(cat.name) : '—')}</h2><table style="width:100%;border-collapse:collapse;font-size:15px">`
    for (const x of ls) {
      const isCatName = cat && x.detail && tx(x.detail, locale) === tx(cat.name, locale)
      const dishes = x.detail && !isCatName ? `<div style="font-size:13px;color:#4a4f5c">${esc(l(x.detail))}</div>` : ''
      const menu = catalog.presetMenus.find((m) => m.id === x.ref)
      const packs = menu?.includes.length
        ? `<div style="font-size:13px;color:#4a4f5c">${menu.includes.map((i) => `${i.qty * x.qty} × ${esc(tx(catalog.fnbItems.find((f) => f.id === i.itemId)?.name, locale))}`).join(', ')}</div>`
        : ''
      body += `<tr><td style="padding:6px 0;border-bottom:1px solid #e3e6ec"><b>${x.qty}</b> × ${esc(l(x.label))}${dishes}${packs}</td></tr>`
    }
    body += `</table>`
  }
  if (inquiry.notes) body += `<h2 style="font-size:16px;margin:18px 0 6px">${esc(l(T.notes))}</h2><p style="white-space:pre-wrap">${esc(inquiry.notes)}</p>`
  return wrap(body)
}

/** Operations: space, setup, times, equipment, rooms. Prices included as agreed. */
export function renderOpsSheet(ctx: DocContext): string {
  const { catalog, locale, lines, inquiry } = ctx
  const l = (x: Localized) => tx(x, locale)
  const m = (c: number) => money(c, catalog.tenant.currency, locale)
  let body = head(ctx, T.ops)
  const block = (title: Localized, ls: OfferLine[]) => {
    if (!ls.length) return ''
    return `<h2 style="font-size:16px;margin:18px 0 6px">${esc(l(title))}</h2><table style="width:100%;border-collapse:collapse;font-size:15px">${ls
      .map((x) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e3e6ec">☐ <b>${x.qty}</b> × ${esc(l(x.label))}${x.detail ? ` <span style="color:#4a4f5c">(${esc(l(x.detail))})</span>` : ''}</td><td style="text-align:right;border-bottom:1px solid #e3e6ec">${x.complimentary ? esc(l(T.included)) : m(x.gross)}</td></tr>`)
      .join('')}</table>`
  }
  body += block(T.sections.space, lines.filter((x) => x.section === 'space'))
  body += block(T.equipment, lines.filter((x) => x.section === 'extras'))
  body += block(T.rooms, lines.filter((x) => x.section === 'rooms'))
  body += `<p style="margin-top:18px;font-size:14px">${esc(l(T.total))}: <b>${m(ctx.totals.gross)}</b></p>`
  if (inquiry.notes) body += `<h2 style="font-size:16px;margin:18px 0 6px">${esc(l(T.notes))}</h2><p style="white-space:pre-wrap">${esc(inquiry.notes)}</p>`
  return wrap(body)
}
