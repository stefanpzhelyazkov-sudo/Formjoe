/**
 * Business workflows shared by the public flow, the staff app, the REST API and MCP.
 *
 * Status model (agreed with the venue):
 *   draft → in_progress → submitted → (payment_pending) → confirmed | declined
 *  - Submitting freezes an immutable, versioned offer and emails client + venue.
 *  - Confirming (manual, or "deposit received") sends the kitchen and ops sheets.
 *  - Edits after confirmation create a new offer version and re-send the sheets,
 *    marked as an update.
 */
import { canSubmit, selectionOf, type FlowState } from './domain/flow.ts'
import { renderKitchenSheet, renderOffer, renderOpsSheet, type DocContext } from './domain/documents.ts'
import { tx } from './domain/i18n.ts'
import { priceSelection, type OfferLine, type Totals } from './domain/pricing.ts'
import type { Catalog, Locale } from './domain/types.ts'
import { sendMail } from './email.ts'
import { HttpError } from './http.ts'
import { addMessages, appUrl, db, insertOffer, latestOffer, loadCatalog, saveFlow, tenantRow } from './store.ts'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export function offerUrl(tenantSlug: string, token: string) {
  return appUrl(`/${tenantSlug}/o/${token}`)
}

export function docContext(catalog: Catalog, inq: Row, offer: Row | { version: number; lines: OfferLine[]; totals: Totals }, locale?: Locale): DocContext {
  const flow = (inq.flow ?? {}) as Partial<FlowState>
  return {
    catalog,
    locale: locale ?? ((inq.locale as Locale) || catalog.tenant.defaultLocale),
    version: offer.version,
    lines: offer.lines,
    totals: offer.totals,
    offerUrl: offerUrl(catalog.tenant.slug, inq.token),
    inquiry: {
      token: inq.token,
      firstName: inq.first_name,
      lastName: inq.last_name,
      company: inq.company,
      email: inq.email,
      phone: inq.phone,
      date: inq.event_date,
      startTime: inq.start_time,
      endTime: inq.end_time,
      guests: inq.guests,
      eventTypeId: inq.event_type_id,
      spaceId: flow.selection?.spaceId,
      setupStyleId: flow.selection?.setupStyleId,
      notes: [flow.brief?.notes, inq.staff_notes].filter(Boolean).join('\n') || undefined,
    },
  }
}

/** Client submits: validate, freeze offer v(n), email client + venue once. */
export async function submitInquiry(catalog: Catalog, inq: Row, clientNote?: string) {
  const flow = inq.flow as FlowState
  if (inq.status === 'submitted' || inq.status === 'confirmed') throw new HttpError(409, 'Already submitted.', 'already_submitted')
  const check = canSubmit(catalog, flow)
  if (!check.ok) throw new HttpError(422, `Cannot submit yet: ${check.reasons.join(', ')}`, 'not_ready')
  const offer = priceSelection(catalog, selectionOf(flow))
  const next: FlowState = { ...flow, step: 'submitted', brief: flow.brief && clientNote ? { ...flow.brief, notes: [flow.brief.notes, clientNote].filter(Boolean).join('\n') } : flow.brief }
  const saved = await saveFlow(inq, next, { status: 'submitted', submitted_at: new Date().toISOString() })
  const row = await insertOffer(saved, offer, catalog)
  await addMessages(saved, [{ role: 'system', content: `offer v${row.version} submitted` }])
  if (!saved.is_preview) await emailOffer(catalog, saved, row)
  return { inquiry: saved, offer: row }
}

export async function emailOffer(catalog: Catalog, inq: Row, offer: Row) {
  const t = await tenantRow(inq.tenant_id)
  const ctx = docContext(catalog, inq, offer)
  const html = renderOffer(ctx)
  const l = ctx.locale
  await sendMail({
    to: [inq.email],
    subject: tx({ en: `Your event offer — ${catalog.tenant.name}`, bg: `Вашата оферта — ${catalog.tenant.name}` }, l),
    html,
    replyTo: t.notify_emails?.[0],
    idempotencyKey: `offer:${offer.id}:client`,
  })
  const who = [inq.company, `${inq.first_name ?? ''} ${inq.last_name ?? ''}`.trim()].filter(Boolean).join(' · ')
  await sendMail({
    to: t.notify_emails ?? [],
    subject: `New offer: ${who} · ${inq.event_date} · ${inq.guests} pax · ${(offer.totals.gross / 100).toFixed(2)} ${catalog.tenant.currency}`,
    html: renderOffer(docContext(catalog, inq, offer, catalog.tenant.defaultLocale)),
    replyTo: inq.email,
    idempotencyKey: `offer:${offer.id}:venue`,
  })
}

async function sendSheets(catalog: Catalog, inq: Row, offer: Row, update: boolean) {
  const t = await tenantRow(inq.tenant_id)
  const ctx = docContext(catalog, inq, offer, catalog.tenant.defaultLocale)
  const prefix = update ? `UPDATED v${offer.version} · ` : ''
  const label = `${inq.company || `${inq.first_name ?? ''} ${inq.last_name ?? ''}`.trim()} · ${inq.event_date}`
  await sendMail({ to: t.kitchen_emails ?? [], subject: `${prefix}Kitchen sheet: ${label}`, html: renderKitchenSheet(ctx), idempotencyKey: `sheet:${offer.id}:kitchen` })
  await sendMail({ to: t.ops_emails ?? [], subject: `${prefix}Ops checklist: ${label}`, html: renderOpsSheet(ctx), idempotencyKey: `sheet:${offer.id}:ops` })
}

export async function setStatus(inquiryId: string, action: 'confirm' | 'decline' | 'payment_pending' | 'deposit_received' | 'final_paid' | 'reopen') {
  const { data: inq } = await db().from('inquiries').select('*').eq('id', inquiryId).single()
  if (!inq) throw new HttpError(404, 'Inquiry not found.', 'not_found')
  const catalog = await loadCatalog({ id: inq.tenant_id })
  const now = new Date().toISOString()
  const offer = await latestOffer(inq.id)
  const patch: Row = {}
  switch (action) {
    case 'payment_pending':
      if (inq.status !== 'submitted') throw new HttpError(409, 'Only submitted offers can await payment.', 'bad_status')
      patch.status = 'payment_pending'
      break
    case 'deposit_received':
      patch.deposit_paid_at = now
    // falls through: a deposit confirms the event
    case 'confirm':
      if (!offer) throw new HttpError(409, 'No offer to confirm.', 'no_offer')
      if (inq.status !== 'confirmed') {
        patch.status = 'confirmed'
        patch.confirmed_at = now
      }
      break
    case 'final_paid':
      patch.final_paid_at = now
      break
    case 'decline':
      patch.status = 'declined'
      break
    case 'reopen': {
      // Lets staff or the client change a submitted offer; a confirmed one re-sends sheets on re-submit.
      const flow = { ...(inq.flow as FlowState), step: 'review' as const }
      patch.flow = flow
      patch.status = 'in_progress'
      break
    }
  }
  const { data: updated, error } = await db().from('inquiries').update(patch).eq('id', inq.id).select('*').single()
  if (error) throw error
  if (patch.status === 'confirmed' && offer) await sendSheets(catalog, updated, offer, false)
  return updated
}

/** Staff edited a confirmed event: new version, sheets re-sent as an update. */
export async function reissueConfirmed(catalog: Catalog, inq: Row) {
  const flow = inq.flow as FlowState
  const offer = priceSelection(catalog, selectionOf(flow))
  const row = await insertOffer(inq, offer, catalog, 'staff')
  if (inq.status === 'confirmed') await sendSheets(catalog, inq, row, true)
  return row
}

export async function sendClientLink(inq: Row, catalog: Catalog) {
  const t = await tenantRow(inq.tenant_id)
  const url = appUrl(`/${catalog.tenant.slug}/i/${inq.token}`)
  const l = (inq.locale as Locale) || catalog.tenant.defaultLocale
  await sendMail({
    to: [inq.email],
    subject: tx({ en: `Plan your event with ${catalog.tenant.name}`, bg: `Планирайте събитието си с ${catalog.tenant.name}` }, l),
    html: `<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;padding:24px;color:#2b2621">
<p style="font-size:18px">${tx({ en: `Hello ${inq.first_name ?? ''},`, bg: `Здравейте, ${inq.first_name ?? ''},` }, l)}</p>
<p>${tx({ en: 'Here is your personal link to plan your event and receive an instant offer.', bg: 'Ето вашия личен линк, за да планирате събитието си и да получите оферта веднага.' }, l)}</p>
<p><a href="${url}" style="display:inline-block;background:#2b2621;color:#fffdf9;padding:12px 18px;border-radius:6px;text-decoration:none">${tx({ en: 'Start planning', bg: 'Започнете' }, l)}</a></p></div>`,
    replyTo: t.notify_emails?.[0],
    idempotencyKey: `link:${inq.id}:${Date.now() >> 16}`,
  })
  return url
}
