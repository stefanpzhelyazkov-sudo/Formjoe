import { useCallback, useEffect, useState } from 'react'
import { HandledBy, useTeam } from './people'
import { depositFor, depositLine } from '@domain/rules.ts'
import { diffLine, type DiffRow } from '@domain/offer-diff.ts'
import type { DepositTerms } from '@domain/types.ts'
import { Link, useParams } from 'react-router-dom'
import type { FlowState } from '@domain/flow.ts'
import { tx } from '@domain/i18n.ts'
import type { OfferLine, Totals } from '@domain/pricing.ts'
import type { Catalog, Fee } from '@domain/types.ts'
import { describeFee, feeMatches, feesOn } from '@domain/fees.ts'
import { fn } from '../lib/api'
import { money } from '../lib/format'
import { supabase } from '../lib/supabase'
import { STATUS_STYLE } from '../ui/fields'
import { LOST_REASONS, linkState, offerState, stageOf, STAGE_LABEL } from '@domain/crm.ts'
import { useCatalog, useSession } from './session'
import { fmtDate, LINK_STATE } from './Links'
import { Timeline } from './Timeline'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export function InquiryDetail() {
  const { id = '' } = useParams()
  const { tenant } = useSession()
  const { catalog } = useCatalog()
  const [inq, setInq] = useState<Row | null>(null)
  const [offers, setOffers] = useState<Row[]>([])
  const [msgs, setMsgs] = useState<Row[]>([])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [{ data: i }, { data: o }, { data: m }] = await Promise.all([
      supabase.from('inquiries').select('*').eq('id', id).single(),
      supabase.from('offers').select('*').eq('inquiry_id', id).order('version', { ascending: false }),
      supabase.from('inquiry_messages').select('*').eq('inquiry_id', id).order('id'),
    ])
    setInq(i)
    setNote(i?.staff_notes ?? '')
    setOffers(o ?? [])
    setMsgs(m ?? [])
  }, [id])
  useEffect(() => { load() }, [load])

  const [losing, setLosing] = useState(false)
  const [lostReason, setLostReason] = useState<string>(LOST_REASONS[0])
  const action = async (a: string, extra: Record<string, unknown> = {}) => {
    setBusy(true)
    setErr(null)
    try {
      await fn('staff', `inquiries/${id}/status`, { body: { action: a, ...extra } })
      await load()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const saveNote = async () => {
    await supabase.from('inquiries').update({ staff_notes: note }).eq('id', id)
  }

  if (!inq || !catalog) return <div className="text-soft">Loading…</div>
  const flow = inq.flow as FlowState
  const offer = offers[0]
  const link = `${location.origin}/${tenant?.slug}/i/${inq.token}`
  const lines: OfferLine[] = offer?.lines ?? []
  const totals: Totals | undefined = offer?.totals
  const space = catalog.spaces.find((s) => s.id === flow?.selection?.spaceId)

  return (
    <div className="space-y-6">
      <Link to="/app" className="text-sm text-soft hover:text-ink">← Inquiries</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-[34px] leading-[40px] sm:text-[40px] sm:leading-[46px]">
            {[inq.first_name, inq.last_name].filter(Boolean).join(' ') || 'New visitor'}
            {inq.event_date && <span className="italic font-normal">, {fmtDate(inq.event_date)}</span>}
          </h1>
          <p className="text-soft">{[inq.company, inq.email, inq.phone].filter(Boolean).join(' · ')}</p>
          <p className="mt-2">{inq.event_date} · {inq.start_time}–{inq.end_time} · {inq.guests} guests{space ? ` · ${tx(space.name, 'en')}` : ''}</p>
        </div>
        <div className="sm:text-right space-y-1">
          <span className={`chip !text-sm ${STATUS_STYLE[inq.status]}`}>{STAGE_LABEL[stageOf(inq as never, offer as never, new Date().toISOString())]}</span>
          {inq.contact_id && <div><Link to={`/app/clients/${inq.contact_id}`} className="text-sm text-accent-deep hover:underline">Client page →</Link></div>}
        </div>
      </div>
      {inq.source === 'link' && (() => {
        const st = linkState(inq as never, new Date().toISOString())
        return (
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">
            <span>Link: <span className={`chip ${LINK_STATE[st].cls}`}>{LINK_STATE[st].label}</span></span>
            {inq.label && <span>{inq.label}</span>}
            <span>{inq.opened_at ? `Opened ${inq.open_count}×, last ${fmtDate(inq.last_opened_at)}` : 'Not opened yet'}</span>
            <span>{inq.expires_at ? `Expires ${fmtDate(inq.expires_at)}` : 'No expiry'}</span>
          </div>
        )
      })()}

      <Handler inq={inq} onChange={load} />
      <ChangeRequestPanel inq={inq} offer={offers[0]} onChange={load} />
      <StatusBar status={inq.status} accepted={!!inq.accepted_at} />

      <div className="flex flex-wrap gap-2">
        {inq.status === 'submitted' && <button className="btn btn-primary" disabled={busy} onClick={() => action('confirm')}>Confirm and send sheets</button>}
        {inq.status === 'submitted' && <button className="btn btn-ghost" disabled={busy} onClick={() => action('payment_pending')}>Awaiting deposit</button>}
        {inq.status === 'payment_pending' && <button className="btn btn-primary" disabled={busy} onClick={() => action('deposit_received')}>Deposit received → confirm</button>}
        {inq.status === 'confirmed' && !inq.final_paid_at && <button className="btn btn-ghost" disabled={busy} onClick={() => action('final_paid')}>Mark fully paid</button>}
        {['submitted', 'payment_pending', 'confirmed'].includes(inq.status) && <button className="btn btn-ghost" disabled={busy} onClick={() => action('reopen')}>Reopen for changes</button>}
        {!['declined', 'confirmed'].includes(inq.status) && <button className="btn btn-ghost" disabled={busy} onClick={() => setLosing(!losing)}>Mark lost</button>}
        <button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(link)}>Copy client link</button>
        {inq.email && <button className="btn btn-ghost" disabled={busy} onClick={async () => { await fn('staff', `inquiries/${id}/send-link`, { body: {} }); }}>Email link</button>}
        {offer && <a className="btn btn-ghost" href={`/${tenant?.slug}/o/${inq.token}`} target="_blank" rel="noreferrer">Open offer ↗</a>}
      </div>
      {losing && (
        <div className="card p-4 flex flex-wrap items-center gap-2">
          <span className="text-sm">Why was it lost?</span>
          {LOST_REASONS.map((r) => <button key={r} className={`pill !text-[14px] !py-1 !px-3 ${lostReason === r ? 'pill-on' : ''}`} onClick={() => setLostReason(r)}>{r}</button>)}
          <button className="btn btn-ghost !py-1.5 ml-auto" disabled={busy} onClick={async () => { await action('decline', { lostReason }); setLosing(false) }}>Mark lost</button>
        </div>
      )}
      {inq.lost_reason && <p className="text-sm text-bad">Lost: {inq.lost_reason}</p>}
      {inq.accepted_at && inq.status !== 'confirmed' && <p className="text-sm text-ok">The client accepted the offer on {fmtDate(inq.accepted_at)}. Confirm when the deposit arrives.</p>}
      {err && <p className="text-bad text-sm">{err}</p>}
      {inq.deposit_paid_at && <p className="text-sm text-ok">Deposit received {new Date(inq.deposit_paid_at).toLocaleDateString()}</p>}

      <div className="grid lg:grid-cols-[1fr_380px] gap-6">
        <section className="card p-5">
          <h2 className="font-display text-[26px] leading-8 mb-3">{offer ? `Offer v${offer.version}` : 'Current selection (not submitted)'}</h2>
          {lines.length ? (
            <table className="w-full text-[14.5px]">
              <tbody className="divide-y divide-[#e3e6ec]">
                {lines.map((l, i) => (
                  <tr key={i}><td className="py-2">{l.qty} × {tx(l.label, 'en')}{l.detail && <div className="text-soft text-xs">{tx(l.detail, 'en')}</div>}</td><td className="py-2 text-right tabular-nums">{l.complimentary ? 'Included' : money(l.gross)}</td></tr>
                ))}
              </tbody>
              {totals && <tfoot className="border-t-2 border-ink"><tr><td className="pt-3 font-bold">Total incl. VAT</td><td className="pt-3 text-right font-display text-[26px] tabular-nums whitespace-nowrap">{money(totals.gross)}</td></tr></tfoot>}
            </table>
          ) : (
            <p className="text-soft text-sm">The client has not submitted yet. Step: {flow?.step ?? '—'}.</p>
          )}
          {totals && (() => {
            // The deposit as printed on this offer version (saved with it); older versions work it out from today's terms.
            const sel = flow?.selection
            const d = (offer?.policy_snapshot as { deposit?: DepositTerms } | null)?.deposit
              ?? (sel ? depositFor(catalog, { date: sel.date ?? inq.event_date, startTime: sel.startTime ?? '', endTime: sel.endTime ?? '', guests: sel.guests ?? inq.guests ?? 0, spaceId: sel.spaceId, eventTypeId: sel.eventTypeId }, totals.gross) : undefined)
            return d ? <p className="mt-3 rounded-[12px] bg-voice-soft px-4 py-2.5 text-sm"><span className="text-soft">On the offer: </span><b>{depositLine(d, (c) => money(c))}</b></p> : null
          })()}
          <EventFees catalog={catalog} flow={flow} inquiryId={inq.id} hasOffer={!!offer && ['submitted', 'payment_pending', 'confirmed'].includes(inq.status)} onChanged={load} />
          {flow?.brief?.text && (<><h3 className="font-medium mt-6 mb-1">Brief</h3><p className="text-sm whitespace-pre-wrap">{flow.brief.text}</p></>)}
          {flow?.brief?.notes && (<><h3 className="font-medium mt-4 mb-1">Notes for the team</h3><p className="text-sm whitespace-pre-wrap">{flow.brief.notes}</p></>)}
          {offers.length > 0 && (
            <>
              <h3 className="font-medium mt-6 mb-2">Offer versions</h3>
              <ul className="text-sm divide-y divide-line border-y border-line">
                {offers.map((o) => {
                  const st = offerState(o as never, new Date().toISOString())
                  return (
                    <li key={o.id} className="py-2 flex flex-wrap items-baseline gap-x-3">
                      <span className="font-medium">v{o.version}</span>
                      <span className="tabular-nums">{money(o.totals.gross)}</span>
                      <span className="text-soft">{fmtDate(o.created_at)}</span>
                      <span className={`chip ${st === 'accepted' ? 'chip-pay' : st === 'changes_requested' ? 'chip-selected' : st === 'expired' || st === 'superseded' ? 'chip-off' : 'chip-pending'}`}>{st.replace('_', ' ')}</span>
                      {o.expires_at && ['sent', 'viewed'].includes(st) && <span className="text-soft">valid until {fmtDate(o.expires_at)}</span>}
                      {o.client_response?.note && <div className="basis-full text-soft italic">“{o.client_response.note}”{o.client_response.name ? ` (${o.client_response.name})` : ''}</div>}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {inq.client_invoicing && Object.keys(inq.client_invoicing).length > 0 && (
            <>
              <h3 className="font-medium mt-6 mb-1">Invoice to</h3>
              <p className="text-sm">{[inq.client_invoicing.legalName, inq.client_invoicing.companyId && `ID ${inq.client_invoicing.companyId}`, inq.client_invoicing.vatNumber && `VAT ${inq.client_invoicing.vatNumber}`, inq.client_invoicing.address, inq.client_invoicing.email].filter(Boolean).join(' · ')}</p>
            </>
          )}
          <h3 className="font-medium mt-6 mb-1">Internal notes</h3>
          <textarea className="field min-h-20 text-sm" value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} placeholder="Only your team sees this. Included on the kitchen and ops sheets." />
        </section>
        <div className="space-y-6">
        <section className="card p-5">
          <h2 className="font-display text-xl mb-3">Timeline and tasks</h2>
          <Timeline inquiryId={inq.id} />
        </section>
        <section className="card p-5 max-h-[70vh] overflow-auto">
          <h2 className="font-display text-xl mb-3">Conversation</h2>
          <div className="space-y-3 text-sm">
            {msgs.filter((m) => m.role !== 'system').map((m) => (
              <div key={m.id} className={m.role === 'client' ? 'text-right' : ''}>
                <span className={`inline-block rounded-2xl px-3 py-2 ${m.role === 'client' ? 'bg-ink text-paper' : 'bg-cream'}`}>{m.content}</span>
              </div>
            ))}
          </div>
        </section>
        </div>
      </div>
    </div>
  )
}

/**
 * Fees on this event: automatic fees that match can be waived; any other fee can be added by
 * hand. A change makes a new offer version (not emailed). Clients never choose fees.
 */
function EventFees({ catalog, flow, inquiryId, hasOffer, onChanged }: { catalog: Catalog; flow: FlowState; inquiryId: string; hasOffer: boolean; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const fees = (catalog.fees ?? []).filter((f) => f.active)
  if (!fees.length || !flow?.selection) return null
  const sel = flow.selection
  const ctx = { date: sel.date, startTime: sel.startTime, endTime: sel.endTime, guests: sel.guests, spaceId: sel.spaceId, eventTypeId: sel.eventTypeId }
  const on = new Set(feesOn(catalog, ctx, sel.fees).map((f) => f.id))
  const toggle = async (f: Fee) => {
    setBusy(f.id)
    setMsg(null)
    try {
      const r = await fn<{ offer?: { version: number } | null }>('staff', `inquiries/${inquiryId}/fees`, { body: { feeId: f.id, on: !on.has(f.id) } })
      await onChanged()
      if (r.offer) setMsg(`Offer v${r.offer.version} made. Send it to the client when ready.`)
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  return (
    <>
      <h3 className="font-medium mt-6 mb-1">Fees</h3>
      <p className="text-xs text-soft mb-2">Only your team sees this. {hasOffer ? 'A change makes a new offer version.' : 'Applied when the client submits.'}</p>
      <ul className="space-y-1.5 text-sm">
        {fees.map((f) => {
          const automatic = f.auto && feeMatches(catalog, f, ctx)
          return (
            <li key={f.id}>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={on.has(f.id)} disabled={!!busy} onChange={() => toggle(f)} />
                <span>{tx(f.name, 'en')}</span>
                <span className="text-soft">{describeFee(catalog, f).split(' · ')[0]}{automatic ? (on.has(f.id) ? ' · automatic here' : ' · waived on this event') : ''}</span>
              </label>
            </li>
          )
        })}
      </ul>
      {msg && <p className="text-sm text-soft mt-2">{msg}</p>}
    </>
  )
}

/** The request's path as pills: passed steps ✓, the current one outlined in azure, later ones dashed. */
function StatusBar({ status, accepted }: { status: string; accepted: boolean }) {
  if (status === 'declined' || status === 'expired')
    return <div className="flex items-center gap-3 text-sm"><span className="chip chip-off !text-[13px]">{status === 'declined' ? 'Lost' : 'Expired'}</span><span className="text-soft">This request is closed. Reopen it to change the offer.</span></div>
  const steps = ['Planning', 'Offer sent', 'Awaiting deposit', 'Confirmed']
  const at = status === 'confirmed' ? 3 : status === 'payment_pending' ? 2 : status === 'submitted' ? 1 : 0
  const next = [
    'The client is still planning. Send or copy the link if they need it.',
    accepted ? 'The client accepted. Ask for the deposit, or confirm when it arrives.' : 'Waiting for the client to accept, or confirm it yourself.',
    'Confirm when the deposit arrives; that sends the kitchen and ops sheets.',
    'Confirmed. The kitchen and ops sheets have been sent.',
  ][at]
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <ol className="flex flex-wrap items-center">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center">
            {i > 0 && <span aria-hidden className="w-4 h-[2px] bg-ink" />}
            <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-bold border-2 ${i < at ? 'bg-white border-ink' : i === at ? (at === 3 ? 'bg-volt border-ink' : 'bg-white border-accent') : 'border-dashed border-soft text-soft'}`}>
              {(i < at || (i === at && at === 3)) && <span aria-hidden>✓</span>}
              {s}
            </span>
          </li>
        ))}
      </ol>
      <span className="text-[13px] text-soft">{next}</span>
    </div>
  )
}

/** Who handles this request, with Take over and Hand to… (logged on the timeline). */
function Handler({ inq, onChange }: { inq: Row; onChange: () => void }) {
  const { team, me } = useTeam()
  const [busy, setBusy] = useState(false)
  const assign = async (userId?: string | null) => {
    setBusy(true)
    try {
      await fn('staff', `inquiries/${inq.id}/assign`, { body: { userId } })
      onChange()
    } finally {
      setBusy(false)
    }
  }
  const others = (team?.members ?? []).filter((m) => m.userId !== inq.assigned_to)
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-white px-4 py-3">
      <span className="eyebrow text-soft">Handled by</span>
      <HandledBy userId={inq.assigned_to} />
      <span className="flex-1" />
      {inq.assigned_to !== me && <button className="btn btn-ghost !min-h-[36px] !py-1" disabled={busy} onClick={() => assign(undefined)}>Take over</button>}
      {others.length > 0 && (
        <select className="field !w-auto !py-1.5 text-sm" value="" disabled={busy} onChange={(e) => e.target.value && assign(e.target.value === 'none' ? null : e.target.value)} aria-label="Hand to">
          <option value="">Hand to…</option>
          {others.filter((m) => m.userId !== me).map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
          {inq.assigned_to && <option value="none">Nobody (unassigned)</option>}
        </select>
      )}
    </div>
  )
}

/** A client asked for a change to the offer they were sent: show what changes and let the team decide. */
function ChangeRequestPanel({ inq, offer, onChange }: { inq: Row; offer?: Row; onChange: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const cr = offer?.client_response
  if (!offer || offer.status !== 'changes_requested' || !cr || cr.handled) return null
  const rows = (cr.diff ?? []) as DiffRow[]
  const fmt = (c: number) => money(c)
  const en = (l: Record<string, string | undefined>) => l.en ?? Object.values(l)[0] ?? ''
  const run = async (decision: 'approve' | 'close') => {
    setBusy(true)
    setErr(null)
    try {
      await fn('staff', `inquiries/${inq.id}/change`, { body: { decision } })
      onChange()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const open = async () => {
    const w = window.open('', '_blank')
    const r = await fn<{ html: string }>('staff', `inquiries/${inq.id}/proposal`, { body: {} })
    if (w) {
      w.document.write(r.html)
      w.document.close()
    }
  }
  return (
    <section className="rounded-[16px] border-2 border-ink bg-accent-soft p-5 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl">The client asked for a change to v{offer.version}</h2>
        <span className="text-sm text-soft">{new Date(cr.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      {cr.note && <p className="italic">“{cr.note}”</p>}
      {rows.length > 0 && (
        <ul className="space-y-1 text-[15px]">
          {rows.map((r, i) => <li key={i} className={r.kind === 'removed' ? 'text-bad' : r.kind === 'added' ? 'text-ok' : ''}>{diffLine(r, fmt, en)}</li>)}
        </ul>
      )}
      {cr.proposal && <p className="text-sm">Total: {fmt(offer.totals.gross)} → <b>{fmt(cr.proposal.totals.gross)}</b></p>}
      {err && <p className="text-bad text-sm">{err}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        {cr.proposal && <button className="btn btn-primary" disabled={busy} onClick={() => confirm(`Send the client v${offer.version + 1} with these changes?`) && run('approve')}>Approve and send v{offer.version + 1}</button>}
        {cr.proposal && <button className="btn btn-ghost" onClick={open}>Open the proposed offer (PDF)</button>}
        {inq.email && <a className="btn btn-ghost" href={`mailto:${inq.email}?subject=${encodeURIComponent('Your change request')}`}>Reply to the client</a>}
        <button className="text-sm text-soft underline" disabled={busy} onClick={() => run('close')}>Mark as answered</button>
      </div>
    </section>
  )
}
