import { useCallback, useEffect, useState } from 'react'
import { SUPABASE_URL, supabase } from '../lib/supabase'
import { PageHead } from '../ui/fields'
import { useSession } from './session'

export function Developers() {
  const { tenant } = useSession()
  const [keys, setKeys] = useState<{ id: string; name: string; prefix: string; last_used_at: string | null; revoked_at: string | null }[]>([])
  const [name, setName] = useState('')
  const [fresh, setFresh] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(async () => {
    if (!tenant) return
    const { data } = await supabase.from('api_keys').select('id,name,prefix,last_used_at,revoked_at').eq('tenant_id', tenant.id).order('created_at', { ascending: false })
    setKeys(data ?? [])
  }, [tenant])
  useEffect(() => { load() }, [load])
  if (!tenant) return null
  const origin = location.origin
  const embed = `<div id="formjoe"></div>\n<script src="${origin}/embed.js" data-venue="${tenant.slug}" async></script>`
  const mcpUrl = `${SUPABASE_URL}/functions/v1/mcp`
  const apiUrl = `${SUPABASE_URL}/functions/v1/api/v1`
  const create = async () => {
    setErr(null)
    const { data, error } = await supabase.rpc('create_api_key', { p_tenant: tenant.id, p_name: name || 'API key' })
    if (error) return setErr(error.message)
    setFresh(data as string)
    setName('')
    load()
  }
  const Copy = ({ text }: { text: string }) => <button className="btn btn-ghost !py-1 !px-3 text-sm" onClick={() => navigator.clipboard.writeText(text)}>Copy</button>
  return (
    <div className="max-w-3xl space-y-8">
      <PageHead title="API, MCP and embed" sub="Put your booking flow on your own website, connect your systems, and let AI agents book you." />
      <section className="card p-5 space-y-3">
        <h2 className="font-display text-xl">Public link</h2>
        <div className="flex gap-2"><input className="field" readOnly value={`${origin}/${tenant.slug}`} /><Copy text={`${origin}/${tenant.slug}`} /></div>
      </section>
      <section className="card p-5 space-y-3">
        <h2 className="font-display text-xl">Embed on your website</h2>
        <p className="text-sm text-soft">Paste this where the booking flow should appear. Add your website's address under Settings → Allowed websites.</p>
        <pre className="bg-cream rounded-xl p-3 text-xs overflow-auto">{embed}</pre>
        <Copy text={embed} />
      </section>
      <section className="card p-5 space-y-3">
        <h2 className="font-display text-xl">API keys</h2>
        {tenant.role !== 'owner' ? <p className="text-sm text-soft">Only owners can manage API keys.</p> : (
          <div className="flex gap-2"><input className="field" placeholder="Key name, e.g. Website" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn btn-primary" onClick={create}>Create key</button></div>
        )}
        {err && <p className="text-bad text-sm">{err}</p>}
        {fresh && <div className="rounded-xl bg-ok-soft p-3 text-sm"><div className="font-medium text-ok">Copy this key now. It won't be shown again.</div><div className="flex gap-2 mt-2"><input className="field font-mono text-xs" readOnly value={fresh} /><Copy text={fresh} /></div></div>}
        <ul className="divide-y divide-line text-sm">
          {keys.map((k) => (
            <li key={k.id} className="py-2 flex items-center justify-between">
              <span>{k.name} <span className="font-mono text-soft">{k.prefix}…</span> {k.revoked_at && <span className="chip !bg-bad-soft !text-bad">revoked</span>}</span>
              <span className="flex items-center gap-3 text-soft">{k.last_used_at ? `used ${new Date(k.last_used_at).toLocaleDateString()}` : 'never used'}{!k.revoked_at && tenant.role === 'owner' && <button className="text-bad" onClick={async () => { await supabase.from('api_keys').update({ revoked_at: new Date().toISOString() }).eq('id', k.id); load() }}>Revoke</button>}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card p-5 space-y-3">
        <h2 className="font-display text-xl">MCP server (AI agents)</h2>
        <p className="text-sm text-soft">Add this as a remote MCP server in Claude or any MCP client, with an API key as the Bearer token. Tools: get_venue_catalog, search_spaces, quote_event, create_inquiry, get_inquiry_status.</p>
        <div className="flex gap-2"><input className="field font-mono text-xs" readOnly value={mcpUrl} /><Copy text={mcpUrl} /></div>
      </section>
      <section className="card p-5 space-y-3">
        <h2 className="font-display text-xl">REST API</h2>
        <pre className="bg-cream rounded-xl p-3 text-xs overflow-auto">{`curl ${apiUrl}/catalog -H "x-api-key: fj_live_…"
curl ${apiUrl}/quote -H "x-api-key: fj_live_…" -H "content-type: application/json" \\
  -d '{"date":"2027-03-12","startTime":"09:00","endTime":"17:00","guests":40,"spaceId":"…"}'`}</pre>
        <p className="text-sm text-soft">Endpoints: GET /catalog · POST /spaces/search · POST /quote · POST /inquiries · GET /inquiries/:id</p>
      </section>
    </div>
  )
}
