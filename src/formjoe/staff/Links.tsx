import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { fullName, linkState, type LinkState } from '@domain/crm.ts'
import { tx } from '@domain/i18n.ts'
import { fn } from '../lib/api'
import { table } from '../lib/supabase'
import { Chips, Drawer, Label, PageHead } from '../ui/fields'
import { useCatalog, useSession } from './session'
import { HandledBy, matchesPerson, PersonFilterSelect, useTeam, type PersonFilter } from './people'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export const LINK_STATE: Record<LinkState, { label: string; cls: string }> = {
  not_opened: { label: 'Not opened', cls: 'chip-pending' },
  opened: { label: 'Opened', cls: 'chip-option' },
  in_progress: { label: 'In progress', cls: 'chip-option' },
  submitted: { label: 'Offer sent', cls: 'chip-pending' },
  accepted: { label: 'Accepted', cls: 'chip-pay' },
  confirmed: { label: 'Confirmed', cls: 'chip-ok' },
  declined: { label: 'Lost', cls: 'chip-off' },
  expired: { label: 'Expired', cls: 'chip-off' },
  revoked: { label: 'Revoked', cls: 'chip-off' },
  archived: { label: 'Archived', cls: 'chip-off' },
}

const FILTERS: { key: string; label: string; states: LinkState[] | null }[] = [
  { key: 'active', label: 'Active', states: ['not_opened', 'opened', 'in_progress', 'submitted', 'accepted'] },
  { key: 'waiting', label: 'Not opened', states: ['not_opened'] },
  { key: 'working', label: 'Opened or in progress', states: ['opened', 'in_progress'] },
  { key: 'offers', label: 'Offer sent or accepted', states: ['submitted', 'accepted'] },
  { key: 'closed', label: 'Expired, revoked or lost', states: ['expired', 'revoked', 'declined'] },
  { key: 'archived', label: 'Archived', states: ['archived'] },
  { key: 'all', label: 'All', states: null },
]

export const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
export const ago = (iso?: string | null) => {
  if (!iso) return '—'
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (m < 60) return `${Math.max(1, m)} min ago`
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`
  return `${Math.round(m / 1440)} d ago`
}

/** All client links. Shown as a tab inside Clients (every link belongs to a client). */
export function Links({ embedded = false }: { embedded?: boolean } = {}) {
  const { tenant } = useSession()
  const [rows, setRows] = useState<Row[]>([])
  const [filter, setFilter] = useState('active')
  const [q, setQ] = useState('')
  const [who, setWho] = useState<PersonFilter>('everyone')
  const { me, byId } = useTeam()
  const [creating, setCreating] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!tenant) return
    const { data } = await table('inquiries')
      .select('id,token,label,status,first_name,last_name,email,company,event_date,guests,created_at,expires_at,revoked_at,archived_at,opened_at,last_opened_at,open_count,accepted_at,submitted_at,contact_id,value_gross,link_options,created_by,assigned_to')
      .eq('tenant_id', tenant.id)
      .eq('source', 'link')
      .eq('is_preview', false)
      .order('created_at', { ascending: false })
      .limit(500)
    setRows(data ?? [])
  }, [tenant])
  useEffect(() => { load() }, [load])

  const now = new Date().toISOString()
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!
    const needle = q.trim().toLowerCase()
    return rows.filter((r) => matchesPerson(r.assigned_to, who, me) && (!f.states || f.states.includes(linkState(r as never, now))) && (!needle || [r.first_name, r.last_name, r.email, r.company, r.label].some((x) => x?.toLowerCase().includes(needle))))
  }, [rows, filter, q, now, who, me])

  const act = async (r: Row, action: string, body: Row = {}) => {
    setMsg(null)
    try {
      const res = await fn<{ url?: string; expiresAt?: string }>('staff', `links/${r.id}/${action}`, { body })
      if (action === 'send') setMsg(`Link emailed to ${r.email}.`)
      if (action === 'duplicate' && res.url) {
        await navigator.clipboard.writeText(res.url).catch(() => {})
        setMsg('New link created and copied. Rename it and set its options from the list.')
      }
      if (action === 'extend') setMsg(`Valid until ${fmtDate(res.expiresAt)}.`)
      await load()
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const copy = async (r: Row) => {
    await navigator.clipboard.writeText(`${location.origin}/${tenant?.slug}/i/${r.token}`).catch(() => {})
    setMsg('Link copied.')
  }

  return (
    <div>
      {!embedded && (
        <PageHead
          eyebrow="Client book" title="Client links"
          sub="Personal links you send to clients. Each link is one request: send a client two links to compare options. Links expire, can be revoked, and show whether the client opened them."
          actions={<button className="btn btn-primary" onClick={() => setCreating(true)}>New client link</button>}
        />
      )}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)} className={`tab ${filter === f.key ? 'tab-on' : ''}`}>
            {f.label}
            {f.states && <span className="ml-1 opacity-60">{rows.filter((r) => f.states!.includes(linkState(r as never, now))).length}</span>}
          </button>
        ))}
        <span className="ml-auto" />
        <PersonFilterSelect value={who} onChange={setWho} />
        <input className="field w-full sm:!w-56 !py-1.5" placeholder="Search client or label" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {msg && <p className="text-sm text-soft mb-3">{msg}</p>}
      <div className="card overflow-hidden">
        <table className="w-full text-[14.5px]">
          <thead className="text-left text-soft bg-voice-soft text-[12.5px] uppercase tracking-[0.1em]">
            <tr>
              <th className="px-4 py-3 font-bold">Client and link</th>
              <th className="px-4 py-3 font-bold hidden md:table-cell">Opened</th>
              <th className="px-4 py-3 font-bold hidden md:table-cell">Expires</th>
              <th className="px-4 py-3 font-bold hidden sm:table-cell">Status</th>
              <th className="px-4 py-3 font-bold hidden lg:table-cell">Handled by</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e3e6ec]">
            {shown.map((r) => {
              const st = linkState(r as never, now)
              const soon = r.expires_at && Date.parse(r.expires_at) - Date.now() < 3 * 86_400_000 && ['not_opened', 'opened', 'in_progress'].includes(st)
              return (
                <tr key={r.id} className="hover:bg-voice-soft align-top">
                  <td className="px-4 py-3">
                    <span className={`sm:hidden chip float-right ml-2 ${LINK_STATE[st].cls}`}>{LINK_STATE[st].label}</span>
                    <Link to={`/app/inquiries/${r.id}`} className="font-medium hover:underline">{fullName(r)}</Link>
                    {r.company && <span className="text-soft"> · {r.company}</span>}
                    <div className="text-soft">{r.label || 'Untitled link'}{r.event_date ? ` · ${r.event_date}` : ''}{r.guests ? ` · ${r.guests} guests` : ''}</div>
                    {r.created_by && <div className="text-xs text-mute mt-0.5">Created by {r.created_by === me ? 'you' : byId(r.created_by)?.name ?? 'a former colleague'} · {ago(r.created_at)}</div>}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-soft">{r.opened_at ? <>{r.open_count}× · last {ago(r.last_opened_at)}</> : 'Not yet'}</td>
                  <td className={`px-4 py-3 hidden md:table-cell ${soon ? 'text-warn' : 'text-soft'}`}>{r.expires_at ? fmtDate(r.expires_at) : 'Never'}</td>
                  <td className="px-4 py-3 hidden sm:table-cell"><span className={`chip ${LINK_STATE[st].cls}`}>{LINK_STATE[st].label}</span></td>
                  <td className="px-4 py-3 hidden lg:table-cell"><HandledBy userId={r.assigned_to} /></td>
                  <td className="px-2 sm:px-4 py-3 text-right whitespace-nowrap">
                    <LinkActions r={r} st={st} onCopy={() => copy(r)} onAct={(a, b) => act(r, a, b)} />
                  </td>
                </tr>
              )
            })}
            {!shown.length && <tr><td colSpan={6} className="px-4 py-12 text-center text-soft">No links here. Create one for a client, or send two to let them compare options.</td></tr>}
          </tbody>
        </table>
      </div>
      {creating && <NewLinkDrawer onClose={() => { setCreating(false); load() }} />}
    </div>
  )
}

function LinkActions({ r, st, onCopy, onAct }: { r: Row; st: LinkState; onCopy: () => void; onAct: (action: string, body?: Row) => void }) {
  const [open, setOpen] = useState(false)
  const item = (label: string, fnc: () => void, danger = false) => (
    <button className={`block w-full text-left px-3 py-2 hover:bg-cream ${danger ? 'text-bad' : ''}`} onClick={() => { setOpen(false); fnc() }}>{label}</button>
  )
  return (
    <div className="relative inline-flex items-center gap-1">
      <button className="btn btn-ghost !py-1 !px-3" onClick={onCopy}>Copy</button>
      <button className="btn btn-ghost !py-1 !px-2" aria-label="More" onClick={() => setOpen(!open)}>⋯</button>
      {open && (
        <div className="absolute right-0 top-9 z-20 w-56 card py-1 text-sm shadow-lg" onMouseLeave={() => setOpen(false)}>
          {r.email && !['revoked', 'archived'].includes(st) && item('Email the link again', () => onAct('send'))}
          {['not_opened', 'opened', 'in_progress', 'expired'].includes(st) && item('Extend by 14 days', () => onAct('extend', { days: 14 }))}
          {item('Duplicate as another option', () => onAct('duplicate', { label: r.label ? `${r.label} (option B)` : 'Option B' }))}
          {st === 'revoked' || st === 'archived' ? item('Restore', () => onAct('restore')) : item('Revoke (client can no longer open it)', () => onAct('revoke'), true)}
          {st !== 'archived' && item('Archive', () => onAct('archive'))}
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────── New link ───────────────────────────────

interface ContactHit { id: string; first_name: string | null; last_name: string | null; email: string | null; companies?: { name: string } | null }

/** Create a client link. Reused from the client page with the contact preselected. */
export function NewLinkDrawer({ onClose, contact }: { onClose: () => void; contact?: ContactHit }) {
  const { tenant } = useSession()
  const { catalog } = useCatalog()
  const [picked, setPicked] = useState<ContactHit | null>(contact ?? null)
  const [search, setSearch] = useState('')
  const [hits, setHits] = useState<ContactHit[]>([])
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', company: '', label: '', expires: 'default', date: '', startTime: '', endTime: '', guests: '', locale: 'en', note: '', packageId: '', send: true })
  const [spaceIds, setSpaceIds] = useState<string[]>([])
  // What the client may choose on this link; all four = the whole event.
  const [parts, setParts] = useState<string[]>(['hall', 'fnb', 'services', 'rooms'])
  const [hallId, setHallId] = useState('')
  const [parentId, setParentId] = useState('')
  const [departure, setDeparture] = useState('')
  const [events, setEvents] = useState<Row[]>([])
  useEffect(() => {
    setParentId('')
    if (!tenant || !picked?.id) return setEvents([])
    table('inquiries').select('id,label,event_date,guests,status,selection,archived_at').eq('tenant_id', tenant.id).eq('contact_id', picked.id).eq('is_preview', false).not('event_date', 'is', null).is('archived_at', null).order('event_date', { ascending: false }).limit(20)
      .then(({ data }: { data: Row[] | null }) => setEvents((data ?? []).filter((r) => !['declined', 'expired'].includes(r.status))))
  }, [tenant, picked?.id])
  const [result, setResult] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })

  useEffect(() => {
    if (!tenant || picked || search.trim().length < 2) return setHits([])
    const s = search.trim().replace(/[%,()]/g, '')
    table('contacts').select('id,first_name,last_name,email,companies(name)').eq('tenant_id', tenant.id).or(`first_name.ilike.%${s}%,last_name.ilike.%${s}%,email.ilike.%${s}%`).limit(6).then(({ data }: { data: ContactHit[] | null }) => setHits(data ?? []))
  }, [search, tenant, picked])

  const create = async () => {
    setErr(null)
    if (!picked && (!f.firstName.trim() || !f.email.trim())) return setErr('Pick a client or enter a name and email.')
    if (!parts.length) return setErr('Tick at least one thing the client can choose.')
    if (roomsOnly && f.date && departure && departure <= f.date) return setErr('Departure must be after arrival.')
    setBusy(true)
    try {
      const r = await fn<{ url: string }>('staff', 'links', {
        body: {
          tenantId: tenant!.id,
          contactId: picked?.id,
          firstName: f.firstName, lastName: f.lastName, email: f.email, company: f.company,
          label: f.label.trim() || undefined,
          expiresInDays: f.expires === 'never' ? 0 : f.expires === 'default' ? undefined : Number(f.expires),
          date: f.date || undefined, startTime: f.startTime || undefined, endTime: f.endTime || undefined,
          guests: Number(f.guests) || undefined,
          locale: f.locale,
          purpose: parts.length === 4 ? undefined : parts,
          parentInquiryId: parentId || undefined,
          spaceId: !parentId && !parts.includes('hall') ? hallId || undefined : undefined,
          nights: roomsOnly && f.date && departure ? Math.round((Date.parse(departure) - Date.parse(f.date)) / 86400000) : undefined,
          options: { note: f.note.trim() || undefined, spaceIds: parts.includes('hall') ? spaceIds : [], packageId: parts.includes('fnb') ? f.packageId || undefined : undefined },
          send: f.send,
        },
      })
      setResult(r.url)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const n = (l?: Record<string, string | undefined>) => tx(l ?? {}, 'en')
  const spaces = catalog?.spaces.filter((s) => s.active) ?? []
  const roomsOnly = parts.length === 1 && parts[0] === 'rooms'
  const PART_LABEL: [string, string, string][] = [
    ['hall', 'Hall & setup', 'Which hall and how it is arranged'],
    ['fnb', 'Food & drinks', 'Menus, coffee breaks, drinks'],
    ['services', 'Services', 'Equipment, decoration, entertainment'],
    ['rooms', 'Accommodation', 'Hotel rooms for their stay'],
  ]
  const eventLabel = (r: Row) => [fmtDate(r.event_date), n(catalog?.spaces.find((x) => x.id === r.selection?.spaceId)?.name) || null, r.guests ? `${r.guests} guests` : null, r.label].filter(Boolean).join(' · ')
  const packages = catalog?.packages.filter((p) => p.active && (!spaceIds.length || !p.spaceIds.length || p.spaceIds.some((id) => spaceIds.includes(id)))) ?? []

  return (
    <Drawer
      title="New client link"
      onClose={onClose}
      footer={result ? <button className="btn btn-primary ml-auto" onClick={onClose}>Done</button> : <><span className="text-bad text-sm">{err}</span><button className="btn btn-primary" disabled={busy} onClick={create}>{f.send ? 'Create and email' : 'Create link'}</button></>}
    >
      {result ? (
        <div className="space-y-3">
          <p>The link is ready{f.send ? ' and was emailed to the client' : ''}.</p>
          <div className="flex gap-2"><input className="field" readOnly value={result} /><button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(result)}>Copy</button></div>
          <p className="text-sm text-soft">Want to offer an alternative? Create another link for the same client with a different hall or package; both appear on the client's page.</p>
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <Label>Client</Label>
            {picked ? (
              <div className="flex items-center justify-between rounded-xl border border-line px-4 py-3">
                <div><div className="font-medium">{fullName(picked)}</div><div className="text-sm text-soft">{[picked.email, picked.companies?.name].filter(Boolean).join(' · ')}</div></div>
                {!contact && <button className="text-sm text-accent-deep" onClick={() => setPicked(null)}>Change</button>}
              </div>
            ) : (
              <>
                <div className="relative">
                  <input className="field" placeholder="Search your clients by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
                  {hits.length > 0 && (
                    <div className="absolute z-10 mt-1 w-full card py-1 shadow-lg">
                      {hits.map((h) => (
                        <button key={h.id} className="block w-full text-left px-4 py-2 hover:bg-cream text-sm" onClick={() => { setPicked(h); setSearch('') }}>
                          <span className="font-medium">{fullName(h)}</span> <span className="text-soft">{[h.email, h.companies?.name].filter(Boolean).join(' · ')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <p className="text-xs text-mute">Or a new client:</p>
                <div className="grid grid-cols-2 gap-3">
                  <input className="field" placeholder="First name" value={f.firstName} onChange={set('firstName')} />
                  <input className="field" placeholder="Last name" value={f.lastName} onChange={set('lastName')} />
                  <input className="field col-span-2" type="email" placeholder="Email" value={f.email} onChange={set('email')} />
                  <input className="field col-span-2" placeholder="Company (optional)" value={f.company} onChange={set('company')} />
                </div>
              </>
            )}
          </section>

          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2"><Label hint="only your team sees it">Name of this link</Label><input className="field" placeholder="e.g. Summer party, option A: garden" value={f.label} onChange={set('label')} /></label>
            <label><Label>Valid for</Label><select className="field" value={f.expires} onChange={set('expires')}><option value="default">Venue default</option><option value="7">7 days</option><option value="14">14 days</option><option value="30">30 days</option><option value="60">60 days</option><option value="never">No expiry</option></select></label>
            <label><Label>Language</Label><select className="field" value={f.locale} onChange={set('locale')}><option value="en">English</option><option value="bg">Български</option></select></label>
          </div>

          <LFieldNote value={f.note} onChange={(v) => setF({ ...f, note: v })} />

          <section className="space-y-4 border-t border-line pt-4">
            <div>
              <div className="font-display text-lg">What can the client choose?</div>
              <p className="text-sm text-soft">Tick everything for a whole event, or only what this client still needs to pick, e.g. just food & drinks for an event that's already booked.</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {PART_LABEL.map(([key, label, hint]) => {
                const on = parts.includes(key)
                return (
                  <label key={key} className={`flex items-start gap-3 rounded-[10px] border-2 p-3 cursor-pointer ${on ? 'border-ink bg-white' : 'border-line'}`}>
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-ink)]" checked={on} onChange={(e) => setParts(e.target.checked ? [...parts, key] : parts.filter((x) => x !== key))} />
                    <span><span className="font-bold block">{label}</span><span className="text-sm text-soft">{hint}</span></span>
                  </label>
                )
              })}
            </div>
            <p className="text-sm">{parts.length === 4 ? 'The client plans the whole event with Joe.' : parts.length ? `The client only sees: ${PART_LABEL.filter(([k]) => parts.includes(k)).map(([, l]) => l.toLowerCase()).join(', ')}. Joe skips everything else.` : 'Tick at least one.'}</p>

            {events.length > 0 && (
              <label className="block">
                <Label hint="their choices are added to that event as a new offer version">Add to an event they already have?</Label>
                <select className="field" value={parentId} onChange={(e) => setParentId(e.target.value)}>
                  <option value="">No, this is a new event</option>
                  {events.map((r) => <option key={r.id} value={r.id}>{eventLabel(r)}</option>)}
                </select>
              </label>
            )}

            {!parentId && (
              <>
                {!parts.includes('hall') && !roomsOnly && (
                  <label className="block">
                    <Label hint="so food, services and prices match it">Their hall (already agreed)</Label>
                    <select className="field" value={hallId} onChange={(e) => setHallId(e.target.value)}>
                      <option value="">Not decided</option>
                      {spaces.map((sp) => <option key={sp.id} value={sp.id}>{n(sp.name)}</option>)}
                    </select>
                  </label>
                )}
                {parts.includes('hall') && parts.length < 4 && (
                  <Chips label="Only offer these halls (optional; none = every hall that fits)" options={spaces.map((sp) => ({ id: sp.id, name: n(sp.name) }))} value={spaceIds} onChange={setSpaceIds} />
                )}
                {roomsOnly ? (
                  <div className="grid grid-cols-2 gap-3">
                    <label><Label>Arrival</Label><input className="field" type="date" value={f.date} onChange={set('date')} /></label>
                    <label><Label>Departure</Label><input className="field" type="date" value={departure} min={f.date || undefined} onChange={(e) => setDeparture(e.target.value)} /></label>
                    <label className="col-span-2"><Label hint="optional">Guests</Label><input className="field" inputMode="numeric" value={f.guests} onChange={set('guests')} /></label>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <label><Label>Event date</Label><input className="field" type="date" value={f.date} onChange={set('date')} /></label>
                    <label><Label>Guests</Label><input className="field" inputMode="numeric" value={f.guests} onChange={set('guests')} /></label>
                    <label><Label>From</Label><input className="field" type="time" value={f.startTime} onChange={set('startTime')} /></label>
                    <label><Label>To</Label><input className="field" type="time" value={f.endTime} onChange={set('endTime')} /></label>
                  </div>
                )}
                <p className="text-xs text-soft">Anything you fill in here is not asked again. Leave it empty and Joe asks the client.</p>
              </>
            )}

            {parts.includes('fnb') && packages.length > 0 && (
              <label className="block"><Label hint="optional">Start from a package</Label><select className="field" value={f.packageId} onChange={set('packageId')}><option value="">No package</option>{packages.map((p) => <option key={p.id} value={p.id}>{n(p.name)}</option>)}</select></label>
            )}
          </section>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.send} onChange={set('send')} disabled={!picked?.email && !f.email} /> Email the link to the client</label>
        </>
      )}
    </Drawer>
  )
}

function LFieldNote({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <Label hint="shown at the top of the client's page and in the email">Personal note to the client</Label>
      <textarea className="field min-h-20" placeholder="e.g. Great speaking today! Here is the garden option we discussed." value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
