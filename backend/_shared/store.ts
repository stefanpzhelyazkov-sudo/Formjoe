/** Data access for edge functions (service role — callers must authorize first). */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CATALOG_TABLES, catalogFromRows, type CatalogTable } from './domain/db.ts'
import type { FlowState } from './domain/flow.ts'
import type { PricedOffer } from './domain/pricing.ts'
import type { Catalog } from './domain/types.ts'
import { depositFor, policyFor } from './domain/rules.ts'
import { env, HttpError, sha256Hex } from './http.ts'

/**
 * Supabase's new API keys (sb_publishable_…, sb_secret_…) are not JWTs: send them as `apikey`
 * only, never as a Bearer token (same handling as Lovable Cloud's generated clients).
 */
function keyFetch(key: string): typeof fetch {
  const opaque = key.startsWith('sb_publishable_') || key.startsWith('sb_secret_')
  return (input, init) => {
    const headers = new Headers(typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined)
    if (init?.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v))
    if (opaque && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization')
    headers.set('apikey', key)
    return fetch(input, { ...init, headers })
  }
}

let admin: SupabaseClient | null = null
export function db(): SupabaseClient {
  if (!admin) {
    const url = env('SUPABASE_URL')
    const key = env('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing')
    admin = createClient(url, key, { global: { fetch: keyFetch(key) }, auth: { persistSession: false, autoRefreshToken: false } })
  }
  return admin
}

/** Supabase client acting as the caller (RLS applies). */
export function asUser(req: Request): SupabaseClient {
  const url = env('SUPABASE_URL')!
  const anon = (env('SUPABASE_PUBLISHABLE_KEY') ?? env('SUPABASE_ANON_KEY'))!
  // Capital "Authorization" on purpose: supabase-js already sets `Authorization: Bearer <key>`; a
  // lowercase copy would be merged with it into one broken header ("Bearer sb_…, Bearer eyJ…").
  return createClient(url, anon, { global: { headers: { Authorization: `Bearer ${bearer(req)}` }, fetch: keyFetch(anon) }, auth: { persistSession: false, autoRefreshToken: false } })
}

/** The caller's access token from `Authorization: Bearer …`, or '' if none. */
export function bearer(req: Request): string {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')
  return m ? m[1].trim() : ''
}

export async function requireUser(req: Request): Promise<{ userId: string; client: SupabaseClient }> {
  const token = bearer(req)
  if (!token) throw new HttpError(401, 'Sign in required.', 'unauthorized')
  // Verify the token explicitly; never rely on the client's own (absent) session.
  const { data, error } = await db().auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Your session has expired. Please sign in again.', 'unauthorized')
  return { userId: data.user.id, client: asUser(req) }
}

export async function requireRole(userId: string, tenantId: string, roles: string[]) {
  const { data } = await db().from('tenant_members').select('role').eq('tenant_id', tenantId).eq('user_id', userId).maybeSingle()
  if (!data || !roles.includes(data.role)) throw new HttpError(403, 'Not allowed for your role.', 'forbidden')
  return data.role as string
}

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export async function loadCatalog(by: { slug?: string; id?: string }): Promise<Catalog> {
  const q = db().from('tenants').select('*')
  const { data: tenant } = await (by.slug ? q.eq('slug', by.slug) : q.eq('id', by.id!)).maybeSingle()
  if (!tenant) throw new HttpError(404, 'Venue not found.', 'tenant_not_found')
  const results = await Promise.all(CATALOG_TABLES.map((t) => db().from(t).select('*').eq('tenant_id', tenant.id)))
  const rows = Object.fromEntries(CATALOG_TABLES.map((t, i) => [t, results[i].data ?? []])) as Record<CatalogTable, Row[]>
  return catalogFromRows(tenant, rows)
}

export async function tenantRow(id: string): Promise<Row> {
  const { data } = await db().from('tenants').select('*').eq('id', id).single()
  return data!
}

export async function loadInquiryByToken(token: string): Promise<Row> {
  if (!/^[a-f0-9]{20,64}$/.test(token)) throw new HttpError(404, 'Link not found.', 'not_found')
  const { data } = await db().from('inquiries').select('*').eq('token', token).maybeSingle()
  if (!data) throw new HttpError(404, 'Link not found.', 'not_found')
  return data
}

export async function loadMessages(inquiryId: string) {
  const { data } = await db().from('inquiry_messages').select('role, content, ui, created_at').eq('inquiry_id', inquiryId).order('id')
  return data ?? []
}

export async function addMessages(inq: Row, msgs: { role: string; content: string; ui?: unknown }[]) {
  if (!msgs.length) return
  await db().from('inquiry_messages').insert(msgs.map((m) => ({ inquiry_id: inq.id, tenant_id: inq.tenant_id, role: m.role, content: m.content, ui: m.ui ?? null })))
}

/** Persist flow state + denormalised columns the staff app lists and filters on. */
export async function saveFlow(inq: Row, flow: FlowState, extra: Row = {}) {
  const s = flow.selection
  const patch: Row = {
    flow,
    selection: s,
    locale: flow.locale,
    first_name: flow.contact?.firstName ?? inq.first_name,
    last_name: flow.contact?.lastName ?? inq.last_name,
    email: flow.contact?.email ?? inq.email,
    phone: flow.contact?.phone ?? inq.phone,
    company: flow.contact?.company ?? inq.company,
    event_date: s.date || null,
    start_time: s.startTime,
    end_time: s.endTime,
    guests: s.guests || null,
    event_type_id: flow.brief?.eventTypeId ?? inq.event_type_id,
    brief: flow.brief?.text ?? inq.brief,
    status: inq.status === 'draft' && flow.step !== 'basics' ? 'in_progress' : inq.status,
    ...extra,
  }
  const { data, error } = await db().from('inquiries').update(patch).eq('id', inq.id).select('*').single()
  if (error) throw error
  return data
}

export async function insertOffer(inq: Row, offer: PricedOffer, catalog: Catalog, createdBy = 'engine') {
  const { data: last } = await db().from('offers').select('version').eq('inquiry_id', inq.id).order('version', { ascending: false }).limit(1).maybeSingle()
  const version = (last?.version ?? 0) + 1
  const hash = await sha256Hex(JSON.stringify(catalog))
  // What the client agreed to: the terms and the deposit as printed on this version.
  const sel = inq.flow?.selection ?? {}
  const terms = policyFor(catalog, inq.event_type_id ?? sel.eventTypeId)
  const deposit = depositFor(catalog, { date: inq.event_date ?? sel.date, startTime: inq.start_time ?? sel.startTime, endTime: inq.end_time ?? sel.endTime, guests: inq.guests ?? sel.guests ?? 0, spaceId: sel.spaceId, eventTypeId: inq.event_type_id ?? sel.eventTypeId }, offer.totals.gross)
  const policy = terms || deposit ? { ...(terms ?? {}), ...(deposit ? { deposit } : {}) } : null
  // A new version replaces the open ones; it is valid for the venue's offer validity (default 14 days).
  await db().from('offers').update({ status: 'superseded' }).eq('inquiry_id', inq.id).in('status', ['sent', 'viewed', 'changes_requested'])
  const { data: t } = await db().from('tenants').select('offer_validity_days').eq('id', inq.tenant_id).single()
  const expires = new Date(Date.now() + (t?.offer_validity_days ?? 14) * 86_400_000).toISOString()
  const { data, error } = await db()
    .from('offers')
    .insert({ inquiry_id: inq.id, tenant_id: inq.tenant_id, version, lines: offer.lines, totals: offer.totals, catalog_snapshot_hash: hash, policy_snapshot: policy, created_by: createdBy, status: 'sent', expires_at: expires })
    .select('*')
    .single()
  if (error) throw error
  await db().from('inquiries').update({ current_offer_version: version, value_gross: offer.totals.gross }).eq('id', inq.id)
  return data
}

export async function latestOffer(inquiryId: string) {
  const { data } = await db().from('offers').select('*').eq('inquiry_id', inquiryId).order('version', { ascending: false }).limit(1).maybeSingle()
  return data
}

export async function apiKeyTenant(req: Request): Promise<{ tenantId: string; scopes: string[] }> {
  const header = req.headers.get('x-api-key') ?? req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!header?.startsWith('fj_')) throw new HttpError(401, 'Missing or invalid API key.', 'unauthorized')
  const hash = await sha256Hex(header)
  const { data } = await db().from('api_keys').select('id, tenant_id, scopes, revoked_at').eq('key_hash', hash).maybeSingle()
  if (!data || data.revoked_at) throw new HttpError(401, 'Missing or invalid API key.', 'unauthorized')
  await db().from('api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', data.id)
  return { tenantId: data.tenant_id, scopes: data.scopes }
}

export function appUrl(path = '') {
  return `${(env('APP_URL', 'https://formjoe.com') as string).replace(/\/$/, '')}${path}`
}
