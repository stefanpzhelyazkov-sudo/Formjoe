import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fn } from '../lib/api'
import { money } from '../lib/format'
import { supabase } from '../lib/supabase'
import { Drawer, Label, PageHead, STATUS_STYLE } from '../ui/fields'
import { useCatalog, useSession } from './session'

interface Row {
  id: string
  status: string
  first_name: string | null
  last_name: string | null
  company: string | null
  email: string | null
  event_date: string | null
  guests: number | null
  source: string
  created_at: string
  current_offer_version: number | null
  is_preview: boolean
  offers: { totals: { gross: number } ; version: number }[]
}

const FILTERS = [
  ['open', 'Open', ['draft', 'in_progress', 'submitted', 'payment_pending']],
  ['submitted', 'Offers to review', ['submitted', 'payment_pending']],
  ['confirmed', 'Confirmed', ['confirmed']],
  ['all', 'All', null],
] as const

export function Inquiries() {
  const { tenant } = useSession()
  const [rows, setRows] = useState<Row[]>([])
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('open')
  const [creating, setCreating] = useState(false)
  const [showPreviews, setShowPreviews] = useState(false)

  const load = useCallback(async () => {
    if (!tenant) return
    let q = supabase.from('inquiries').select('id,status,first_name,last_name,company,email,event_date,guests,source,created_at,current_offer_version,is_preview,offers(totals,version)').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(200)
    const f = FILTERS.find((x) => x[0] === filter)![2]
    if (f) q = q.in('status', f as unknown as string[])
    if (!showPreviews) q = q.eq('is_preview', false)
    const { data } = await q
    setRows((data as Row[]) ?? [])
  }, [tenant, filter, showPreviews])
  useEffect(() => { load() }, [load])

  return (
    <div>
      <PageHead title="Inquiries" sub="Every client conversation and offer." actions={<button className="btn btn-primary" onClick={() => setCreating(true)}>New client link</button>} />
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {FILTERS.map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)} className={`chip !text-sm !px-3 !py-1.5 ${filter === k ? '!bg-ink !text-paper' : ''}`}>{label}</button>
        ))}
        <label className="ml-auto text-sm text-soft flex items-center gap-2"><input type="checkbox" checked={showPreviews} onChange={(e) => setShowPreviews(e.target.checked)} /> Show test runs</label>
      </div>
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-left text-soft bg-cream/60">
            <tr><th className="px-4 py-3 font-medium">Client</th><th className="px-4 py-3 font-medium">Event</th><th className="px-4 py-3 font-medium hidden md:table-cell">Source</th><th className="px-4 py-3 font-medium text-right">Offer</th><th className="px-4 py-3 font-medium">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => {
              const latest = [...(r.offers ?? [])].sort((a, b) => b.version - a.version)[0]
              return (
                <tr key={r.id} className="hover:bg-cream/40">
                  <td className="px-4 py-3"><Link to={`/app/inquiries/${r.id}`} className="font-medium hover:underline">{[r.first_name, r.last_name].filter(Boolean).join(' ') || r.email || 'New visitor'}</Link><div className="text-soft">{r.company}</div></td>
                  <td className="px-4 py-3">{r.event_date ?? '—'}<div className="text-soft">{r.guests ? `${r.guests} guests` : ''}</div></td>
                  <td className="px-4 py-3 hidden md:table-cell text-soft">{r.is_preview ? 'test' : r.source}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{latest ? <>{money(latest.totals.gross)}<div className="text-soft">v{latest.version}</div></> : '—'}</td>
                  <td className="px-4 py-3"><span className={`chip ${STATUS_STYLE[r.status]}`}>{r.status.replace('_', ' ')}</span></td>
                </tr>
              )
            })}
            {!rows.length && <tr><td colSpan={5} className="px-4 py-12 text-center text-soft">No inquiries here yet. Share your public link or create a client link.</td></tr>}
          </tbody>
        </table>
      </div>
      {creating && <NewLink onClose={() => { setCreating(false); load() }} />}
    </div>
  )
}

function NewLink({ onClose }: { onClose: () => void }) {
  const { tenant } = useSession()
  const { catalog } = useCatalog()
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', company: '', date: '', startTime: '09:00', endTime: '17:00', guests: '', spaceId: '', locale: 'en', fnbOnly: false, send: true })
  const [result, setResult] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })
  const create = async () => {
    setErr(null)
    try {
      const r = await fn<{ url: string }>('staff', 'links', {
        body: { tenantId: tenant!.id, ...f, guests: Number(f.guests) || undefined, spaceId: f.spaceId || undefined, scope: f.fnbOnly ? ['basics', 'fnb'] : undefined },
      })
      setResult(r.url)
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  return (
    <Drawer title="New client link" onClose={onClose} footer={result ? <button className="btn btn-primary ml-auto" onClick={onClose}>Done</button> : <><span className="text-bad text-sm">{err}</span><button className="btn btn-primary" onClick={create}>{f.send ? 'Create and email' : 'Create link'}</button></>}>
      {result ? (
        <div className="space-y-3">
          <p>The link is ready{f.send ? ' and was emailed to the client' : ''}.</p>
          <div className="flex gap-2"><input className="field" readOnly value={result} /><button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(result)}>Copy</button></div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label><Label>First name</Label><input className="field" value={f.firstName} onChange={set('firstName')} /></label>
            <label><Label>Last name</Label><input className="field" value={f.lastName} onChange={set('lastName')} /></label>
            <label className="col-span-2"><Label>Email</Label><input className="field" type="email" value={f.email} onChange={set('email')} /></label>
            <label className="col-span-2"><Label>Company</Label><input className="field" value={f.company} onChange={set('company')} /></label>
            <label><Label>Date</Label><input className="field" type="date" value={f.date} onChange={set('date')} /></label>
            <label><Label>Guests</Label><input className="field" inputMode="numeric" value={f.guests} onChange={set('guests')} /></label>
            <label><Label>From</Label><input className="field" type="time" value={f.startTime} onChange={set('startTime')} /></label>
            <label><Label>To</Label><input className="field" type="time" value={f.endTime} onChange={set('endTime')} /></label>
            <label className="col-span-2"><Label hint="optional — pre-select for the client">Space</Label>
              <select className="field" value={f.spaceId} onChange={set('spaceId')}><option value="">Let the client choose</option>{catalog?.spaces.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name.en ?? s.name.bg}</option>)}</select>
            </label>
            <label><Label>Language</Label><select className="field" value={f.locale} onChange={set('locale')}><option value="en">English</option><option value="bg">Български</option></select></label>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.fnbOnly} onChange={set('fnbOnly')} /> Food and drinks only (you've agreed the space already)</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.send} onChange={set('send')} /> Email the link to the client</label>
        </>
      )}
    </Drawer>
  )
}
