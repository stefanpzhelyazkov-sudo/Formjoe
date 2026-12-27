/**
 * Local, dependency-free stack for end-to-end testing without Supabase/Docker:
 *  - an in-memory PostgREST subset at /rest/v1 (enough for supabase-js as used here),
 *  - stub auth at /auth/v1/user (any JWT whose payload has `sub`),
 *  - the real edge-function handlers at /functions/v1/<name>/…,
 *  - seeded with the Kitchen59 catalog.
 * RLS is NOT emulated — this is for flow/UI testing only; RLS is tested against Postgres.
 *
 * Usage: node scripts/dev-stack.ts  (port 8787)
 *        then: VITE_SUPABASE_URL=http://localhost:8787 VITE_SUPABASE_PUBLISHABLE_KEY=dev npx vite
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Catalog } from '../backend/_shared/domain/types.ts'
import { categoryToRow, eventTypeToRow, extraToRow, feeToRow, itemToRow, menuToRow, policyToRow, roomToRow, setupStyleToRow, spaceToRows } from '../backend/_shared/domain/db.ts'

const PORT = Number(process.env.PORT ?? 8787)
process.env.SUPABASE_URL = `http://localhost:${PORT}`
process.env.SUPABASE_SERVICE_ROLE_KEY = 'dev-service'
process.env.SUPABASE_ANON_KEY = 'dev'
process.env.APP_URL = process.env.APP_URL ?? 'http://localhost:5173'

type Row = Record<string, unknown>
const T: Record<string, Row[]> = {}
const tbl = (n: string) => (T[n] ??= [])

// ── seed ──
const c: Catalog = JSON.parse(readFileSync('db/seed/kitchen59.catalog.json', 'utf8'))
const tid = c.tenant.id
tbl('tenants').push({ id: tid, slug: c.tenant.slug, name: c.tenant.name, currency: 'EUR', locales: ['en', 'bg'], default_locale: 'en', timezone: 'Europe/Sofia', vat: c.tenant.vat, branding: {}, embed_origins: [], notify_emails: ['events@kitchen59.test'], kitchen_emails: ['kitchen@kitchen59.test'], ops_emails: ['ops@kitchen59.test'], plan: 'trial', trial_ends_at: new Date(Date.now() + 5 * 86_400_000).toISOString(), offer_validity_days: 14, link_validity_days: 30, live: true, onboarding: { step: 'done' }, legal: {}, billing: {} })
for (const s of c.setupStyles) tbl('setup_styles').push(setupStyleToRow(s, tid))
c.eventTypes.forEach((e, i) => tbl('event_types').push(eventTypeToRow(e, i)))
for (const s of c.spaces) {
  const { space, setups } = spaceToRows(s)
  tbl('spaces').push(space)
  tbl('space_setups').push(...setups)
}
for (const x of c.fnbCategories) tbl('fnb_categories').push(categoryToRow(x))
for (const x of c.fnbItems) tbl('fnb_items').push(itemToRow(x, tid))
for (const x of c.presetMenus) tbl('preset_menus').push(menuToRow(x, tid))
for (const x of c.extras) tbl('extras').push(extraToRow(x))
for (const f of c.fees ?? []) tbl('fees').push(feeToRow(f))
// A fee the team adds by hand, to exercise "only when your team adds it".
const scope0 = { locationIds: [], spaceIds: [], eventTypeIds: [], weekdays: [] }
tbl('fees').push(feeToRow({ id: 'fee_gratuity', tenantId: tid, name: { en: 'Staff gratuity', bg: 'Бакшиш за персонала' }, charge: { kind: 'percent', value: 5, of: 'all', vatRate: 20 }, auto: false, when: scope0, active: true, sort: 10 }))
for (const x of c.roomTypes) tbl('room_types').push(roomToRow(x))
for (const x of c.policies) tbl('policies').push(policyToRow(x))
// Phase 7 demo data (dev only): a service category, a package, a price period and a closed day.
if (process.env.DEMO_PHASE7 !== '0') {
  tbl('service_categories').push({ id: 'svc_av', tenant_id: tid, name: { en: 'AV & equipment', bg: 'Аудио-визуална техника' }, description: {}, icon: null, sort: 0 })
  for (const x of tbl('extras')) if (['svc_1774869010306', 'svc_1774869021462', 'svc_1774869603580', 'mic', 'streaming', 'svc_1784037326176'].includes(x.id)) x.category_id = 'svc_av'
  tbl('packages').push({ id: 'pkg_day_delegate', tenant_id: tid, name: { en: 'Day delegate package', bg: 'Дневен пакет за делегат' }, description: { en: 'Green Room hire, Classic coffee break and a flipchart', bg: 'Наем на Green Room, класическа кафе пауза и флипчарт' }, pricing: 'per_person', price: { amount: 3500, vatRate: 20, includesVat: true }, min_guests: 10, max_guests: null, space_ids: ['v_1774878922902'], includes_space_rent: true, waives_min_drink_spend: true, menu_ids: ['cc1'], items: [], extra_ids: ['svc_1774869010306'], image_url: null, sort: 0, active: true })
  tbl('rate_seasons').push({ id: 'season_dec', tenant_id: tid, name: { en: 'December', bg: 'Декември' }, date_from: '2026-12-01', date_to: '2026-12-31', weekdays: [], space_ids: [], adjust: { kind: 'percent', value: 20 }, sort: 0 })
  const sc = (x: Record<string, unknown> = {}) => ({ locationIds: [], spaceIds: [], eventTypeIds: [], weekdays: [], ...x })
  tbl('rules').push(
    { id: 'rule_lead', tenant_id: tid, title: { en: 'Book 3 days ahead', bg: 'Резервация 3 дни предварително' }, statement: { en: 'Events must be booked at least 3 days in advance.', bg: 'Събитията се резервират поне 3 дни предварително.' }, scope: sc(), effect: { type: 'lead_time', days: 3 }, status: 'active', sort: 1 },
    { id: 'rule_flip', tenant_id: tid, title: { en: 'Flipchart for meetings', bg: 'Флипчарт за срещи' }, statement: { en: 'Most meetings in the Green Room add a flipchart.', bg: 'Повечето срещи в Green Room добавят флипчарт.' }, scope: sc({ spaceIds: ['v_1774878922902'] }), effect: { type: 'suggest', extraIds: ['svc_1774869010306'], menuIds: [], packageIds: [] }, status: 'active', sort: 2 },
    { id: 'rule_dep', tenant_id: tid, title: { en: 'Saturday deposit', bg: 'Депозит в събота' }, statement: { en: 'Saturday events need a 50% deposit to confirm.', bg: 'Събитията в събота изискват 50% депозит за потвърждение.' }, scope: sc({ weekdays: [6] }), effect: { type: 'terms' }, status: 'active', sort: 3 },
  )
  tbl('fees').push(
    feeToRow({ id: 'fee_late', tenantId: tid, name: { en: 'Late-night fee', bg: 'Такса след полунощ' }, description: { en: '€100 for every hour after midnight.', bg: '100 € за всеки час след полунощ.' }, charge: { kind: 'fixed', price: { amount: 10000, vatRate: 20, includesVat: true }, per: 'hour_after' }, auto: true, when: sc({ endsAfter: '00:00' }) as never, active: true, sort: 1 }),
    feeToRow({ id: 'fee_weekday', tenantId: tid, name: { en: 'Weekday discount', bg: 'Отстъпка в делничен ден' }, charge: { kind: 'percent', value: -10, of: 'space', vatRate: 20 }, auto: true, when: sc({ weekdays: [1, 2, 3, 4] }) as never, active: false, sort: 2 }),
  )
  tbl('blackouts').push({ id: 'closed_nye', tenant_id: tid, date_from: '2026-12-31', date_to: '2026-12-31', space_ids: [], reason: { en: "Closed for New Year's Eve", bg: 'Затворено за Нова година' } })
}
const DEV_USER = '11111111-1111-1111-1111-111111111111'
tbl('tenant_members').push({ tenant_id: tid, user_id: DEV_USER, role: 'owner', created_at: '2026-11-02T09:00:00Z' })
tbl('tenant_members').push({ tenant_id: tid, user_id: '22222222-2222-2222-2222-222222222222', role: 'manager', created_at: '2026-12-01T09:00:00Z' })
// Stub sign-in accounts for the team page (auth admin).
const DEV_USERS: Record<string, Row> = {
  [DEV_USER]: { email: 'dev@formjoe.test', user_metadata: { first_name: 'Dev', last_name: 'Owner' }, last_sign_in_at: new Date().toISOString() },
  '22222222-2222-2222-2222-222222222222': { email: 'maria@formjoe.test', user_metadata: { full_name: 'Maria Petrova' }, last_sign_in_at: new Date(Date.now() - 3 * 3_600_000).toISOString() },
  // A Google login nobody invited (no venue): closed again before launch.
  '33333333-3333-3333-3333-333333333333': { email: 'stranger@gmail.test', user_metadata: {}, last_sign_in_at: new Date().toISOString() },
}

const now = () => new Date().toISOString()
let seq = 1
const DEFAULTS: Record<string, () => Row> = {
  inquiries: () => ({ id: randomUUID(), token: randomBytes(18).toString('hex'), status: 'draft', source: 'link', locale: 'en', flow: {}, selection: {}, is_preview: false, open_count: 0, link_options: {}, created_at: now(), updated_at: now() }),
  offers: () => ({ id: randomUUID(), created_at: now(), created_by: 'engine', status: 'sent' }),
  contacts: () => ({ id: randomUUID(), tags: [], created_at: now(), updated_at: now() }),
  tenant_invites: () => ({ id: randomUUID(), token: randomBytes(18).toString('hex'), role: 'manager', created_at: now(), expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString() }),
  companies: () => ({ id: randomUUID(), invoicing: {}, created_at: now(), updated_at: now() }),
  activities: () => ({ id: seq++, body: '', created_at: now() }),
  rules: () => ({ id: randomUUID(), status: 'draft', sort: 0, created_at: now() }),
  inquiry_messages: () => ({ id: seq++, created_at: now() }),
  setup_messages: () => ({ id: seq++, created_at: now(), attachments: [] }),
  tenant_invites: () => ({ id: randomUUID(), token: randomBytes(24).toString('hex'), created_at: now() }),
  api_keys: () => ({ id: randomUUID(), created_at: now(), scopes: ['catalog:read', 'inquiries:write'] }),
}
const PK: Record<string, string[]> = { space_setups: ['space_id', 'setup_style_id'], tenant_members: ['tenant_id', 'user_id'] }

// ── PostgREST subset ──
function parseVal(v: string): unknown {
  if (v === 'null') return null
  if (v === 'true') return true
  if (v === 'false') return false
  return v
}
function matches(row: Row, params: URLSearchParams): boolean {
  for (const [k, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue
    const [op, ...rest] = raw.split('.')
    const val = rest.join('.')
    const cell = row[k]
    if (op === 'eq' && String(cell) !== val) return false
    if (op === 'neq' && String(cell) === val) return false
    if (op === 'is' && cell !== parseVal(val) && !(val === 'null' && cell === undefined)) return false
    if (op === 'ilike' && String(cell ?? '').toLowerCase() !== val.replace(/\\([%_])/g, '$1').toLowerCase()) return false
    if (op === 'gt' && !(String(cell) > val)) return false
    if (op === 'gte' && !(String(cell) >= val)) return false
    if (op === 'lt' && !(String(cell) < val)) return false
    if (op === 'lte' && !(String(cell) <= val)) return false
    if (op === 'not' && val.startsWith('is.') && cell == parseVal(val.slice(3))) return false
    if (op === 'in') {
      const list = val.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, ''))
      if (!list.includes(String(cell))) return false
    }
  }
  return true
}
function project(table: string, row: Row, select: string | null): Row {
  if (!select || select === '*') return row
  const out: Row = {}
  const embeds = [...select.matchAll(/(\w+)\(([^)]*)\)/g)]
  const plain = select.replace(/\w+\([^)]*\)/g, '').split(',').map((s) => s.trim()).filter(Boolean)
  for (const p of plain) out[p] = p === '*' ? undefined : row[p]
  if (plain.includes('*')) Object.assign(out, row)
  for (const [, rel, cols] of embeds) {
    // many-to-one (contacts → companies via company_id) or one-to-many (spaces → space_setups via space_id)
    const parentFk = `${rel.replace(/ies$/, 'y').replace(/s$/, '')}_id`
    if (parentFk in row) {
      const parent = tbl(rel).find((r) => r.id === row[parentFk])
      out[rel] = parent ? project(rel, parent, cols) : null
      continue
    }
    const fk = `${table.replace(/ies$/, 'y').replace(/s$/, '')}_id`
    out[rel] = tbl(rel).filter((r) => r[fk] === row.id).map((r) => project(rel, r, cols))
  }
  return out
}
function sortRows(rows: Row[], order: string | null) {
  if (!order) return rows
  const [col, dir] = order.split('.')
  return [...rows].sort((a, b) => ((a[col] as never) > (b[col] as never) ? 1 : -1) * (dir === 'desc' ? -1 : 1))
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const ch of req) chunks.push(ch as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', ...headers })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

async function rest(req: IncomingMessage, res: ServerResponse, url: URL) {
  const table = url.pathname.replace('/rest/v1/', '')
  const single = (req.headers.accept ?? '').includes('vnd.pgrst.object')
  const prefer = String(req.headers.prefer ?? '')
  const params = url.searchParams
  const reply = (rows: Row[]) => {
    const proj = rows.map((r) => project(table, r, params.get('select')))
    if (single) {
      if (proj.length !== 1) return send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `${proj.length} rows`, hint: null })
      return send(res, 200, proj[0])
    }
    return send(res, 200, proj, { 'content-range': `0-${proj.length - 1}/*` })
  }

  if (table.startsWith('rpc/')) {
    const fnName = table.slice(4)
    const sub = (() => {
      try {
        return JSON.parse(Buffer.from(String(req.headers.authorization ?? '').split('.')[1] ?? '', 'base64url').toString()).sub as string
      } catch {
        return undefined
      }
    })()
    const args = req.method === 'POST' ? JSON.parse((await readBody(req)) || '{}') : {}
    if (fnName === 'my_tenants') {
      const mine = tbl('tenant_members').filter((m) => m.user_id === sub)
      return send(res, 200, mine.map((m) => { const t = tbl('tenants').find((x) => x.id === m.tenant_id)!; return { id: t.id, slug: t.slug, name: t.name, role: m.role } }))
    }
    if (fnName === 'slug_available') return send(res, 200, !tbl('tenants').some((t) => t.slug === args.p_slug) && /^[a-z0-9][a-z0-9-]{1,48}$/.test(args.p_slug))
    if (fnName === 'create_tenant') {
      const id = randomUUID()
      tbl('tenants').push({ id, slug: args.p_slug, name: args.p_name, currency: 'EUR', locales: ['en', 'bg'], default_locale: 'en', timezone: 'Europe/Sofia', vat: { standard: 20, accommodation: 9 }, branding: {}, embed_origins: [], notify_emails: [], kitchen_emails: [], ops_emails: [], legal: {}, billing: {}, onboarding: { step: 'venue' }, live: false })
      tbl('tenant_members').push({ tenant_id: id, user_id: sub, role: 'owner' })
      // Setups are not pre-made (they are one-tap suggestions in the hall editor).
      return send(res, 200, id)
    }
    if (fnName === 'create_api_key') {
      const key = `fj_live_${randomBytes(24).toString('hex')}`
      const { createHash } = await import('node:crypto')
      tbl('api_keys').push({ ...DEFAULTS.api_keys(), tenant_id: tid, name: 'dev', prefix: key.slice(0, 14), key_hash: createHash('sha256').update(key).digest('hex') })
      return send(res, 200, key)
    }
    return send(res, 404, { message: `rpc ${fnName} not stubbed` })
  }

  if (req.method === 'GET') {
    let rows = sortRows(tbl(table).filter((r) => matches(r, params)), params.get('order'))
    const limit = params.get('limit')
    if (limit) rows = rows.slice(0, Number(limit))
    return reply(rows)
  }
  if (req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '[]')
    const input: Row[] = Array.isArray(body) ? body : [body]
    const upsert = prefer.includes('resolution=merge-duplicates')
    const keys = PK[table] ?? ['id']
    const out: Row[] = []
    for (const r of input) {
      const existing = upsert ? tbl(table).find((x) => keys.every((k) => x[k] === r[k])) : undefined
      if (existing) {
        Object.assign(existing, r)
        out.push(existing)
      } else {
        const row = { ...(DEFAULTS[table]?.() ?? {}), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) }
        tbl(table).push(row)
        out.push(row)
      }
    }
    return prefer.includes('return=representation') ? reply(out) : send(res, 201, undefined)
  }
  if (req.method === 'PATCH') {
    const patch = JSON.parse((await readBody(req)) || '{}')
    const rows = tbl(table).filter((r) => matches(r, params))
    for (const r of rows) Object.assign(r, patch, table === 'inquiries' ? { updated_at: now() } : {})
    return prefer.includes('return=representation') ? reply(rows) : send(res, 204, undefined)
  }
  if (req.method === 'DELETE') {
    const keep = tbl(table).filter((r) => !matches(r, params))
    T[table] = keep
    return send(res, 204, undefined)
  }
  send(res, 405, { message: 'method' })
}

// ── functions ──
const handlers: Record<string, (r: Request) => Promise<Response>> = {
  public: (await import('../backend/public/handler.ts')).handler,
  staff: (await import('../backend/staff/handler.ts')).handler,
  api: (await import('../backend/api/handler.ts')).handler,
  mcp: (await import('../backend/mcp/handler.ts')).handler,
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  try {
    if (req.method === 'OPTIONS') return send(res, 204, undefined)
    if (url.pathname.startsWith('/rest/v1/')) return await rest(req, res, url)
    const admin = url.pathname.match(/^\/auth\/v1\/admin\/users\/([\w-]+)$/)
    if (admin) {
      const u = DEV_USERS[admin[1]]
      if (req.method === 'DELETE') { delete DEV_USERS[admin[1]]; return u ? send(res, 200, {}) : send(res, 404, { message: 'User not found' }) }
      return u ? send(res, 200, { id: admin[1], aud: 'authenticated', ...u }) : send(res, 404, { message: 'User not found' })
    }
    if (url.pathname === '/auth/v1/user') {
      const jwt = String(req.headers.authorization ?? '').split('.')[1]
      try {
        const sub = JSON.parse(Buffer.from(jwt, 'base64url').toString()).sub
        if (sub) return send(res, 200, { id: sub, aud: 'authenticated', role: 'authenticated', email: 'dev@formjoe.test' })
      } catch { /* fallthrough */ }
      return send(res, 401, { message: 'invalid token' })
    }
    const m = url.pathname.match(/^\/functions\/v1\/(\w+)/)
    if (m && handlers[m[1]]) {
      const body = ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : await readBody(req)
      const r = await handlers[m[1]](new Request(url, { method: req.method, headers: req.headers as HeadersInit, body }))
      res.writeHead(r.status, Object.fromEntries(r.headers))
      return res.end(Buffer.from(await r.arrayBuffer()))
    }
    send(res, 404, { message: 'not found' })
  } catch (e) {
    console.error(e)
    send(res, 500, { message: String(e) })
  }
}).listen(PORT, () => console.log(`dev stack on http://localhost:${PORT} (tenant ${c.tenant.slug}, dev user ${DEV_USER})`))
