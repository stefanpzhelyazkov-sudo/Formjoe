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
import { feeMatches } from './domain/fees.ts'
import { canSubmit, mergeIntoEvent, selectionOf, type FlowState } from './domain/flow.ts'
import { renderKitchenSheet, renderOffer, renderOpsSheet, type DocContext } from './domain/documents.ts'
import { tx } from './domain/i18n.ts'
import { priceSelection, type OfferLine, type Totals } from './domain/pricing.ts'
import type { Catalog, Locale } from './domain/types.ts'
import { sendMail } from './email.ts'
import { acceptedClientEmail, confirmedClientEmail, linkEmail, longDate, responseStaffEmail, teamCard } from './domain/emails.ts'
import { HttpError } from './http.ts'
import { addMessages, appUrl, db, insertOffer, latestOffer, loadCatalog, saveFlow, tenantRow } from './store.ts'
import { noticeRule, recipientsFor, type NoticeKind } from './domain/notices.ts'
import { activity, upsertContact } from './crm-store.ts'
import { canRespond } from './domain/crm.ts'
import { diffLine, offerDiff, type DiffRow } from './domain/offer-diff.ts'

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
export async function submitInquiry(catalog: Catalog, inq: Row, clientNote?: string, invoicing?: Record<string, string>) {
  const flow = inq.flow as FlowState
  if (inq.status === 'submitted' || inq.status === 'confirmed') throw new HttpError(409, 'Already submitted.', 'already_submitted')
  const check = canSubmit(catalog, flow)
  if (!check.ok) throw new HttpError(422, `Cannot submit yet: ${check.reasons.join(', ')}`, 'not_ready')
  const parentId = flow.linkOptions?.parentInquiryId
  if (parentId && !inq.is_preview) {
    const merged = await addToEvent(catalog, inq, flow, parentId, clientNote)
    if (merged) return merged
  }
  const offer = priceSelection(catalog, selectionOf(flow))
  const next: FlowState = { ...flow, step: 'submitted', brief: flow.brief && clientNote ? { ...flow.brief, notes: [flow.brief.notes, clientNote].filter(Boolean).join('\n') } : flow.brief }
  // The client becomes a contact (and their company a company) in the venue's client book.
  const c = flow.contact
  const crm = inq.is_preview
    ? { contactId: null, companyId: null }
    : await upsertContact(inq.tenant_id, { firstName: c?.firstName ?? inq.first_name, lastName: c?.lastName ?? inq.last_name, email: c?.email ?? inq.email, phone: c?.phone ?? inq.phone, company: invoicing?.legalName || c?.company || inq.company, invoicing, ownerId: inq.assigned_to })
  const saved = await saveFlow(inq, next, {
    status: 'submitted',
    submitted_at: new Date().toISOString(),
    accepted_at: null,
    contact_id: inq.contact_id ?? crm.contactId,
    company_id: inq.company_id ?? crm.companyId,
    ...(invoicing && Object.keys(invoicing).length ? { client_invoicing: invoicing } : {}),
  })
  const row = await insertOffer(saved, offer, catalog)
  await addMessages(saved, [{ role: 'system', content: `offer v${row.version} submitted` }])
  await activity({ tenantId: saved.tenant_id, inquiryId: saved.id, contactId: saved.contact_id, kind: 'submitted', body: `Request submitted · offer v${row.version}` })
  if (!saved.is_preview) await emailOffer(catalog, saved, row)
  return { inquiry: saved, offer: row }
}

/**
 * A link sent to add to an existing event: the client's choices land on that event as a new offer
 * version (one event, one offer), and the link itself is closed and archived.
 */
async function addToEvent(catalog: Catalog, child: Row, flow: FlowState, parentId: string, clientNote?: string) {
  const { data: parent } = await db().from('inquiries').select('*').eq('id', parentId).eq('tenant_id', child.tenant_id).maybeSingle()
  const pflow = parent?.flow as FlowState | undefined
  if (!parent || !pflow?.selection) return null
  const purpose = flow.linkOptions?.purpose
  const selection = mergeIntoEvent(pflow.selection, flow.selection, purpose)
  const pnext: FlowState = { ...pflow, selection, brief: pflow.brief && clientNote ? { ...pflow.brief, notes: [pflow.brief.notes, clientNote].filter(Boolean).join('\n') } : pflow.brief }
  const offer = priceSelection(catalog, selectionOf(pnext))
  const now = new Date().toISOString()
  const saved = await saveFlow(parent, pnext, ['draft', 'in_progress'].includes(parent.status) ? { status: 'submitted', submitted_at: now } : {})
  const row = await insertOffer(saved, offer, catalog)
  const what = (purpose ?? []).map((p) => ({ hall: 'hall', fnb: 'food & drinks', services: 'services', rooms: 'accommodation' })[p as 'hall']).filter(Boolean).join(', ') || 'choices'
  await activity({ tenantId: saved.tenant_id, inquiryId: saved.id, contactId: saved.contact_id, kind: 'submitted', body: `Client added ${what} through a link · offer v${row.version}${clientNote ? ` · "${clientNote.slice(0, 200)}"` : ''}` })
  await saveFlow(child, { ...flow, step: 'submitted' }, { status: 'submitted', submitted_at: now, archived_at: now, link_options: { ...(child.link_options ?? {}), mergedInto: parent.id } })
  await emailOffer(catalog, saved, row)
  return { inquiry: saved, offer: row }
}

// ── Who gets what (Settings → Notifications, per venue) ──

async function teamEmails(tenantId: string): Promise<{ userId: string; email: string | null }[]> {
  const { data } = await db().from('tenant_members').select('user_id').eq('tenant_id', tenantId)
  return Promise.all((data ?? []).map(async (m: Row) => {
    try {
      const { data: u } = await db().auth.admin.getUserById(m.user_id)
      return { userId: m.user_id as string, email: u?.user?.email ?? null }
    } catch { return { userId: m.user_id as string, email: null } }
  }))
}

/** The team addresses for one kind of email, as the venue set them up. */
export async function noticeTo(tenantId: string, kind: NoticeKind, handlerId?: string | null): Promise<string[]> {
  const t = await tenantRow(tenantId)
  const rule = noticeRule(t.notifications, kind, { notify: t.notify_emails, kitchen: t.kitchen_emails, ops: t.ops_emails })
  if (!rule.on) return []
  const team = rule.everyone || rule.members.length || rule.handler ? await teamEmails(tenantId) : []
  return recipientsFor(rule, team, handlerId)
}

/** Where a client's reply goes: the person handling the request, else the venue's request inbox. */
async function clientReplyTo(tenantId: string, handlerId?: string | null): Promise<string | undefined> {
  if (handlerId) {
    try {
      const { data } = await db().auth.admin.getUserById(handlerId)
      if (data?.user?.email) return data.user.email
    } catch { /* fall back */ }
  }
  return (await noticeTo(tenantId, 'new_request'))[0]
}

/** Shown as the sender of client emails: "Kitchen59 via FormJoe". */
const viaFormJoe = (catalog: Catalog) => `${catalog.tenant.name} via FormJoe`

export async function emailOffer(catalog: Catalog, inq: Row, offer: Row) {
  const ctx = docContext(catalog, inq, offer)
  const html = renderOffer(ctx)
  const l = ctx.locale
  await sendMail({
    to: [inq.email],
    subject: tx({ en: `Your event offer — ${catalog.tenant.name}`, bg: `Вашата оферта — ${catalog.tenant.name}` }, l),
    html,
    fromName: viaFormJoe(catalog),
    replyTo: await clientReplyTo(inq.tenant_id, inq.assigned_to),
    idempotencyKey: `offer:${offer.id}:client`,
  })
  const who = [inq.company, `${inq.first_name ?? ''} ${inq.last_name ?? ''}`.trim()].filter(Boolean).join(' · ')
  const tl = catalog.tenant.defaultLocale
  const total = `${(offer.totals.gross / 100).toFixed(2)} ${catalog.tenant.currency}`
  const card = teamCard(tl, {
    heading: offer.version > 1
      ? tx({ en: `${esc(who)}: offer v${offer.version} sent`, bg: `${esc(who)}: изпратена оферта v${offer.version}` }, tl)
      : tx({ en: `New request from ${esc(who)}`, bg: `Ново запитване от ${esc(who)}` }, tl),
    lines: [[longDate(inq.event_date, tl), inq.guests ? tx({ en: `${inq.guests} guests`, bg: `${inq.guests} гости` }, tl) : ''].filter(Boolean).join(' · '), tx({ en: `Total <b>${esc(total)}</b>. The offer is below.`, bg: `Общо <b>${esc(total)}</b>. Офертата е по-долу.` }, tl)],
    cta: { label: tx({ en: 'Open the request', bg: 'Отвори запитването' }, tl), url: appUrl(`/app/inquiries/${inq.id}`) },
  })
  await sendMail({
    to: await noticeTo(inq.tenant_id, 'new_request', inq.assigned_to),
    subject: `${offer.version > 1 ? `Offer v${offer.version}` : 'New request'}: ${who} · ${inq.event_date} · ${inq.guests} pax · ${total}`,
    html: card + renderOffer(docContext(catalog, inq, offer, tl)),
    fromName: 'FormJoe',
    replyTo: inq.email,
    idempotencyKey: `offer:${offer.id}:venue`,
  })
}

async function sendSheets(catalog: Catalog, inq: Row, offer: Row, update: boolean) {
  const ctx = docContext(catalog, inq, offer, catalog.tenant.defaultLocale)
  const prefix = update ? `UPDATED v${offer.version} · ` : ''
  const label = `${inq.company || `${inq.first_name ?? ''} ${inq.last_name ?? ''}`.trim()} · ${inq.event_date}`
  await sendMail({ to: await noticeTo(inq.tenant_id, 'function_sheet', inq.assigned_to), subject: `${prefix}Kitchen sheet: ${label}`, html: renderKitchenSheet(ctx), fromName: `${catalog.tenant.name} · FormJoe`, idempotencyKey: `sheet:${offer.id}:kitchen` })
  await sendMail({ to: await noticeTo(inq.tenant_id, 'ops_sheet', inq.assigned_to), subject: `${prefix}Ops checklist: ${label}`, html: renderOpsSheet(ctx), fromName: `${catalog.tenant.name} · FormJoe`, idempotencyKey: `sheet:${offer.id}:ops` })
}

export async function setStatus(inquiryId: string, action: 'confirm' | 'decline' | 'payment_pending' | 'deposit_received' | 'final_paid' | 'reopen', opts: { lostReason?: string; by?: string } = {}) {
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
      patch.lost_reason = opts.lostReason?.slice(0, 300) || null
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
  if (patch.status === 'confirmed' && offer) {
    await sendSheets(catalog, updated, offer, false)
    if (!updated.is_preview) {
      const l = (updated.locale as Locale) || catalog.tenant.defaultLocale
      const space = catalog.spaces.find((x) => x.id === (updated.flow as FlowState)?.selection?.spaceId)
      await sendMail({
        to: [updated.email],
        ...confirmedClientEmail(catalog, l, { who: { firstName: updated.first_name }, date: updated.event_date, startTime: updated.start_time, endTime: updated.end_time, guests: updated.guests, space: space ? tx(space.name, l) : undefined, offerUrl: appUrl(`/${catalog.tenant.slug}/o/${updated.token}`) }),
        fromName: viaFormJoe(catalog),
        replyTo: await clientReplyTo(inq.tenant_id, updated.assigned_to),
        idempotencyKey: `confirmed:${updated.id}:${offer.id}`,
      })
    }
  }
  const LABEL = { confirm: 'Confirmed', decline: `Marked lost${opts.lostReason ? `: ${opts.lostReason}` : ''}`, payment_pending: 'Waiting for payment', deposit_received: 'Deposit received, confirmed', final_paid: 'Final payment received', reopen: 'Reopened for changes' }
  await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'status', body: LABEL[action], createdBy: opts.by })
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

/**
 * The team adds a fee to one event or waives an automatic one there. If the client already has
 * an offer, a new version is made; the client is not emailed automatically.
 */
export async function setEventFee(catalog: Catalog, inq: Row, feeId: string, on: boolean, by?: string) {
  const fee = (catalog.fees ?? []).find((x) => x.id === feeId)
  if (!fee) throw new HttpError(404, 'Unknown fee.', 'not_found')
  const flow = inq.flow as FlowState
  const sel = flow.selection
  let added = (sel.fees?.added ?? []).filter((id) => id !== feeId)
  let waived = (sel.fees?.waived ?? []).filter((id) => id !== feeId)
  // An automatic fee that applies here is waived when switched off; anything else is added by hand.
  const ctx = { date: sel.date, startTime: sel.startTime, endTime: sel.endTime, guests: sel.guests, spaceId: sel.spaceId, eventTypeId: sel.eventTypeId }
  const automatic = fee.auto && feeMatches(catalog, fee, ctx)
  if (on && !automatic) added = [...added, feeId]
  if (!on && automatic) waived = [...waived, feeId]
  const next: FlowState = { ...flow, selection: { ...sel, fees: { added, waived } } }
  const saved = await saveFlow(inq, next)
  const name = fee.name.en ?? Object.values(fee.name)[0] ?? 'Fee'
  await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'note', body: `${on ? 'Fee added' : automatic ? 'Fee waived' : 'Fee removed'}: ${name}`, createdBy: by })
  let offer: Row | null = null
  if (['submitted', 'payment_pending', 'confirmed'].includes(saved.status)) offer = await reissueConfirmed(catalog, saved)
  return { inquiry: saved, offer }
}

export async function sendClientLink(inq: Row, catalog: Catalog) {
  const url = appUrl(`/${catalog.tenant.slug}/i/${inq.token}`)
  const l = (inq.locale as Locale) || catalog.tenant.defaultLocale
  const mail = linkEmail(catalog, l, { who: { firstName: inq.first_name }, url, note: (inq.link_options as { note?: string } | null)?.note, expiresAt: inq.expires_at })
  await sendMail({
    to: [inq.email],
    ...mail,
    fromName: viaFormJoe(catalog),
    replyTo: await clientReplyTo(inq.tenant_id, inq.assigned_to),
    idempotencyKey: `link:${inq.id}:${Date.now() >> 16}`,
  })
  await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'link_sent', body: `Link emailed to ${inq.email}` })
  return url
}

/**
 * The client answers the latest offer: accept it, ask for changes in words, or reopen the
 * request to change it themselves. Each answer is on the timeline and emailed to the venue.
 */
export async function respondToOffer(catalog: Catalog, inq: Row, offer: Row, action: 'accept' | 'changes' | 'edit', p: { name?: string; note?: string }) {
  const now = new Date().toISOString()
  if (action === 'edit') {
    if (inq.status !== 'submitted' || inq.accepted_at) throw new HttpError(409, 'This offer can no longer be changed online. Please contact the venue.', 'locked')
    await db().from('offers').update({ status: 'changes_requested', responded_at: now, client_response: { note: 'Client is changing their selection online.' } }).eq('id', offer.id)
    await setStatus(inq.id, 'reopen')
    await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'changes_requested', body: `Client reopened offer v${offer.version} to change it` })
    return { ok: true, url: appUrl(`/${catalog.tenant.slug}/i/${inq.token}`) }
  }
  if (!canRespond(offer as never, now) || !['submitted', 'payment_pending'].includes(inq.status)) throw new HttpError(409, 'This offer can no longer be answered online. Please contact the venue.', 'closed')
  if (action === 'accept' && !p.name?.trim()) throw new HttpError(400, 'Please type your name to accept.', 'name_required')
  if (action === 'changes' && !p.note?.trim()) throw new HttpError(400, 'Please tell us what to change.', 'note_required')
  const response = { name: p.name?.trim(), note: p.note?.trim() || undefined, at: now }
  await db().from('offers').update({ status: action === 'accept' ? 'accepted' : 'changes_requested', responded_at: now, client_response: response }).eq('id', offer.id)
  if (action === 'accept') await db().from('inquiries').update({ accepted_at: now }).eq('id', inq.id)
  await activity({
    tenantId: inq.tenant_id,
    inquiryId: inq.id,
    contactId: inq.contact_id,
    kind: action === 'accept' ? 'offer_accepted' : 'changes_requested',
    body: action === 'accept' ? `${response.name} accepted offer v${offer.version}${response.note ? `: ${response.note}` : ''}` : `Changes requested on v${offer.version}: ${response.note}`,
  })
  if (!inq.is_preview) {
    const who = { firstName: inq.first_name, lastName: inq.last_name, company: inq.company }
    const total = `${(offer.totals.gross / 100).toFixed(2)} ${catalog.tenant.currency}`
    const staffMail = responseStaffEmail(catalog, catalog.tenant.defaultLocale, { who, action, name: response.name, note: response.note, version: offer.version, total, date: inq.event_date, adminUrl: appUrl(`/app/inquiries/${inq.id}`) })
    await sendMail({
      to: await noticeTo(inq.tenant_id, 'client_response', inq.assigned_to),
      ...staffMail,
      fromName: 'FormJoe',
      replyTo: inq.email,
      idempotencyKey: `offer:${offer.id}:${action}`,
    })
    if (action === 'accept') {
      const l = (inq.locale as Locale) || catalog.tenant.defaultLocale
      await sendMail({
        to: [inq.email],
        ...acceptedClientEmail(catalog, l, { who, version: offer.version, total, date: inq.event_date, offerUrl: appUrl(`/${catalog.tenant.slug}/o/${inq.token}`) }),
        fromName: viaFormJoe(catalog),
        replyTo: await clientReplyTo(inq.tenant_id, inq.assigned_to),
        idempotencyKey: `offer:${offer.id}:accept:client`,
      })
    }
  }
  return { ok: true, offerStatus: action === 'accept' ? 'accepted' : 'changes_requested' }
}


/** What a client may change in a request: the event and their choices, never the venue's fees. */
const CHANGEABLE = ['date', 'startTime', 'endTime', 'guests', 'spaceId', 'setupStyleId', 'menus', 'items', 'extras', 'packageId', 'rooms', 'eventTypeId'] as const

/**
 * After sending, the client can't edit the offer: they request a change. Either in words, or by
 * adjusting a copy of their selection; the team gets the difference and the proposed offer, and
 * approves it as a new version or answers them.
 */
export async function requestChange(catalog: Catalog, inq: Row, offer: Row, p: { note?: string; selection?: Record<string, unknown> }) {
  if (!['submitted', 'payment_pending'].includes(inq.status) || inq.accepted_at) throw new HttpError(409, 'This offer can no longer be changed online. Please contact the venue.', 'locked')
  const flow = inq.flow as FlowState
  const note = p.note?.trim() || undefined
  let proposal: { selection: FlowState['selection']; lines: OfferLine[]; totals: Totals } | undefined
  let diff: DiffRow[] = []
  if (p.selection && typeof p.selection === 'object') {
    const picked = Object.fromEntries(CHANGEABLE.filter((k) => k in p.selection!).map((k) => [k, p.selection![k]]))
    const selection = { ...flow.selection, ...picked, fees: flow.selection.fees } as FlowState['selection']
    const priced = priceSelection(catalog, selectionOf({ ...flow, selection }))
    diff = offerDiff(offer.lines as OfferLine[], priced.lines)
    if (diff.length) proposal = { selection, lines: priced.lines, totals: priced.totals }
  }
  if (!proposal && !note) throw new HttpError(400, 'Change something, or tell us what to change.', 'nothing_changed')
  const now = new Date().toISOString()
  const response = { note, at: now, ...(proposal ? { proposal, diff } : {}) }
  await db().from('offers').update({ status: 'changes_requested', responded_at: now, client_response: response }).eq('id', offer.id)
  const cur = catalog.tenant.currency
  const fmt = (c: number) => `${(c / 100).toFixed(2)} ${cur}`
  const en = (l: Record<string, string | undefined>) => l.en ?? Object.values(l)[0] ?? ''
  const summary = diff.map((r) => diffLine(r, fmt, en))
  await activity({
    tenantId: inq.tenant_id,
    inquiryId: inq.id,
    contactId: inq.contact_id,
    kind: 'changes_requested',
    body: [`Change requested on v${offer.version}`, proposal ? `new total ${fmt(proposal.totals.gross)} (was ${fmt(offer.totals.gross)})` : '', note ? `"${note.slice(0, 300)}"` : '', ...summary.slice(0, 8)].filter(Boolean).join(' · '),
  })
  if (!inq.is_preview) {
    const who = [inq.company, `${inq.first_name ?? ''} ${inq.last_name ?? ''}`.trim()].filter(Boolean).join(' · ')
    const tl = catalog.tenant.defaultLocale
    const header = teamCard(tl, {
      heading: tx({ en: `${esc(who)} asked for a change`, bg: `${esc(who)} иска промяна` }, tl),
      lines: [
        tx({ en: `On offer v${offer.version}${inq.event_date ? ` for ${longDate(inq.event_date, tl)}` : ''}.`, bg: `По оферта v${offer.version}${inq.event_date ? ` за ${longDate(inq.event_date, tl)}` : '.'}` }, tl),
        ...(note ? [`<span style="display:block;border-left:3px solid #2f6bff;padding:2px 0 2px 10px">${esc(note)}</span>`] : []),
        ...(summary.length ? [`<span style="display:block">${summary.map((x) => esc(x)).join('<br>')}</span>`] : []),
        ...(proposal ? [tx({ en: `Total ${esc(fmt(offer.totals.gross))} → <b>${esc(fmt(proposal.totals.gross))}</b>. The proposed offer is below.`, bg: `Общо ${esc(fmt(offer.totals.gross))} → <b>${esc(fmt(proposal.totals.gross))}</b>. Предложената оферта е по-долу.` }, tl)] : []),
      ],
      cta: { label: tx({ en: 'Review the change', bg: 'Прегледай промяната' }, tl), url: appUrl(`/app/inquiries/${inq.id}`) },
    })
    const proposed = proposal ? renderOffer(docContext(catalog, proposedInquiry(inq, proposal.selection), { version: offer.version + 1, lines: proposal.lines, totals: proposal.totals }, catalog.tenant.defaultLocale)) : ''
    await sendMail({
      to: await noticeTo(inq.tenant_id, 'change_request', inq.assigned_to),
      subject: `Change requested: ${who} · v${offer.version}${proposal ? ` → ${fmt(proposal.totals.gross)}` : ''}`,
      html: header + proposed,
      fromName: 'FormJoe',
      replyTo: inq.email,
      idempotencyKey: `offer:${offer.id}:change:${now}`,
    })
  }
  return { ok: true, offerStatus: 'changes_requested' }
}

/** The inquiry as it would be with the client's proposed selection (for the proposed offer document). */
export function proposedInquiry(inq: Row, selection: FlowState['selection']): Row {
  return { ...inq, event_date: selection.date, start_time: selection.startTime, end_time: selection.endTime, guests: selection.guests, flow: { ...(inq.flow ?? {}), selection } }
}

/** The team approves the client's requested change: it becomes the next offer version and is sent. */
export async function approveChange(catalog: Catalog, inq: Row, by?: string) {
  const offer = await latestOffer(inq.id)
  const proposal = offer?.client_response?.proposal as { selection: FlowState['selection'] } | undefined
  if (!offer || offer.status !== 'changes_requested' || !proposal) throw new HttpError(409, 'There is no change to approve.', 'no_change')
  const flow = inq.flow as FlowState
  const next: FlowState = { ...flow, selection: { ...proposal.selection, fees: flow.selection.fees } }
  const saved = await saveFlow(inq, next)
  const row = await insertOffer(saved, priceSelection(catalog, selectionOf(next)), catalog, by ?? 'staff')
  await db().from('offers').update({ client_response: { ...offer.client_response, handled: { at: new Date().toISOString(), by, outcome: 'approved', version: row.version } } }).eq('id', offer.id)
  await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'note', body: `Change approved · offer v${row.version} sent to the client`, createdBy: by })
  if (!saved.is_preview) await emailOffer(catalog, saved, row)
  return row
}

/** The team answered the client another way (phone, email): the request is marked as handled. */
export async function closeChange(inq: Row, by?: string) {
  const offer = await latestOffer(inq.id)
  if (!offer?.client_response) return { ok: true }
  await db().from('offers').update({ client_response: { ...offer.client_response, handled: { at: new Date().toISOString(), by, outcome: 'answered' } } }).eq('id', offer.id)
  await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'note', body: 'Change request answered directly', createdBy: by })
  return { ok: true }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
