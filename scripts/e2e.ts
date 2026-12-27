/**
 * End-to-end check against a running stack (default: scripts/dev-stack.ts on :8787).
 * Walks a client from link to submitted offer, then staff confirmation, then API + MCP.
 * Usage: node scripts/e2e.ts [baseUrl]
 */
const BASE = process.argv[2] ?? 'http://localhost:8787'
const F = process.env.FN_BASE ?? `${BASE}/functions/v1`
// A dev JWT for the seeded owner (dev-stack accepts any token with a `sub`).
const JWT = `x.${Buffer.from(JSON.stringify({ sub: '11111111-1111-1111-1111-111111111111' })).toString('base64url')}.x`

let failures = 0
function check(label: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${label}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 300)}` : ''}`)
  if (!ok) failures++
}

async function call(path: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(`${F}/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, data: await r.json().catch(() => null) }
}

const { data: start } = await call('public/venue/kitchen59/start', { locale: 'en' })
const T = start.token
check('public link starts an inquiry', typeof T === 'string' && T.length >= 20)

const turn = (payload: unknown) => call(`public/inquiry/${T}/turn`, payload)

const opened = await call(`public/inquiry/${T}`)
check('the client describes the event first', opened.data.flow.step === 'brief', opened.data.flow.step)
let r = await turn({ message: 'A one-day conference for 24 people with presentations, theatre style, coffee breaks, pastries and a seated lunch. Two vegetarians.' })
check('description → details, guests read from it', r.data.flow.step === 'basics' && r.data.flow.selection.guests === 24, r.data.flow)
r = await turn({ action: { type: 'set_basics', contact: { firstName: 'Maria', lastName: 'Ivanova', email: 'maria@acme.bg', company: 'Acme' }, date: '2027-03-12', startTime: '09:30', endTime: '17:00', guests: 24 } })
check('details → space shortlist', r.data.flow.step === 'space' && r.data.flow.candidates.length >= 2, r.data.flow.candidates?.length)
check('best match is the Green Room', r.data.flow.candidates[0].spaceId === 'v_1774878922902', r.data.flow.candidates.map((c: { spaceId: string }) => c.spaceId))

const bad = await turn({ action: { type: 'choose_space', spaceId: 'v_1793111250360' } })
check('unconfigured space is refused', bad.status === 422 && !!bad.data.error)

r = await turn({ action: { type: 'choose_space', spaceId: 'v_1774878922902' } })
check('setup pre-selected from the brief (theatre)', r.data.flow.selection.setupStyleId === 'setup_theater', r.data.flow.selection)
r = await turn({ action: { type: 'continue' } })
check('setup → fnb, brief categories first', r.data.flow.step === 'fnb' && r.data.flow.fnbCategoryIds[0] === 'coffeeBreaks', r.data.flow.fnbCategoryIds)

r = await turn({ action: { type: 'set_menu', menuId: 'cc1', qty: 24 } })
r = await turn({ action: { type: 'set_item', itemId: 'cb_1789549567031', qty: 24 } })
r = await turn({ action: { type: 'set_item', itemId: 'cb_1791200453933', qty: 5 } })
check('below-minimum item is flagged', r.data.quote.issues.some((i: { code: string }) => i.code === 'below_min_qty'))
r = await turn({ action: { type: 'set_item', itemId: 'cb_1791200453933', qty: 0 } })
r = await turn({ action: { type: 'set_menu', menuId: 'cat_mu3vdpmds8od_1789549186549_0', qty: 25, dishIds: ['d_1789549186549_0_1_2', 'd_1789549186549_0_2_4', 'd_1789549186549_0_3_3'] } })
r = await turn({ message: 'We are actually 25 people' })
check('free text "25 people" updates the guest count (rule-based fallback)', r.data.flow.selection.guests === 25, r.data.flow.selection.guests)
r = await turn({ action: { type: 'continue' } })
check('fnb → extras', r.data.flow.step === 'extras', r.data.flow.step)
r = await turn({ action: { type: 'set_extra', extraId: 'svc_1774869021462', qty: 1 } })
r = await turn({ action: { type: 'set_extra', extraId: 'svc_1774869010306', qty: 1 } })
check('smart flipchart is free in the Green Room', r.data.quote.lines.some((l: { ref: string; complimentary?: boolean }) => l.ref === 'svc_1774869021462' && l.complimentary))
r = await turn({ action: { type: 'continue' } })
check('extras → rooms', r.data.flow.step === 'rooms', r.data.flow.step)
r = await turn({ action: { type: 'set_rooms', rooms: [{ roomTypeId: 'r1', occupancy: 'single', rooms: 3, nights: 1, breakfast: true }] } })
r = await turn({ action: { type: 'continue' } })
check('rooms → review with no blocking issues', r.data.flow.step === 'review' && r.data.quote.issues.length === 0, r.data.quote.issues)
check('VAT split 20% + 9%', r.data.quote.totals.byVatRate.map((b: { rate: number }) => b.rate).join() === '20,9', r.data.quote.totals)
const gross = r.data.quote.totals.gross

const sub = await call(`public/inquiry/${T}/submit`, { note: 'Please seat the speakers in the front row.', invoicing: { legalName: 'Acme Ltd', vatNumber: 'BG123456789' } })
check('submit freezes offer v1', sub.status === 200 && sub.data.offerVersion === 1 && sub.data.totals.gross === gross, sub.data)
const again = await call(`public/inquiry/${T}/submit`, {})
check('double submit is refused (no duplicate emails)', again.status === 409)
const locked = await turn({ action: { type: 'set_guests', guests: 30 } })
check('submitted inquiry is locked for the client', locked.status === 409)

const offer = await call(`public/offer/${T}`)
check('offer document renders', offer.status === 200 && offer.data.html.includes('Total incl. VAT') && offer.data.html.includes('Green Room'))
const offerBg = await call(`public/offer/${T}?lang=bg`)
check('offer renders in Bulgarian', offerBg.data.html.includes('Общо с ДДС'))
check('opening the offer marks it viewed, valid 14 days', offer.data.offerStatus === 'viewed' && offer.data.canRespond === true && Date.parse(offer.data.expiresAt) - Date.now() > 13 * 86_400_000, offer.data)
const noName = await call(`public/offer/${T}/accept`, {})
check('accepting needs a name', noName.status === 400)
const acc = await call(`public/offer/${T}/accept`, { name: 'Maria Ivanova', note: 'Looks great' })
check('client accepts the offer', acc.status === 200 && acc.data.offerStatus === 'accepted', acc.data)
const acc2 = await call(`public/offer/${T}/changes`, { note: 'Actually…' })
check('an answered offer cannot be answered again', acc2.status === 409)
const contacts = await fetch(`${BASE}/rest/v1/contacts?email=eq.maria@acme.bg`).then((x) => x.json())
const companies = await fetch(`${BASE}/rest/v1/companies?name=eq.Acme Ltd`).then((x) => x.json())
check('submitting creates the contact and company with invoicing details', contacts.length === 1 && companies.length === 1 && companies[0].invoicing.vatNumber === 'BG123456789', { contacts, companies })
const acts = await fetch(`${BASE}/rest/v1/activities?contact_id=eq.${contacts[0]?.id}&order=id.asc`).then((x) => x.json())
check('timeline: submitted, offer viewed, accepted', acts.map((a: { kind: string }) => a.kind).join() === 'submitted,offer_viewed,offer_accepted', acts.map((a: { kind: string }) => a.kind))

// Staff
const auth = { authorization: `Bearer ${JWT}` }
const noAuth = await call('staff/inquiries/x/status', { action: 'confirm' })
check('staff endpoints require sign-in', noAuth.status === 401)
const list = await fetch(`${BASE}/rest/v1/inquiries?select=id,status&token=eq.${T}`).then((x) => x.json())
const id = list[0].id
const conf = await call(`staff/inquiries/${id}/status`, { action: 'confirm' }, auth)
check('staff confirms → status confirmed (sheets sent)', conf.data?.inquiry?.status === 'confirmed', conf.data)
const tipTry = await call(`public/inquiry/${T}/turn`, { action: { type: 'set_extra', extraId: 'fee_gratuity', qty: 1 } })
check('clients cannot add a fee', tipTry.status !== 200 || !(tipTry.data.flow?.selection?.extras ?? []).some((x: { extraId: string }) => x.extraId === 'fee_gratuity'))
const tip = await call(`staff/inquiries/${id}/fees`, { feeId: 'fee_gratuity', on: true }, auth)
const tipLine = tip.data?.offer?.lines?.find((l: { ref: string }) => l.ref === 'fee:fee_gratuity')
const beforeTip = (tip.data?.offer?.totals?.net ?? 0) - (tipLine?.net ?? 0)
check('team adds a 5% gratuity fee on everything → new offer version', tip.status === 200 && tip.data.offer.version === 2 && Math.abs(tipLine.net - Math.round(beforeTip * 0.05)) <= 1, tip.data)
const untip = await call(`staff/inquiries/${id}/fees`, { feeId: 'fee_gratuity', on: false }, auth)
check('removing it makes v3 without it', untip.data?.offer?.version === 3 && !untip.data.offer.lines.some((l: { ref: string }) => l.ref === 'fee:fee_gratuity'), untip.data)
const link = await call('staff/links', { tenantId: 't_kitchen59', firstName: 'Ivan', lastName: 'Petrov', email: 'ivan@x.bg', guests: 60, date: '2027-05-20', startTime: '18:00', endTime: '23:00', scope: ['basics', 'fnb'], spaceId: 'v_1774966243624' }, auth)
check('staff creates a scoped client link', link.status === 201 && link.data.url.includes('/kitchen59/i/'), link.data)
const scoped = await call(`public/inquiry/${link.data.token}`)
check('scoped link prefills client details', scoped.data.flow.contact?.firstName === 'Ivan' && scoped.data.flow.selection.spaceId === 'v_1774966243624', scoped.data.flow)
// Links manager
const optA = await call('staff/links', { tenantId: 't_kitchen59', firstName: 'Lena', lastName: 'Georgieva', email: 'lena@corp.bg', company: 'Corp', label: 'Option A: Green Room', expiresInDays: 7, guests: 20, options: { note: 'Here is the meeting room we discussed.', spaceIds: ['v_1774878922902'], packageId: 'pkg_day_delegate' } }, auth)
check('link with label, 7-day expiry and options', optA.status === 201, optA.data)
const lenaRows = await fetch(`${BASE}/rest/v1/inquiries?id=eq.${optA.data.id}`).then((x) => x.json())
check('link becomes a contact and expires in 7 days', !!lenaRows[0].contact_id && Math.round((Date.parse(lenaRows[0].expires_at) - Date.now()) / 86_400_000) === 7, lenaRows[0])
const lenaOpen = await call(`public/inquiry/${optA.data.token}`)
check('client sees the staff note', lenaOpen.data.link?.note === 'Here is the meeting room we discussed.', lenaOpen.data.link)
const afterOpen = await fetch(`${BASE}/rest/v1/inquiries?id=eq.${optA.data.id}`).then((x) => x.json())
check('opening is tracked', afterOpen[0].open_count === 1 && !!afterOpen[0].opened_at, afterOpen[0])
const optB = await call(`staff/links/${optA.data.id}/duplicate`, { label: 'Option B: Rooftop', options: { spaceIds: ['v_1774966243624'], packageId: null } }, auth)
const optBRow = await fetch(`${BASE}/rest/v1/inquiries?id=eq.${optB.data.id}`).then((x) => x.json())
check('second link for the same client (option B)', optB.status === 201 && optBRow[0].contact_id === lenaRows[0].contact_id && optBRow[0].link_options.spaceIds[0] === 'v_1774966243624', optBRow[0])
await call(`staff/links/${optA.data.id}/revoke`, {}, auth)
const revoked = await call(`public/inquiry/${optA.data.token}`)
check('revoked link is refused with a reason', revoked.status === 410 && revoked.data.error?.code === 'link_revoked', revoked)
await call(`staff/links/${optA.data.id}/restore`, {}, auth)
check('restored link works again', (await call(`public/inquiry/${optA.data.token}`)).status === 200)
const parsed = await call('staff/rules/parse', { tenantId: 't_kitchen59', text: 'No confetti indoors. Live bands must stop at 23:00.' }, auth)
check('rules: parse saves drafts (no AI → guidance notes)', parsed.status === 200 && parsed.data.drafts?.length === 2 && parsed.data.drafts.every((d: { status: string }) => d.status === 'draft'), parsed.data)
const prev = await call('staff/preview', { tenantId: 't_kitchen59' }, auth)
check('test-as-client creates a preview inquiry', !!prev.data?.token)

// API + MCP
const key = await fetch(`${BASE}/rest/v1/rpc/create_api_key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then((x) => x.json())
const H = { 'x-api-key': key }
const unauth = await call('api/v1/catalog')
check('API requires a key', unauth.status === 401)
const cat = await call('api/v1/catalog', undefined, H)
check('API catalog lists active spaces only', cat.data.spaces.length === 5, cat.data.spaces?.length)
const q = await call('api/v1/quote', { date: '2026-10-30', startTime: '18:00', endTime: '22:30', guests: 100, spaceId: 'v_1774966243624', setupStyleId: 'setup_cocktail' }, H)
check('API quote applies Friday minimum drink spend', q.data.lines.some((l: { ref: string }) => l.ref.endsWith(':min_drinks')), q.data)
// Phase 7 (dev-stack demo data): December +20%, closed on 31 Dec, day-delegate package.
const nov = await call('api/v1/quote', { date: '2026-11-11', startTime: '09:00', endTime: '12:00', guests: 20, spaceId: 'v_1774878922902' }, H)
const dec = await call('api/v1/quote', { date: '2026-12-09', startTime: '09:00', endTime: '12:00', guests: 20, spaceId: 'v_1774878922902' }, H)
check('price period: December hall hire is 20% higher', Math.round(dec.data.totals?.gross * 100) === Math.round(nov.data.totals?.gross * 120), [nov.data.totals?.gross, dec.data.totals?.gross])
const nye = await call('api/v1/quote', { date: '2026-12-31', startTime: '09:00', endTime: '12:00', guests: 20, spaceId: 'v_1774878922902' }, H)
check('closed date is flagged', nye.data.issues?.some((i: { code: string }) => i.code === 'date_unavailable'), nye.data.issues)
const pk = await call('api/v1/quote', { date: '2027-01-13', startTime: '09:00', endTime: '12:00', guests: 20, spaceId: 'v_1774878922902', packageId: 'pkg_day_delegate', menus: [{ menuId: 'cc1', qty: 20 }] }, H)
check('package: 20 × €35 with hall and coffee included', pk.data.totals?.gross === 700 && pk.data.issues?.length === 0, pk.data)
// Fees and rules (dev-stack demo): automatic late-night fee after midnight, 3-day lead time rule, switched-off fee ignored.
const late = await call('api/v1/quote', { date: '2027-01-15', startTime: '19:00', endTime: '02:00', guests: 60, spaceId: 'v_1774966243624' }, H)
const fee = late.data.lines?.find((l: { ref: string }) => l.ref === 'fee:fee_late')
check('automatic fee: €100 per hour after midnight (2h = €200)', fee?.gross === 200 && fee?.qty === 2, late.data.lines)
const soon = await call('api/v1/quote', { date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), startTime: '10:00', endTime: '12:00', guests: 20, spaceId: 'v_1774878922902' }, H)
check('rule: lead time blocks tomorrow', soon.data.issues?.some((i: { code: string; ref: string }) => i.code === 'rule_unavailable' && i.ref === 'rule_lead'), soon.data.issues)
const wed = await call('api/v1/quote', { date: '2027-01-13', startTime: '10:00', endTime: '12:00', guests: 20, spaceId: 'v_1774878922902' }, H)
check('a fee that is switched off never prices', !wed.data.lines?.some((l: { ref: string }) => l.ref === 'fee:fee_weekday'), wed.data.lines)
const inq = await call('api/v1/inquiries', { firstName: 'Ana', lastName: 'K', email: 'ana@x.bg', guests: 40 }, H)
check('API creates inquiry with client link', inq.status === 201 && inq.data.clientUrl.includes('/i/'), inq.data)

const mcp = (m: unknown) => call('mcp', m, { authorization: `Bearer ${key}` })
const init = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } } })
check('MCP initialize', init.data.result?.serverInfo?.name === 'formjoe', init.data)
const tools = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
check('MCP lists 5 tools', tools.data.result?.tools?.length === 5)
const search = await mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'search_spaces', arguments: { date: '2027-03-12', startTime: '10:00', endTime: '16:00', guests: 60 } } })
check('MCP search_spaces returns fitting spaces', search.data.result?.structuredContent?.[0]?.fits === true, search.data.result?.structuredContent?.[0])
const note = await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' })
check('MCP notification → 202', note.status === 202)

// Team access: invite at a level, change it, and Sales can't change the setup.
const TID = 't_kitchen59'
const as = (sub: string) => ({ authorization: `Bearer x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.x` })
const tinv = await call('staff/team/invite', { tenantId: TID, email: 'new.sales@kitchen59.test', role: 'sales' }, auth)
check('invite at Sales level', tinv.status === 201 && tinv.data?.role === 'sales' && typeof tinv.data?.token === 'string', tinv.data)
const reinv = await call('staff/team/invite', { tenantId: TID, email: 'New.Sales@kitchen59.test', role: 'manager' }, auth)
check('inviting the same email again updates the one invite', reinv.status === 200 && reinv.data?.id === tinv.data?.id && reinv.data?.role === 'manager', reinv.data)
const peek = await call(`public/invite/${tinv.data?.token}`)
check('invite preview shows venue, email and level', peek.data?.valid === true && peek.data?.email === 'new.sales@kitchen59.test' && peek.data?.role === 'editor', peek.data)
const maria = as('22222222-2222-2222-2222-222222222222')
const toSales = await call('staff/team/role', { tenantId: TID, userId: '22222222-2222-2222-2222-222222222222', role: 'sales' }, auth)
check('the owner changes a member to Sales', toSales.data?.ok === true, toSales.data)
const blocked = await call('staff/setup/extract', { tenantId: TID, name: 'x.txt', text: 'hello', focus: 'spaces' }, maria)
check('Sales cannot use the setup assistant', blocked.status === 403, blocked)
const noInvite = await call('staff/team/invite', { tenantId: TID, email: 'x@y.test', role: 'manager' }, maria)
check('Sales cannot invite people', noInvite.status === 403, noInvite)
const notOwner = await call('staff/team/role', { tenantId: TID, userId: '11111111-1111-1111-1111-111111111111', role: 'sales' }, maria)
check('only the owner changes access', notOwner.status === 403, notOwner)
await call('staff/team/role', { tenantId: TID, userId: '22222222-2222-2222-2222-222222222222', role: 'manager' }, auth)
await call('staff/team/cancel-invite', { tenantId: TID, inviteId: tinv.data?.id }, auth)

// Before launch: a login nobody invited is closed again; team members never are.
const owner = await call('staff/account/close-unused', {}, { authorization: `Bearer ${JWT}` })
check('a venue owner is never closed', owner.data?.closed === false, owner.data)
const member = await call('staff/account/close-unused', {}, as('22222222-2222-2222-2222-222222222222'))
check('a team member is never closed', member.data?.closed === false, member.data)
const tester = await call('staff/account/close-unused', { early: true }, as('33333333-3333-3333-3333-333333333333'))
check('an early tester is kept', tester.data?.closed === false, tester.data)
const stranger = await call('staff/account/close-unused', {}, as('33333333-3333-3333-3333-333333333333'))
check('an uninvited Google login is closed', stranger.data?.closed === true, stranger.data)

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
