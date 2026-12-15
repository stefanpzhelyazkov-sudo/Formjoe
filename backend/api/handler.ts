/**
 * Public REST API v1 (per-venue API key: header `x-api-key: fj_live_…` or `Authorization: Bearer …`).
 *   GET  /api/v1/catalog?lang=en|bg
 *   POST /api/v1/spaces/search   { date, startTime, endTime, guests }
 *   POST /api/v1/quote           Selection (see docs/API.md)
 *   POST /api/v1/inquiries       { firstName, lastName, email, … } → { id, clientUrl }
 *   GET  /api/v1/inquiries/:id
 */
import { opCatalog, opCreateInquiry, opGetInquiry, opQuote, opSearchSpaces } from '../_shared/agent-api.ts'
import { body, HttpError, json, segments, wrap } from '../_shared/http.ts'
import { apiKeyTenant } from '../_shared/store.ts'

export const handler = wrap(async (req) => {
  const { tenantId, scopes } = await apiKeyTenant(req)
  const [v, res, id] = segments(req, 'api')
  if (v !== 'v1') throw new HttpError(404, 'Use /api/v1/…', 'not_found')
  const need = (s: string) => {
    if (!scopes.includes(s)) throw new HttpError(403, `API key lacks scope ${s}.`, 'forbidden')
  }
  if (req.method === 'GET' && res === 'catalog') {
    need('catalog:read')
    const lang = new URL(req.url).searchParams.get('lang')
    return json(await opCatalog(tenantId, lang === 'bg' ? 'bg' : lang === 'en' ? 'en' : undefined))
  }
  if (req.method === 'POST' && res === 'spaces' && id === 'search') {
    need('catalog:read')
    return json({ results: await opSearchSpaces(tenantId, await body(req)) })
  }
  if (req.method === 'POST' && res === 'quote') {
    need('catalog:read')
    return json(await opQuote(tenantId, await body(req)))
  }
  if (res === 'inquiries') {
    need('inquiries:write')
    if (req.method === 'POST' && !id) return json(await opCreateInquiry(tenantId, 'api', await body(req)), 201)
    if (req.method === 'GET' && id) return json(await opGetInquiry(tenantId, id))
  }
  throw new HttpError(404, 'Not found.', 'not_found')
})
