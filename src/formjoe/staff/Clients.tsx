import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { fullName, linkState, stageOf, STAGE_LABEL, type Stage } from '@domain/crm.ts'
import { money } from '../lib/format'
import { table } from '../lib/supabase'
import { Drawer, Label, PageHead } from '../ui/fields'
import { ago, fmtDate, LINK_STATE, Links, NewLinkDrawer } from './Links'
import { useSession } from './session'
import { HandledBy, matchesPerson, PersonFilterSelect, useTeam, type PersonFilter } from './people'
import { Timeline } from './Timeline'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export const STAGE_STYLE: Record<Stage, string> = {
  lead: 'chip-option',
  offer_sent: 'chip-pending',
  changes: 'chip-selected',
  accepted: 'chip-pay',
  won: 'chip-ok',
  lost: 'chip-off',
}

const latestOf = (offers?: Row[]) => [...(offers ?? [])].sort((a, b) => b.version - a.version)[0]

/** The client book: every person who asked for an offer or got a link, with their company. */
export function Clients() {
  const { tenant } = useSession()
  const [params, setParams] = useSearchParams()
  const tab = (['people', 'companies', 'links'].includes(params.get('tab') ?? '') ? params.get('tab') : 'people') as 'people' | 'companies' | 'links'
  const setTab = (t: string) => setParams(t === 'people' ? {} : { tab: t }, { replace: true })
  const [linkFor, setLinkFor] = useState<Row | null>(null)
  const [justAdded, setJustAdded] = useState<Row | null>(null)
  const [contacts, setContacts] = useState<Row[]>([])
  const [companies, setCompanies] = useState<Row[]>([])
  const [inqs, setInqs] = useState<Row[]>([])
  const [q, setQ] = useState('')
  const [who, setWho] = useState<PersonFilter>('everyone')
  const { me } = useTeam()
  const [edit, setEdit] = useState<Row | null>(null)

  const load = useCallback(async () => {
    if (!tenant) return
    const [c, co, i] = await Promise.all([
      table('contacts').select('*, companies(name)').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(1000),
      table('companies').select('*').eq('tenant_id', tenant.id).order('name').limit(1000),
      table('inquiries').select('id,contact_id,company_id,status,source,assigned_to,accepted_at,value_gross,updated_at,created_at,expires_at,revoked_at,archived_at,opened_at,submitted_at,offers(status,expires_at,version)').eq('tenant_id', tenant.id).eq('is_preview', false).limit(2000),
    ])
    setContacts(c.data ?? [])
    setCompanies(co.data ?? [])
    setInqs(i.data ?? [])
  }, [tenant])
  useEffect(() => { load() }, [load])

  const now = new Date().toISOString()
  const stats = useMemo(() => {
    const by = new Map<string, { requests: number; won: number; open: number; last?: string }>()
    const add = (key: string | null, r: Row) => {
      if (!key) return
      const s = by.get(key) ?? { requests: 0, won: 0, open: 0 }
      const stage = stageOf(r as never, latestOf(r.offers) as never, now)
      s.requests++
      if (stage === 'won') s.won += r.value_gross ?? 0
      if (['offer_sent', 'changes', 'accepted'].includes(stage)) s.open += r.value_gross ?? 0
      if (!s.last || r.updated_at > s.last) s.last = r.updated_at
      by.set(key, s)
    }
    for (const r of inqs) {
      add(r.contact_id, r)
      add(r.company_id ? `co:${r.company_id}` : null, r)
    }
    return by
  }, [inqs, now])

  const needle = q.trim().toLowerCase()
  // Who handles a client: whoever handles their latest request, else whoever owns the client.
  const handlerOf = (c: Row) => inqs.filter((r) => r.contact_id === c.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0]?.assigned_to ?? c.owner_id ?? null
  const people = contacts.filter((c) => matchesPerson(handlerOf(c), who, me)).filter((c) => !needle || [c.first_name, c.last_name, c.email, c.companies?.name, ...(c.tags ?? [])].some((x) => x?.toLowerCase().includes(needle)))
  const orgs = companies.filter((c) => !needle || c.name.toLowerCase().includes(needle))

  return (
    <div>
      <PageHead
        eyebrow="Client book" title="Clients"
        sub="Everyone who asked for an offer or got a link from you, with their company, requests and history. New clients are added automatically when they submit."
        actions={<div className="flex gap-2"><button className="btn btn-ghost" onClick={() => setLinkFor({})}>New link</button><button className="btn btn-primary" onClick={() => setEdit({ tenant_id: tenant?.id, tags: [] })}>New client</button></div>}
      />
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button onClick={() => setTab('people')} className={`tab ${tab === 'people' ? 'tab-on' : ''}`}>People {contacts.length}</button>
        <button onClick={() => setTab('companies')} className={`tab ${tab === 'companies' ? 'tab-on' : ''}`}>Companies {companies.length}</button>
        <button onClick={() => setTab('links')} className={`tab ${tab === 'links' ? 'tab-on' : ''}`}>All links {inqs.filter((r) => r.source === 'link').length}</button>
        {tab === 'people' && <><span className="ml-auto" /><PersonFilterSelect value={who} onChange={setWho} /></>}
        {tab !== 'links' && <input className={`field w-full sm:!w-64 !py-1.5 !rounded-full ${tab === 'companies' ? 'ml-auto' : ''}`} placeholder="Search name, email, company or tag" value={q} onChange={(e) => setQ(e.target.value)} />}
      </div>
      {justAdded && (
        <div className="rounded-[14px] bg-accent-soft px-4 py-3 mb-4 flex flex-wrap items-center gap-3">
          <span className="flex-1"><b>{fullName(justAdded) || justAdded.email}</b> was added. Send them a link to build their offer?</span>
          <button className="btn btn-primary !min-h-[40px] !py-1.5" onClick={() => { setLinkFor(justAdded); setJustAdded(null) }}>Send a link now</button>
          <button className="text-sm underline text-soft" onClick={() => setJustAdded(null)}>Not now</button>
        </div>
      )}
      {tab === 'links' ? <Links embedded /> : <div className="card overflow-hidden">
        <table className="w-full text-[14.5px]">
          <thead className="text-left text-soft bg-voice-soft text-[12.5px] uppercase tracking-[0.1em]">
            <tr>
              <th className="px-4 py-3 font-bold">{tab === 'people' ? 'Client' : 'Company'}</th>
              <th className="px-4 py-3 font-bold hidden sm:table-cell">Latest</th>
              <th className="px-4 py-3 font-bold text-right">Requests</th>
              <th className="px-4 py-3 font-bold text-right hidden md:table-cell">Open offers</th>
              <th className="px-4 py-3 font-bold text-right hidden md:table-cell">Confirmed</th>
              <th className="px-4 py-3 font-bold hidden md:table-cell">Last activity</th>
              {tab === 'people' && <th className="px-4 py-3 font-bold hidden lg:table-cell">Handled by</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e3e6ec]">
            {tab === 'people'
              ? people.map((c) => {
                  const s = stats.get(c.id)
                  return (
                    <tr key={c.id} className="hover:bg-voice-soft">
                      <td className="px-4 py-3">
                        <Link to={`/app/clients/${c.id}`} className="font-medium hover:underline">{fullName(c)}</Link>
                        <div className="text-soft">{[c.companies?.name, c.email].filter(Boolean).join(' · ')}</div>
                        {c.tags?.length > 0 && <div className="mt-1 flex gap-1">{c.tags.map((t: string) => <span key={t} className="chip !text-xs">{t}</span>)}</div>}
                      </td>
                      <td className="px-4 py-3 hidden sm:table-cell">
                        {(() => {
                          const last = inqs.filter((r) => r.contact_id === c.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0]
                          if (!last) return <button className="pill !text-[13px] !py-0.5 !px-3" onClick={() => setLinkFor(c)}>+ Send a link</button>
                          if (last.source === 'link') { const st = LINK_STATE[linkState(last as never, now)]; return <span className={`chip ${st.cls}`}>{st.label}</span> }
                          const stage = stageOf(last as never, latestOf(last.offers) as never, now)
                          return <span className={`chip ${STAGE_STYLE[stage]}`}>{STAGE_LABEL[stage]}</span>
                        })()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{s?.requests ?? 0}</td>
                      <td className="px-4 py-3 text-right tabular-nums hidden md:table-cell">{s?.open ? money(s.open) : '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums hidden md:table-cell">{s?.won ? money(s.won) : '—'}</td>
                      <td className="px-4 py-3 text-soft hidden md:table-cell">{s?.last ? ago(s.last) : ago(c.created_at)}</td>
                      <td className="px-4 py-3 hidden lg:table-cell"><HandledBy userId={handlerOf(c)} /></td>
                    </tr>
                  )
                })
              : orgs.map((co) => {
                  const s = stats.get(`co:${co.id}`)
                  const people = contacts.filter((c) => c.company_id === co.id)
                  return (
                    <tr key={co.id} className="hover:bg-voice-soft">
                      <td className="px-4 py-3">
                        <span className="font-medium">{co.name}</span>
                        <div className="text-soft">{people.map((p) => <Link key={p.id} to={`/app/clients/${p.id}`} className="hover:underline mr-2">{fullName(p)}</Link>)}</div>
                        {co.invoicing?.vatNumber && <div className="text-xs text-mute">VAT {co.invoicing.vatNumber}</div>}
                      </td>
                      <td className="px-4 py-3 hidden sm:table-cell" />
                      <td className="px-4 py-3 text-right tabular-nums">{s?.requests ?? 0}</td>
                      <td className="px-4 py-3 text-right tabular-nums hidden md:table-cell">{s?.open ? money(s.open) : '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums hidden md:table-cell">{s?.won ? money(s.won) : '—'}</td>
                      <td className="px-4 py-3 text-soft hidden md:table-cell">{s?.last ? ago(s.last) : '—'}</td>
                    </tr>
                  )
                })}
            {(tab === 'people' ? !people.length : !orgs.length) && <tr><td colSpan={6} className="px-4 py-12 text-center text-soft">No clients yet. They appear here when someone submits a request or gets a link.</td></tr>}
          </tbody>
        </table>
      </div>}
      {edit && <ContactEditor initial={edit} companies={companies} onClose={async (saved) => { const wasNew = !edit.id; setEdit(null); if (saved) { await load(); if (wasNew && typeof saved === 'object') setJustAdded(saved) } }} />}
      {linkFor && <NewLinkDrawer contact={linkFor.id ? { id: linkFor.id, first_name: linkFor.first_name, last_name: linkFor.last_name, email: linkFor.email, companies: linkFor.companies ?? null } : undefined} onClose={() => { setLinkFor(null); load() }} />}
    </div>
  )
}

function ContactEditor({ initial, companies, onClose }: { initial: Row; companies: Row[]; onClose: (saved: boolean | Row) => void }) {
  const { tenant } = useSession()
  const [c, setC] = useState<Row>({ ...initial })
  const [companyName, setCompanyName] = useState<string>(companies.find((x) => x.id === initial.company_id)?.name ?? '')
  const [tags, setTags] = useState((initial.tags ?? []).join(', '))
  const [err, setErr] = useState<string | null>(null)
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setC({ ...c, [k]: e.target.value })
  const save = async () => {
    setErr(null)
    if (!c.email?.trim() && !c.first_name?.trim()) return setErr('Add at least a name or an email.')
    let company_id = c.company_id ?? null
    const name = companyName.trim()
    if (!name) company_id = null
    else {
      const found = companies.find((x) => x.name.toLowerCase() === name.toLowerCase())
      if (found) company_id = found.id
      else {
        const { data, error } = await table('companies').insert({ tenant_id: tenant!.id, name }).select('id').single()
        if (error) return setErr(error.message)
        company_id = data.id
      }
    }
    const row = {
      tenant_id: tenant!.id, first_name: c.first_name?.trim() || null, last_name: c.last_name?.trim() || null, email: c.email?.trim().toLowerCase() || null,
      phone: c.phone?.trim() || null, job_title: c.job_title?.trim() || null, notes: c.notes || null, company_id,
      tags: tags.split(',').map((t: string) => t.trim()).filter(Boolean),
    }
    const { data: savedRow, error } = c.id ? await table('contacts').update(row).eq('id', c.id).select('*, companies(name)').single() : await table('contacts').insert(row).select('*, companies(name)').single()
    if (error) return setErr(error.message.includes('duplicate') ? 'A client with this email already exists.' : error.message)
    onClose(savedRow ?? true)
  }
  return (
    <Drawer title={c.id ? 'Edit client' : 'New client'} onClose={() => onClose(false)} footer={<><span className="text-bad text-sm">{err}</span><button className="btn btn-primary" onClick={save}>Save</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <label><Label>First name</Label><input className="field" value={c.first_name ?? ''} onChange={set('first_name')} /></label>
        <label><Label>Last name</Label><input className="field" value={c.last_name ?? ''} onChange={set('last_name')} /></label>
        <label className="col-span-2"><Label>Email</Label><input className="field" type="email" value={c.email ?? ''} onChange={set('email')} /></label>
        <label><Label>Phone</Label><input className="field" value={c.phone ?? ''} onChange={set('phone')} /></label>
        <label><Label>Job title</Label><input className="field" value={c.job_title ?? ''} onChange={set('job_title')} /></label>
        <label className="col-span-2"><Label>Company</Label><input className="field" list="fj-companies" value={companyName} onChange={(e) => setCompanyName(e.target.value)} /></label>
        <datalist id="fj-companies">{companies.map((x) => <option key={x.id} value={x.name} />)}</datalist>
        <label className="col-span-2"><Label hint="comma-separated, e.g. corporate, wedding, VIP">Tags</Label><input className="field" value={tags} onChange={(e) => setTags(e.target.value)} /></label>
        <label className="col-span-2"><Label>Notes</Label><textarea className="field min-h-24" value={c.notes ?? ''} onChange={set('notes')} /></label>
      </div>
    </Drawer>
  )
}

/** One client: their requests and links (several options side by side), company and invoicing, timeline. */
export function ClientDetail() {
  const { id = '' } = useParams()
  const { tenant } = useSession()
  const [c, setC] = useState<Row | null>(null)
  const [company, setCompany] = useState<Row | null>(null)
  const [companies, setCompanies] = useState<Row[]>([])
  const [inqs, setInqs] = useState<Row[]>([])
  const [edit, setEdit] = useState(false)
  const [linking, setLinking] = useState(false)
  const [inv, setInv] = useState<Row>({})
  const [saved, setSaved] = useState(false)

  const load = useCallback(async () => {
    if (!tenant) return
    const { data: contact } = await table('contacts').select('*').eq('id', id).single()
    setC(contact)
    const [{ data: i }, { data: co }, { data: all }] = await Promise.all([
      table('inquiries').select('id,token,label,source,status,event_date,guests,created_at,updated_at,expires_at,revoked_at,archived_at,opened_at,open_count,accepted_at,submitted_at,value_gross,is_preview,offers(status,expires_at,version)').eq('contact_id', id).order('created_at', { ascending: false }),
      contact?.company_id ? table('companies').select('*').eq('id', contact.company_id).single() : Promise.resolve({ data: null }),
      table('companies').select('id,name').eq('tenant_id', tenant.id).order('name'),
    ])
    setInqs((i ?? []).filter((x: Row) => !x.is_preview))
    setCompany(co)
    setInv(co?.invoicing ?? {})
    setCompanies(all ?? [])
  }, [id, tenant])
  useEffect(() => { load() }, [load])

  if (!c) return <div className="text-soft">Loading…</div>
  const now = new Date().toISOString()
  const saveInvoicing = async () => {
    if (!company) return
    await table('companies').update({ invoicing: inv }).eq('id', company.id)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <div className="space-y-6">
      <Link to="/app/clients" className="text-sm text-soft hover:text-ink">← Clients</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl">{fullName(c)}</h1>
          <p className="text-soft">{[c.job_title, company?.name, c.email, c.phone].filter(Boolean).join(' · ')}</p>
          {c.tags?.length > 0 && <div className="mt-2 flex gap-1">{c.tags.map((t: string) => <span key={t} className="chip !text-xs">{t}</span>)}</div>}
        </div>
        <div className="flex gap-2">
          <button className="btn btn-ghost" onClick={() => setEdit(true)}>Edit</button>
          {c.email && <a className="btn btn-ghost" href={`mailto:${c.email}`}>Email</a>}
          <button className="btn btn-primary" onClick={() => setLinking(true)}>New link for {c.first_name || 'this client'}</button>
        </div>
      </div>
      {c.notes && <p className="text-sm whitespace-pre-wrap max-w-3xl">{c.notes}</p>}

      <div className="grid lg:grid-cols-[1fr_380px] gap-6">
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <div className="px-5 pt-4 pb-2 flex items-baseline justify-between">
              <h2 className="font-display text-xl">Requests and links</h2>
              <span className="text-sm text-soft">Send several links to let the client compare options.</span>
            </div>
            <table className="w-full text-[14.5px]">
              <tbody className="divide-y divide-[#e3e6ec]">
                {inqs.map((r) => {
                  const stage = stageOf(r as never, latestOf(r.offers) as never, now)
                  const ls = linkState(r as never, now)
                  return (
                    <tr key={r.id} className="hover:bg-voice-soft">
                      <td className="px-5 py-3">
                        <Link to={`/app/inquiries/${r.id}`} className="font-medium hover:underline">{r.label || (r.event_date ? `Event on ${r.event_date}` : 'Request')}</Link>
                        <div className="text-soft">{[r.event_date, r.guests && `${r.guests} guests`, `created ${fmtDate(r.created_at)}`].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="px-3 py-3">{r.source === 'link' && <span className={`chip ${LINK_STATE[ls].cls}`}>{LINK_STATE[ls].label}</span>}</td>
                      <td className="px-3 py-3"><span className={`chip ${STAGE_STYLE[stage]}`}>{STAGE_LABEL[stage]}</span></td>
                      <td className="px-5 py-3 text-right tabular-nums">{r.value_gross ? money(r.value_gross) : '—'}</td>
                    </tr>
                  )
                })}
                {!inqs.length && <tr><td className="px-5 py-8 text-center text-soft">No requests yet. Send a link to get started.</td></tr>}
              </tbody>
            </table>
          </section>

          {company && (
            <section className="card p-5">
              <h2 className="font-display text-xl mb-1">{company.name}</h2>
              <p className="text-sm text-soft mb-3">Invoicing details, used on offers and invoices for this company.</p>
              <div className="grid grid-cols-2 gap-3">
                {[['legalName', 'Legal name', true], ['companyId', 'Company ID (EIK)'], ['vatNumber', 'VAT number'], ['address', 'Registered address', true], ['email', 'Invoices email', true]].map(([k, label, span]) => (
                  <label key={k as string} className={span ? 'col-span-2' : ''}><Label>{label as string}</Label><input className="field" value={inv[k as string] ?? ''} onChange={(e) => setInv({ ...inv, [k as string]: e.target.value })} onBlur={saveInvoicing} /></label>
                ))}
              </div>
              {saved && <p className="text-sm text-ok mt-2">Saved.</p>}
            </section>
          )}
        </div>
        <section className="card p-5">
          <h2 className="font-display text-xl mb-3">Timeline and tasks</h2>
          <Timeline contactId={c.id} showInquiry />
        </section>
      </div>
      {edit && <ContactEditor initial={c} companies={companies} onClose={async (s) => { setEdit(false); if (s) await load() }} />}
      {linking && <NewLinkDrawer contact={{ id: c.id, first_name: c.first_name, last_name: c.last_name, email: c.email, companies: company ? { name: company.name } : null }} onClose={() => { setLinking(false); load() }} />}
    </div>
  )
}
