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
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${LINE};border-radius:12px;font-family:'Literata',Georgia,'Times New Roman',serif;color:${INK}">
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

/** Staff notice: the client answered an offer. FormJoe's team look, venue's language. */
export function responseStaffEmail(catalog: Catalog, l: Locale, p: { who: Who; action: 'accept' | 'changes'; name?: string; note?: string; version: number; total: string; date?: string | null; adminUrl: string }): Email {
  const who = whoLabel(p.who)
  const accept = p.action === 'accept'
  const when = p.date ? longDate(p.date, l) : ''
  return {
    subject: accept
      ? T({ en: `Accepted: ${who} · ${p.date ?? ''} · ${p.total}`, bg: `Приета: ${who} · ${p.date ?? ''} · ${p.total}` }, l)
      : T({ en: `Changes requested: ${who} · ${p.date ?? ''}`, bg: `Искани промени: ${who} · ${p.date ?? ''}` }, l),
    html: formjoeLayout({
      locale: l,
      preheader: accept ? T({ en: `${p.name ?? who} accepted offer v${p.version}.`, bg: `${p.name ?? who} прие оферта v${p.version}.` }, l) : T({ en: `${who} asked for changes to offer v${p.version}.`, bg: `${who} иска промени по оферта v${p.version}.` }, l),
      heading: accept
        ? T({ en: `${esc(p.name ?? who)} accepted the offer.`, bg: `${esc(p.name ?? who)} прие офертата.` }, l)
        : T({ en: `${esc(who)} asked for changes.`, bg: `${esc(who)} иска промени.` }, l),
      body: `<p style="margin:0 0 12px">${[T({ en: `Offer v${p.version}`, bg: `Оферта v${p.version}` }, l), when, p.total].filter(Boolean).map(esc).join(' · ')}</p>
${p.note ? `<p style="margin:0 0 12px;border-left:3px solid #2f6bff;padding:2px 0 2px 10px">${esc(p.note)}</p>` : ''}
<p style="margin:0">${accept ? T({ en: 'Confirm the event once the deposit is in. That sends the function sheet and the operations checklist.', bg: 'Потвърдете събитието, когато депозитът пристигне. Това изпраща листа за кухнята и чеклиста за операциите.' }, l) : T({ en: 'Answer them or send a new version from the request.', bg: 'Отговорете или изпратете нова версия от запитването.' }, l)}</p>`,
      cta: { label: T({ en: 'Open the request', bg: 'Отвори запитването' }, l), url: p.adminUrl },
      footer: T({ en: 'You get this because of your Notifications settings in FormJoe.', bg: 'Получавате това заради настройките за известия във FormJoe.' }, l),
    }),
  }
}

/**
 * A team notice card in FormJoe's look, placed above a document (offer, proposed offer)
 * in the same email. A fragment, not a whole page.
 */
export function teamCard(l: Locale, o: { heading: string; lines: string[]; cta: { label: string; url: string } }): string {
  const sans = "Manrope,'Segoe UI',Arial,sans-serif"
  const serif = "'Literata',Georgia,'Times New Roman',serif"
  return `<div style="background:#eef0f4;padding:20px 12px;font-family:${sans}"><div style="max-width:560px;margin:0 auto">
<div style="padding:0 4px 12px"><span style="font-family:${serif};font-weight:600;font-size:20px;color:${INK}">form<i>joe</i></span><span style="display:inline-block;width:7px;height:7px;border-radius:50% 50% 50% 0;background:#2f6bff;margin-left:2px"></span></div>
<div style="background:#ffffff;border:1px solid ${LINE};border-radius:14px;padding:22px 22px;font-size:15px;line-height:1.55;color:${INK}">
<div style="font-family:${serif};font-weight:600;font-size:21px;line-height:1.25;margin:0 0 10px">${o.heading}</div>
${o.lines.filter(Boolean).map((x) => `<p style="margin:0 0 8px">${x}</p>`).join('')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 0"><tr><td style="background:#2f6bff;border:2px solid ${INK};border-radius:10px"><a href="${esc(o.cta.url)}" style="display:inline-block;padding:10px 18px;font-weight:700;font-size:14px;color:#ffffff;text-decoration:none">${o.cta.label}</a></td></tr></table>
</div>
<p style="margin:10px 4px 0;font-size:12px;color:${SOFT}">${T({ en: 'You get this because of your Notifications settings in FormJoe.', bg: 'Получавате това заради настройките за известия във FormJoe.' }, l)}</p>
</div></div>`
}

/**
 * FormJoe's own layout, for emails from FormJoe to a venue's team (invites). Mist page, white card,
 * the wordmark with its azure full stop, azure main button with an ink outline. No venue branding.
 */
export function formjoeLayout(o: { locale: Locale; preheader: string; heading: string; body: string; cta: { label: string; url: string }; footer: string }): string {
  const AZURE = '#2f6bff'
  const MIST = '#eef0f4'
  const serif = "'Literata',Georgia,'Times New Roman',serif"
  const sans = "Manrope,'Segoe UI',Arial,sans-serif"
  const mark = `<span style="font-family:${serif};font-weight:600;font-size:26px;color:${INK};letter-spacing:-0.01em">form<i>joe</i></span><span style="display:inline-block;width:9px;height:9px;border-radius:50% 50% 50% 0;background:${AZURE};margin-left:2px"></span>`
  return `<!doctype html><html lang="${o.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:${MIST}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${MIST}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="padding:0 4px 18px">${mark}</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${LINE};border-radius:14px;padding:32px 28px;font-family:${sans};font-size:16px;line-height:1.6;color:${INK}">
<h1 style="font-family:${serif};font-weight:600;font-size:26px;line-height:1.2;margin:0 0 14px;color:${INK}">${o.heading}</h1>
${o.body}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 6px"><tr><td style="background:${AZURE};border:2px solid ${INK};border-radius:10px">
<a href="${esc(o.cta.url)}" style="display:inline-block;padding:12px 22px;font-family:${sans};font-weight:700;font-size:15px;color:#ffffff;text-decoration:none">${o.cta.label}</a>
</td></tr></table>
<p style="margin:14px 0 0;font-size:13px;color:${SOFT}">${T({ en: 'Button not working? Paste this into your browser:', bg: 'Бутонът не работи? Поставете това в браузъра:' }, o.locale)}<br><a href="${esc(o.cta.url)}" style="color:#2456d6;word-break:break-all">${esc(o.cta.url)}</a></p>
</td></tr>
<tr><td style="padding:18px 4px 0;font-family:${sans};font-size:12px;line-height:1.5;color:${SOFT}">${o.footer}</td></tr>
</table></td></tr></table></body></html>`
}

/** Invitation to join a venue's team on FormJoe. Short, plain, in Joe's voice: what it is, what you can do, one button. */
export function inviteEmail(l: Locale, p: { venue: string; invitedBy?: string | null; email: string; role: 'editor' | 'sales'; url: string; expiresAt: string }): Email {
  const who = p.invitedBy ? esc(p.invitedBy) : T({ en: 'Your team', bg: 'Вашият екип' }, l)
  const venue = esc(p.venue)
  const can = p.role === 'editor'
    ? T({ en: 'You can set up the venue: halls, menus, prices, terms and rules. You can also answer requests and send offers.', bg: 'Можете да настройвате мястото: зали, менюта, цени, условия и правила. Можете и да отговаряте на запитвания и да изпращате оферти.' }, l)
    : T({ en: 'You can answer requests, send clients their links and offers, and confirm events. The setup stays with the editors.', bg: 'Можете да отговаряте на запитвания, да изпращате на клиентите линкове и оферти и да потвърждавате събития. Настройките остават при редакторите.' }, l)
  const level = p.role === 'editor' ? T({ en: 'Editor', bg: 'Редактор' }, l) : T({ en: 'Sales', bg: 'Продажби' }, l)
  return {
    subject: T({ en: `Join ${p.venue} on FormJoe`, bg: `Присъединете се към ${p.venue} във FormJoe` }, l),
    html: formjoeLayout({
      locale: l,
      preheader: T({ en: `${p.invitedBy ?? 'Your team'} invited you to ${p.venue}. One click and you're in.`, bg: `${p.invitedBy ?? 'Вашият екип'} ви кани в ${p.venue}. Едно кликване и сте вътре.` }, l),
      heading: T({ en: `Join the ${venue} team.`, bg: `Присъединете се към екипа на ${venue}.` }, l),
      body: `<p style="margin:0 0 12px">${T({ en: `${who} invited you to ${venue} on FormJoe. It's where your event offers get built: clients choose, Joe prices it, you confirm.`, bg: `${who} ви кани в екипа на ${venue} във FormJoe. Тук се правят офертите за събития: клиентите избират, Джо смята цената, вие потвърждавате.` }, l)}</p>
<p style="margin:0 0 12px"><span style="display:inline-block;background:#ffc2d1;border:1px solid ${INK};border-radius:999px;padding:2px 10px;font-size:13px;font-weight:700">${level}</span></p>
<p style="margin:0">${can}</p>`,
      cta: { label: T({ en: 'Join the team', bg: 'Влезте в екипа' }, l), url: p.url },
      footer: T({
        en: `Sign in with <b>${esc(p.email)}</b>, with Google or a password. The invite works for that address only and is valid until ${longDate(p.expiresAt, l)}.<br>Not expecting this? Ignore it and nothing happens.`,
        bg: `Влезте с <b>${esc(p.email)}</b> чрез Google или с парола. Поканата важи само за този адрес и е валидна до ${longDate(p.expiresAt, l)}<br>Не очаквахте това? Просто го игнорирайте.`,
      }, l),
    }),
  }
}
