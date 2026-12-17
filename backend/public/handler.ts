/**
 * Public client flow API (no auth; access is by tenant slug or unguessable inquiry token).
 *   GET  /public/venue/:slug                 venue profile + bookable catalog
 *   POST /public/venue/:slug/start           start a new inquiry → { token }
 *   GET  /public/inquiry/:token              resume: flow state, transcript, quote
 *   POST /public/inquiry/:token/turn         { action } | { message } → new state + messages
 *   POST /public/inquiry/:token/submit       { note? } → freeze offer, email client + venue
 *   GET  /public/offer/:token                offer HTML (latest version) for view / print / PDF
 */
import { runTurn } from '../_shared/concierge.ts'
import { initialState, quote, type FlowAction, type FlowState, type Step } from '../_shared/domain/flow.ts'
import { renderOffer } from '../_shared/domain/documents.ts'
import type { Catalog, Locale } from '../_shared/domain/types.ts'
import { body, HttpError, json, segments, wrap } from '../_shared/http.ts'
import { addMessages, db, latestOffer, loadCatalog, loadInquiryByToken, loadMessages, saveFlow } from '../_shared/store.ts'
import { docContext, submitInquiry } from '../_shared/workflows.ts'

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
  return { status: inq.status, preview: inq.is_preview, flow, quote: { lines: q.lines, totals: q.totals, issues: q.issues } }
}

async function ensureFlow(c: Catalog, inq: Row): Promise<{ inq: Row; flow: FlowState }> {
  if (inq.flow?.step) return { inq, flow: inq.flow as FlowState }
  // Staff-created link: prefill what the staff entered.
  const scope = (inq.scope as Step[] | null) ?? undefined
  let flow = initialState(asLocale(inq.locale, c), {
    date: inq.event_date ?? '',
    startTime: inq.start_time ?? '09:00',
    endTime: inq.end_time ?? '17:00',
    guests: inq.guests ?? 0,
    spaceId: inq.selection?.spaceId,
  }, scope)
  if (inq.first_name && inq.email) flow = { ...flow, contact: { firstName: inq.first_name, lastName: inq.last_name ?? '', email: inq.email, phone: inq.phone ?? undefined, company: inq.company ?? undefined } }
  const first = await runTurn(c, flow, {})
  const saved = await saveFlow(inq, first.state)
  await addMessages(saved, first.messages)
  return { inq: saved, flow: first.state }
}

export const handler = wrap(async (req) => {
  const [kind, key, action] = segments(req, 'public')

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
      const { inq, flow } = await ensureFlow(c, inq0)
      return json({ catalog: publicCatalog(c), messages: await loadMessages(inq.id), ...view(c, inq, flow) })
    }

    if (req.method === 'POST' && action === 'turn') {
      if (['submitted', 'confirmed', 'declined', 'payment_pending'].includes(inq0.status) ) throw new HttpError(409, 'This request was already sent.', 'locked')
      const b = await body<{ action?: FlowAction; message?: string }>(req)
      const { inq, flow } = await ensureFlow(c, inq0)
      const r = await runTurn(c, flow, { action: b.action, message: b.message })
      if (r.error) return json({ error: r.error, ...view(c, inq, flow) }, 422)
      const saved = await saveFlow(inq, r.state)
      await addMessages(saved, r.messages)
      return json({ messages: r.messages, ...view(c, saved, r.state) })
    }

    if (req.method === 'POST' && action === 'submit') {
      const b = await body<{ note?: string }>(req)
      const { inq } = await ensureFlow(c, inq0)
      const res = await submitInquiry(c, inq, b.note?.slice(0, 2000))
      return json({ status: res.inquiry.status, offerVersion: res.offer.version, totals: res.offer.totals })
    }
  }

  if (kind === 'offer' && key && req.method === 'GET') {
    const inq = await loadInquiryByToken(key)
    const offer = await latestOffer(inq.id)
    if (!offer) throw new HttpError(404, 'No offer yet.', 'no_offer')
    const c = await loadCatalog({ id: inq.tenant_id })
    const locale = new URL(req.url).searchParams.get('lang')
    const ctx = docContext(c, inq, offer, locale === 'bg' || locale === 'en' ? locale : undefined)
    return json({ html: renderOffer({ ...ctx, offerUrl: undefined }), version: offer.version, status: inq.status, totals: offer.totals, tenant: { name: c.tenant.name, slug: c.tenant.slug } })
  }

  throw new HttpError(404, 'Not found.', 'not_found')
})
