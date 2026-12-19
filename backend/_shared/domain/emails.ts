/**
 * Email templates. One branded layout (the venue's logo and accent colour), every client
 * email in the client's language, every staff email in the venue's default language.
 * Pure functions: subject + html, no sending. Sending and idempotency live in email.ts.
 */
import { tx } from './i18n.ts'
import type { Catalog, Locale, Localized } from './types.ts'

export interface Email {
  subject: string
  html: string
}

export const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)

const INK = '#111111'
const SOFT = '#4a4f5c'
const LINE = '#d5d9e0'

/** A long date in the reader's language, e.g. "12 March 2027" / "12 март 2027 г.". */
export function longDate(iso: string | null | undefined, l: Locale): string {
  if (!iso) return ''
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso)
  return d.toLocaleDateString(l === 'bg' ? 'bg-BG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function layout(o: { catalog: Catalog; locale: Locale; heading: string; body: string; cta?: { label: string; url: string }; footer?: string }): string {
  const t = o.catalog.tenant
  const accent = /^#[0-9a-f]{3,8}$/i.test(t.branding?.accentColor ?? '') ? t.branding.accentColor! : '#2f6bff'
  const logo = t.branding?.logoUrl ? `<img src="${esc(t.branding.logoUrl)}" alt="${esc(t.name)}" style="max-height:44px;max-width:180px">` : `<span style="font-size:20px">${esc(t.name)}</span>`
  return `<!doctype html><html lang="${o.locale}"><body style="margin:0;background:#eef0f4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f4"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${LINE};border-radius:12px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;color:${INK}">
<tr><td style="padding:24px 28px;border-bottom:1px solid ${LINE}">${logo}</td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.55">
<h1 style="font-weight:normal;font-size:24px;margin:0 0 16px">${o.heading}</h1>
${o.body}
${o.cta ? `<p style="margin:24px 0 8px"><a href="${esc(o.cta.url)}" style="display:inline-block;background:${accent};color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-family:Manrope,Arial,sans-serif;font-size:15px">${o.cta.label}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid ${LINE};font-family:Manrope,Arial,sans-serif;font-size:12px;color:${SOFT}">${o.footer ?? esc([t.name, t.legal?.address].filter(Boolean).join(' · '))}</td></tr>
</table></td></tr></table></body></html>`
}

const quote = (s?: string | null) => (s ? `<p style="border-left:3px solid ${LINE};margin:16px 0;padding:4px 14px;color:${SOFT}">${esc(s).replace(/\n/g, '<br>')}</p>` : '')
const T = (v: Localized, l: Locale) => tx(v, l)

export interface Who {
  firstName?: string | null
  lastName?: string | null
  company?: string | null
}
const hello = (w: Who, l: Locale) => (w.firstName ? T({ en: `Hello ${esc(w.firstName)},`, bg: `Здравейте, ${esc(w.firstName)},` }, l) : T({ en: 'Hello,', bg: 'Здравейте,' }, l))
export const whoLabel = (w: Who) => [w.company, `${w.firstName ?? ''} ${w.lastName ?? ''}`.trim()].filter(Boolean).join(' · ') || 'Client'

/** Personal planning link sent by staff. */
export function linkEmail(catalog: Catalog, l: Locale, p: { who: Who; url: string; note?: string | null; expiresAt?: string | null }): Email {
  const name = catalog.tenant.name
  return {
    subject: T({ en: `Plan your event with ${name}`, bg: `Планирайте събитието си с ${name}` }, l),
    html: layout({
      catalog,
      locale: l,
      heading: hello(p.who, l),
      body: `<p>${T({ en: 'Here is your personal link to plan your event. Describe what you have in mind, choose the hall and the details, and you will receive a full offer straight away.', bg: 'Ето вашия личен линк за планиране на събитието. Опишете какво си представяте, изберете зала и детайли и ще получите пълна оферта веднага.' }, l)}</p>
${quote(p.note)}
${p.expiresAt ? `<p style="color:${SOFT};font-size:14px">${T({ en: 'The link is valid until', bg: 'Линкът е валиден до' }, l)} ${longDate(p.expiresAt, l)}.</p>` : ''}`,
      cta: { label: T({ en: 'Start planning', bg: 'Започнете' }, l), url: p.url },
    }),
  }
}

/** Sent to the client right after they accept an offer online. */
export function acceptedClientEmail(catalog: Catalog, l: Locale, p: { who: Who; version: number; total: string; date?: string | null; offerUrl: string }): Email {
  const name = catalog.tenant.name
  return {
    subject: T({ en: `We received your acceptance — ${name}`, bg: `Получихме вашето потвърждение — ${name}` }, l),
    html: layout({
      catalog,
      locale: l,
      heading: T({ en: 'Thank you!', bg: 'Благодарим ви!' }, l),
      body: `<p>${hello(p.who, l)}</p>
<p>${T({ en: `You accepted offer v${p.version} for ${p.total}${p.date ? ` for ${longDate(p.date, l)}` : ''}. The team will be in touch about the deposit; your event is confirmed once it arrives.`, bg: `Приехте оферта v${p.version} за ${p.total}${p.date ? ` за ${longDate(p.date, l)}` : ''}. Екипът ще се свърже с вас за депозита; събитието се потвърждава след получаването му.` }, l)}</p>`,
      cta: { label: T({ en: 'View your offer', bg: 'Вижте офертата' }, l), url: p.offerUrl },
    }),
  }
}

/** Sent to the client when the venue confirms the event. */
export function confirmedClientEmail(catalog: Catalog, l: Locale, p: { who: Who; date?: string | null; startTime?: string | null; endTime?: string | null; guests?: number | null; space?: string; offerUrl: string }): Email {
  const name = catalog.tenant.name
  const rows: [Localized, string][] = [
    [{ en: 'Date', bg: 'Дата' }, longDate(p.date, l)],
    [{ en: 'Time', bg: 'Час' }, [p.startTime, p.endTime].filter(Boolean).join('–')],
    [{ en: 'Guests', bg: 'Гости' }, p.guests ? String(p.guests) : ''],
    [{ en: 'Hall', bg: 'Зала' }, p.space ?? ''],
  ]
  return {
    subject: T({ en: `Your event is confirmed — ${name}`, bg: `Събитието ви е потвърдено — ${name}` }, l),
    html: layout({
      catalog,
      locale: l,
      heading: T({ en: 'Your event is confirmed', bg: 'Събитието ви е потвърдено' }, l),
      body: `<p>${hello(p.who, l)}</p>
<p>${T({ en: `We look forward to welcoming you at ${esc(name)}.`, bg: `Очакваме ви с удоволствие в ${esc(name)}.` }, l)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0;font-size:15px">${rows
        .filter(([, v]) => v)
        .map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:${SOFT}">${T(k, l)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`)
        .join('')}</table>`,
      cta: { label: T({ en: 'View the final offer', bg: 'Вижте окончателната оферта' }, l), url: p.offerUrl },
    }),
  }
}

/** Staff notice: the client answered an offer. Venue's language. */
export function responseStaffEmail(catalog: Catalog, l: Locale, p: { who: Who; action: 'accept' | 'changes'; name?: string; note?: string; version: number; total: string; date?: string | null; adminUrl: string }): Email {
  const who = whoLabel(p.who)
  const accept = p.action === 'accept'
  return {
    subject: accept
      ? T({ en: `Accepted: ${who} · ${p.date ?? ''} · ${p.total}`, bg: `Приета: ${who} · ${p.date ?? ''} · ${p.total}` }, l)
      : T({ en: `Changes requested: ${who} · ${p.date ?? ''}`, bg: `Искани промени: ${who} · ${p.date ?? ''}` }, l),
    html: layout({
      catalog,
      locale: l,
      heading: accept
        ? T({ en: `${esc(p.name ?? who)} accepted offer v${p.version}`, bg: `${esc(p.name ?? who)} прие оферта v${p.version}` }, l)
        : T({ en: `${esc(who)} asked for changes`, bg: `${esc(who)} иска промени` }, l),
      body: `<p>${accept ? T({ en: `Total ${p.total}. Confirm the event in FormJoe when the deposit arrives; that sends the kitchen and operations sheets.`, bg: `Общо ${p.total}. Потвърдете събитието във FormJoe след депозита; това изпраща листовете за кухнята и операциите.` }, l) : T({ en: `On offer v${p.version}:`, bg: `По оферта v${p.version}:` }, l)}</p>
${quote(p.note)}`,
      cta: { label: T({ en: 'Open in FormJoe', bg: 'Отвори във FormJoe' }, l), url: p.adminUrl },
      footer: 'FormJoe',
    }),
  }
}
