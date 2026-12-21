import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { money } from '../lib/format'
import { supabase } from '../lib/supabase'
import { PageHead, STATUS_STYLE } from '../ui/fields'
import { useSession } from './session'
import { HandledBy, matchesPerson, PersonFilterSelect, useTeam, type PersonFilter } from './people'
import { NewLinkDrawer } from './Links'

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
  assigned_to: string | null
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
  const [who, setWho] = useState<PersonFilter>('everyone')
  const { me } = useTeam()

  const load = useCallback(async () => {
    if (!tenant) return
    let q = supabase.from('inquiries').select('id,status,first_name,last_name,company,email,event_date,guests,source,created_at,current_offer_version,is_preview,assigned_to,offers(totals,version)').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(200)
    const f = FILTERS.find((x) => x[0] === filter)![2]
    if (f) q = q.in('status', f)
    if (!showPreviews) q = q.eq('is_preview', false)
    const { data } = await q
    setRows((data as Row[]) ?? [])
  }, [tenant, filter, showPreviews])
  useEffect(() => { load() }, [load])

  return (
    <div>
      <PageHead eyebrow="Client book" title="Inquiries" sub="Every client conversation and offer." actions={<button className="btn btn-primary" onClick={() => setCreating(true)}>New client link</button>} />
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {FILTERS.map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)} className={`tab ${filter === k ? 'tab-on' : ''}`}>{label}</button>
        ))}
        <span className="ml-auto" />
        <PersonFilterSelect value={who} onChange={setWho} />
        <label className="text-sm text-soft flex items-center gap-2"><input type="checkbox" checked={showPreviews} onChange={(e) => setShowPreviews(e.target.checked)} /> Show test runs</label>
      </div>
      {/* Phones: one card per request. */}
      <div className="sm:hidden space-y-2">
        {rows.filter((r) => matchesPerson(r.assigned_to, who, me)).map((r) => {
          const latest = [...(r.offers ?? [])].sort((a, b) => b.version - a.version)[0]
          return (
            <Link key={r.id} to={`/app/inquiries/${r.id}`} className="card block p-4 active:bg-voice-soft">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{[r.first_name, r.last_name].filter(Boolean).join(' ') || r.email || 'New visitor'}</div>
                  {r.company && <div className="text-sm text-soft truncate">{r.company}</div>}
                </div>
                <span className={`chip shrink-0 ${STATUS_STYLE[r.status]}`}>{r.status.replace('_', ' ')}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3 text-sm">
                <span className="text-soft">{[r.event_date, r.guests ? `${r.guests} guests` : ''].filter(Boolean).join(' · ') || 'No date yet'}</span>
                <span className="tabular-nums font-medium">{latest ? money(latest.totals.gross) : ''}</span>
              </div>
              <div className="mt-2"><HandledBy userId={r.assigned_to} /></div>
            </Link>
          )
        })}
        {!rows.filter((r) => matchesPerson(r.assigned_to, who, me)).length && <div className="card px-4 py-10 text-center text-soft">No inquiries here yet. Share your public link or create a client link.</div>}
      </div>
      <div className="card overflow-hidden hidden sm:block">
        <table className="w-full text-[14.5px]">
          <thead className="text-left text-soft bg-voice-soft text-[12.5px] uppercase tracking-[0.1em]">
            <tr><th className="px-4 py-3 font-bold">Client</th><th className="px-4 py-3 font-bold">Event</th><th className="px-4 py-3 font-bold hidden md:table-cell">Source</th><th className="px-4 py-3 font-bold text-right">Offer</th><th className="px-4 py-3 font-bold">Status</th><th className="px-4 py-3 font-bold hidden lg:table-cell">Handled by</th></tr>
          </thead>
          <tbody className="divide-y divide-[#e3e6ec]">
            {rows.filter((r) => matchesPerson(r.assigned_to, who, me)).map((r) => {
              const latest = [...(r.offers ?? [])].sort((a, b) => b.version - a.version)[0]
              return (
                <tr key={r.id} className="hover:bg-voice-soft">
                  <td className="px-4 py-3"><Link to={`/app/inquiries/${r.id}`} className="font-medium hover:underline">{[r.first_name, r.last_name].filter(Boolean).join(' ') || r.email || 'New visitor'}</Link><div className="text-soft">{r.company}</div></td>
                  <td className="px-4 py-3">{r.event_date ?? '—'}<div className="text-soft">{r.guests ? `${r.guests} guests` : ''}</div></td>
                  <td className="px-4 py-3 hidden md:table-cell text-soft">{r.is_preview ? 'test' : r.source}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{latest ? <>{money(latest.totals.gross)}<div className="text-soft">v{latest.version}</div></> : '—'}</td>
                  <td className="px-4 py-3"><span className={`chip ${STATUS_STYLE[r.status]}`}>{r.status.replace('_', ' ')}</span></td>
                  <td className="px-4 py-3 hidden lg:table-cell"><HandledBy userId={r.assigned_to} /></td>
                </tr>
              )
            })}
            {!rows.filter((r) => matchesPerson(r.assigned_to, who, me)).length && <tr><td colSpan={6} className="px-4 py-12 text-center text-soft">No inquiries here yet. Share your public link or create a client link.</td></tr>}
          </tbody>
        </table>
      </div>
      {creating && <NewLinkDrawer onClose={() => { setCreating(false); load() }} />}
    </div>
  )
}
