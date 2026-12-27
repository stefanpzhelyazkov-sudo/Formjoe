/**
 * Public client flow API (no auth; access is by tenant slug or unguessable inquiry token).
 *   GET  /public/invite/{token}              → { valid, venue, email, role, invitedBy } (invite preview)
 *   POST /public/waitlist                    { email, phone?, name?, venueName?, venueType?, chainSize?, country?, city? } → keep a visitor's details until launch
 *   GET  /public/venue/:slug                 venue profile + bookable catalog
 *   POST /public/venue/:slug/start           start a new inquiry → { token }
 *   GET  /public/inquiry/:token              resume: flow state, transcript, quote
 *   POST /public/inquiry/:token/turn         { action } | { message } → new state + messages
 *   POST /public/inquiry/:token/submit       { note? } → freeze offer, email client + venue
 *   GET  /public/offer/:token                offer HTML (latest version) for view / print / PDF, marks it viewed
 *   POST /public/offer/:token/accept         { name, note? } → client accepts the latest offer
 *   POST /public/offer/:token/changes        { note } → client asks for changes
 *   POST /public/offer/:token/edit           → reopen the request so the client can change it themselves
 *
 * A staff link can expire, be revoked or archived: opening it then answers 410 with the reason.
 */
import { runTurn } from '../_shared/concierge.ts'
import { initialState, linkGreeting, quote, startAtTask, type FlowAction, type FlowState, type Step } from '../_shared/domain/flow.ts'
import { tx } from '../_shared/domain/i18n.ts'
import { renderOffer } from '../_shared/domain/documents.ts'
import type { Catalog, Locale } from '../_shared/domain/types.ts'
import { body, HttpError, json, segments, wrap } from '../_shared/http.ts'
import { addMessages, db, latestOffer, loadCatalog, loadInquiryByToken, loadMessages, saveFlow } from '../_shared/store.ts'
import { docContext, requestChange, respondToOffer, submitInquiry } from '../_shared/workflows.ts'
import { canRespond, linkUsable, offerState } from '../_shared/domain/crm.ts'
import { activity } from '../_shared/crm-store.ts'
import { readWaitlist } from '../_shared/waitlist.ts'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

const asLocale = (v: unknown, c: Catalog): Locale => (v === 'bg' || v === 'en' ? v : c.tenant.defaultLocale)

function publicCatalog(c: Catalog): Catalog {
  return { ...c, spaces: c.spaces.filter((s) => s.active), locations: c.locations.filter((l) => l.active), packages: c.packages.filter((p) => p.active), rules: c.rules.filter((r) => r.status === 'active' && r.effect.type !== 'guidance') }
}

async function venueProfile(slug: string) {
  const c = await loadCatalog({ slug })
  const { data: t } = await db().from('tenants').select('embed_origins, live').eq('id', c.tenant.id).single()
  return { catalog: publicCatalog(c), embedOrigins: t?.embed_origins ?? [], live: t?.live !== false }
}

function view(c: Catalog, inq: Row, flow: FlowState) {
  const q = quote(c, flow)
  const note = (inq.link_options as { note?: string } | null)?.note
  return { status: inq.status, preview: inq.is_preview, flow, quote: { lines: q.lines, totals: q.totals, issues: q.issues }, link: { note: note || undefined, expiresAt: inq.expires_at ?? undefined, accepted: !!inq.accepted_at } }
}

/** Refuse links that were revoked, archived or have expired (410 with the reason). */
function assertUsable(inq: Row) {
  const u = linkUsable(inq as never, new Date().toISOString())
  if (!u.ok) throw new HttpError(410, u.reason === 'expired' ? 'This link has expired.' : 'This link is no longer active.', `link_${u.reason}`)
}

/** Count opens; the first open is a timeline event for the venue. */
async function markOpened(inq: Row) {
  if (inq.is_preview) return
  const now = new Date().toISOString()
  await db().from('inquiries').update({ opened_at: inq.opened_at ?? now, last_opened_at: now, open_count: (inq.open_count ?? 0) + 1 }).eq('id', inq.id)
  if (!inq.opened_at && inq.source === 'link') await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'link_opened', body: 'Client opened the link' })
}

/** A team member's display name (full name, else first name, else email). */
async function personName(userId: string): Promise<string | null> {
  try {
    const { data } = await db().auth.admin.getUserById(userId)
    const m = (data?.user?.user_metadata ?? {}) as Record<string, string>
    return m.full_name || m.name || [m.first_name, m.last_name].filter(Boolean).join(' ') || data?.user?.email || null
  } catch { return null }
}

/** First name of the team member handling this request, for the client ("It's with Maria now"). */
async function handlerName(inq: Row): Promise<string | undefined> {
  if (inq.assigned_to) {
    try {
      const { data } = await db().auth.admin.getUserById(inq.assigned_to)
      const m = (data?.user?.user_metadata ?? {}) as Record<string, string>
      const name = m.first_name || (m.full_name || m.name || '').split(' ')[0]
      if (name) return name
    } catch { /* fall back below */ }
  }
  return (inq.link_options as { invitedBy?: string } | null)?.invitedBy || undefined
}

async function ensureFlow(c: Catalog, inq: Row): Promise<{ inq: Row; flow: FlowState }> {
  if (inq.flow?.step) return { inq, flow: inq.flow as FlowState }
  // Staff-created link: prefill what the staff entered.
  const scope = (inq.scope as Step[] | null) ?? undefined
  const opts = (inq.link_options ?? {}) as NonNullable<FlowState['linkOptions']>
  let flow = initialState(asLocale(inq.locale, c), {
    date: inq.event_date ?? '',
    startTime: inq.start_time ?? '',
    endTime: inq.end_time ?? '',
    guests: inq.guests ?? 0,
    spaceId: inq.selection?.spaceId,
    setupStyleId: inq.selection?.setupStyleId,
  }, scope)
  const linkOptions = Object.fromEntries(Object.entries({ spaceIds: opts.spaceIds?.length ? opts.spaceIds : undefined, packageId: opts.packageId, purpose: opts.purpose?.length ? opts.purpose : undefined, invitedBy: opts.invitedBy, nights: opts.nights, parentInquiryId: opts.parentInquiryId }).filter(([, v]) => v !== undefined && v !== ''))
  if (Object.keys(linkOptions).length) flow = { ...flow, linkOptions }
  if (inq.first_name && inq.email) flow = { ...flow, contact: { firstName: inq.first_name, lastName: inq.last_name ?? '', email: inq.email, phone: inq.phone ?? undefined, company: inq.company ?? undefined } }
  // Details the team already filled in are not asked again.
  flow = startAtTask(c, flow)
  const first = await runTurn(c, flow, {})
  const saved = await saveFlow(inq, first.state)
  const hello = linkGreeting(c, first.state)
  await addMessages(saved, [...(hello ? [{ role: 'assistant' as const, content: tx(hello, first.state.locale) }] : []), ...first.messages])
  return { inq: saved, flow: first.state }
}

export const handler = wrap(async (req) => {
  const [kind, key, action] = segments(req, 'public')

  if (kind === 'waitlist' && !key && req.method === 'POST') {
    const row = readWaitlist(await body(req))
    if (row) {
      // A ceiling for the whole site, so a script can't fill the table.
      const { count, error: e0 } = await db().from('waitlist').select('id', { count: 'exact', head: true }).gte('created_at', new Date(Date.now() - 3_600_000).toISOString())
      if (e0) throw e0
      if ((count ?? 0) >= 200) throw new HttpError(429, 'We’re getting a lot of requests. Please try again in a while.', 'busy')
      const { error } = await db().from('waitlist').upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'email' })
      if (error) throw error
    }
    return json({ ok: true }, 201)
  }

  // Invite preview for the sign-in page and the join screen: which venue, who invited, which access.
  if (kind === 'invite' && key && req.method === 'GET') {
    const { data: inv } = await db().from('tenant_invites').select('email, role, tenant_id, invited_by, expires_at, accepted_at').eq('token', key).maybeSingle()
    if (!inv || inv.accepted_at || new Date(inv.expires_at) < new Date()) return json({ valid: false })
    const { data: t } = await db().from('tenants').select('name').eq('id', inv.tenant_id).single()
    return json({ valid: true, venue: t?.name ?? '', email: inv.email, role: inv.role === 'sales' ? 'sales' : 'editor', invitedBy: inv.invited_by ? await personName(inv.invited_by) : null, expiresAt: inv.expires_at })
  }

  if (kind === 'venue' && key) {
    if (req.method === 'GET' && !action) return json(await venueProfile(key))
    if (req.method === 'POST' && action === 'start') {
      const b = await body<{ locale?: string; preview?: boolean; embed?: boolean }>(req)
      const c = await loadCatalog({ slug: key })
      if (!b.preview) {
        const { data: t } = await db().from('tenants').select('live').eq('id', c.tenant.id).single()
        if (t && t.live === false) throw new HttpError(403, 'This venue is not taking requests yet.', 'not_live')
      }
      const { data, error } = await db()
        .from('inquiries')
        .insert({ tenant_id: c.tenant.id, source: b.embed ? 'embed' : 'public', locale: asLocale(b.locale, c), is_preview: !!b.preview })
        .select('*')
        .single()
      if (error) throw error
      await ensureFlow(c, data)
      return json({ token: data.token }, 201)
    }
  }

  if (kind === 'inquiry' && key) {
    const inq0 = await loadInquiryByToken(key)
    const c = await loadCatalog({ id: inq0.tenant_id })

    if (req.method === 'GET' && !action) {
      assertUsable(inq0)
      await markOpened(inq0)
      const { inq, flow } = await ensureFlow(c, inq0)
      const { data: t } = await db().from('tenants').select('offer_validity_days, date_hold_days').eq('id', c.tenant.id).single()
      return json({ catalog: publicCatalog(c), messages: await loadMessages(inq.id), ...view(c, inq, flow), handler: await handlerName(inq), offerValidityDays: t?.offer_validity_days ?? 14, holdDays: t?.date_hold_days ?? 7 })
    }

    if (req.method === 'POST' && action === 'turn') {
      if (['submitted', 'confirmed', 'declined', 'payment_pending'].includes(inq0.status) ) throw new HttpError(409, 'This request was already sent.', 'locked')
      assertUsable(inq0)
      const b = await body<{ action?: FlowAction; message?: string }>(req)
      const { inq, flow } = await ensureFlow(c, inq0)
      const r = await runTurn(c, flow, { action: b.action, message: b.message })
      if (r.error) return json({ error: r.error, ...view(c, inq, flow) }, 422)
      const saved = await saveFlow(inq, r.state)
      await addMessages(saved, r.messages)
      return json({ messages: r.messages, ...view(c, saved, r.state) })
    }

    if (req.method === 'POST' && action === 'submit') {
      assertUsable(inq0)
      const b = await body<{ note?: string; invoicing?: Record<string, string> }>(req)
      const { inq } = await ensureFlow(c, inq0)
      const invoicing = b.invoicing && typeof b.invoicing === 'object' ? Object.fromEntries(Object.entries(b.invoicing).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.trim().slice(0, 300)])) : undefined
      const res = await submitInquiry(c, inq, b.note?.slice(0, 2000), invoicing)
      return json({ status: res.inquiry.status, offerVersion: res.offer.version, totals: res.offer.totals })
    }
  }

  if (kind === 'offer' && key) {
    const inq = await loadInquiryByToken(key)
    const offer = await latestOffer(inq.id)
    if (!offer) throw new HttpError(404, 'No offer yet.', 'no_offer')
    const c = await loadCatalog({ id: inq.tenant_id })
    const now = new Date().toISOString()

    if (req.method === 'GET' && !action) {
      if (offer.status === 'sent' && !inq.is_preview) {
        await db().from('offers').update({ status: 'viewed', viewed_at: now }).eq('id', offer.id).eq('status', 'sent')
        await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'offer_viewed', body: `Client opened offer v${offer.version}` })
        offer.status = 'viewed'
      }
      const locale = new URL(req.url).searchParams.get('lang')
      const ctx = docContext(c, inq, offer, locale === 'bg' || locale === 'en' ? locale : undefined)
      return json({
        html: renderOffer({ ...ctx, offerUrl: undefined }),
        version: offer.version,
        status: inq.status,
        offerStatus: offerState(offer as never, now),
        expiresAt: offer.expires_at,
        canRespond: canRespond(offer as never, now) && ['submitted', 'payment_pending'].includes(inq.status),
        // After sending, the offer is locked: the client requests a change instead of editing it.
        canEdit: false,
        canRequestChange: ['submitted', 'payment_pending'].includes(inq.status) && !inq.accepted_at,
        response: offer.client_response ?? null,
        locale: inq.locale,
        totals: offer.totals,
        tenant: { name: c.tenant.name, slug: c.tenant.slug },
      })
    }
    if (req.method === 'POST' && action === 'change') {
      const b = await body<{ note?: string; selection?: Record<string, unknown> }>(req)
      return json(await requestChange(c, inq, offer, { note: b.note?.slice(0, 3000), selection: b.selection }))
    }
    if (req.method === 'POST' && (action === 'accept' || action === 'changes')) {
      const b = await body<{ name?: string; note?: string }>(req)
      const r = await respondToOffer(c, inq, offer, action, { name: b.name?.slice(0, 120), note: b.note?.slice(0, 3000) })
      return json(r)
    }
  }

  throw new HttpError(404, 'Not found.', 'not_found')
})
