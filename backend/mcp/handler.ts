/**
 * MCP server (Streamable HTTP transport, stateless, JSON responses).
 * Lets AI agents (Claude, ChatGPT, …) discover a venue, check fit, quote and create inquiries.
 * Auth: the venue's API key in `Authorization: Bearer fj_live_…` (or `x-api-key`).
 */
import { opCatalog, opCreateInquiry, opGetInquiry, opQuote, opSearchSpaces } from '../_shared/agent-api.ts'
import { CORS, HttpError, json, wrap } from '../_shared/http.ts'
import { apiKeyTenant } from '../_shared/store.ts'

const PROTOCOL = '2025-06-18'

const TOOLS = [
  {
    name: 'get_venue_catalog',
    description: 'Get the venue: event spaces (capacities per setup, availability), food & beverage, extras and rooms with prices.',
    inputSchema: { type: 'object', properties: { lang: { type: 'string', enum: ['en', 'bg'] } } },
  },
  {
    name: 'search_spaces',
    description: 'Find the spaces that fit an event (guest count and time window), best first, with reasons and a rent estimate.',
    inputSchema: {
      type: 'object',
      required: ['date', 'startTime', 'endTime', 'guests'],
      properties: { date: { type: 'string', description: 'YYYY-MM-DD' }, startTime: { type: 'string', description: 'HH:MM' }, endTime: { type: 'string', description: 'HH:MM' }, guests: { type: 'integer', minimum: 1 } },
    },
  },
  {
    name: 'quote_event',
    description: 'Price an exact event selection with the venue\'s pricing engine. Returns lines, VAT split, totals and any rule issues (capacity, minimums, hours).',
    inputSchema: {
      type: 'object',
      required: ['date', 'startTime', 'endTime', 'guests'],
      properties: {
        date: { type: 'string' }, startTime: { type: 'string' }, endTime: { type: 'string' }, guests: { type: 'integer' },
        spaceId: { type: 'string' }, setupStyleId: { type: 'string' }, overtimeHours: { type: 'integer' },
        items: { type: 'array', items: { type: 'object', required: ['itemId', 'qty'], properties: { itemId: { type: 'string' }, qty: { type: 'integer' } } } },
        menus: { type: 'array', items: { type: 'object', required: ['menuId'], properties: { menuId: { type: 'string' }, qty: { type: 'integer' }, dishIds: { type: 'array', items: { type: 'string' } } } } },
        extras: { type: 'array', items: { type: 'object', required: ['extraId', 'qty'], properties: { extraId: { type: 'string' }, optionId: { type: 'string' }, qty: { type: 'integer' } } } },
        rooms: { type: 'array', items: { type: 'object', required: ['roomTypeId', 'occupancy', 'rooms', 'nights'], properties: { roomTypeId: { type: 'string' }, occupancy: { type: 'string', enum: ['single', 'double'] }, rooms: { type: 'integer' }, nights: { type: 'integer' }, breakfast: { type: 'boolean' } } } },
      },
    },
  },
  {
    name: 'create_inquiry',
    description: 'Create an inquiry for a client and get their personal planning link (optionally emailed to them). The client confirms details and submits the offer themselves.',
    inputSchema: {
      type: 'object',
      required: ['firstName', 'lastName', 'email'],
      properties: {
        firstName: { type: 'string' }, lastName: { type: 'string' }, email: { type: 'string' }, company: { type: 'string' }, phone: { type: 'string' },
        date: { type: 'string' }, startTime: { type: 'string' }, endTime: { type: 'string' }, guests: { type: 'integer' }, brief: { type: 'string' },
        locale: { type: 'string', enum: ['en', 'bg'] }, sendEmail: { type: 'boolean' },
      },
    },
  },
  {
    name: 'get_inquiry_status',
    description: 'Status of an inquiry created earlier (and its latest offer total).',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' } } },
  },
]

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> }

async function call(tenantId: string, name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'get_venue_catalog': return opCatalog(tenantId, (args.lang as 'en' | 'bg') ?? undefined)
    case 'search_spaces': return opSearchSpaces(tenantId, args as never)
    case 'quote_event': return opQuote(tenantId, args as never)
    case 'create_inquiry': return opCreateInquiry(tenantId, 'mcp', args as never)
    case 'get_inquiry_status': return opGetInquiry(tenantId, String(args.id))
    default: throw new HttpError(400, `Unknown tool ${name}`, 'unknown_tool')
  }
}

async function handleRpc(tenantId: string, m: Rpc) {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id ?? null, result })
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } })
  switch (m.method) {
    case 'initialize':
      return ok({ protocolVersion: (m.params?.protocolVersion as string) ?? PROTOCOL, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'formjoe', version: '2.0.0' }, instructions: 'Use search_spaces, then quote_event to price exactly, then create_inquiry to hand the client a planning link. Never quote prices yourself — use quote_event.' })
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools: TOOLS })
    case 'tools/call': {
      const name = String(m.params?.name)
      try {
        const result = await call(tenantId, name, (m.params?.arguments as Record<string, unknown>) ?? {})
        return ok({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result, isError: false })
      } catch (e) {
        return ok({ content: [{ type: 'text', text: (e as Error).message }], isError: true })
      }
    }
    default:
      return m.id === undefined ? null : fail(-32601, `Method not found: ${m.method}`)
  }
}

export const handler = wrap(async (req) => {
  if (req.method === 'GET') return new Response('FormJoe MCP endpoint. POST JSON-RPC here.', { status: 405, headers: { ...CORS, allow: 'POST' } })
  if (req.method === 'DELETE') return new Response(null, { status: 204, headers: CORS })
  const { tenantId } = await apiKeyTenant(req)
  const payload = await req.json().catch(() => null)
  if (!payload) return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400)
  const batch = Array.isArray(payload) ? payload : [payload]
  const results = (await Promise.all(batch.map((m: Rpc) => handleRpc(tenantId, m)))).filter(Boolean)
  if (!results.length) return new Response(null, { status: 202, headers: CORS })
  return json(Array.isArray(payload) ? results : results[0], 200, { 'mcp-protocol-version': PROTOCOL })
})
