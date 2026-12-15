import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { FlowState } from '@domain/flow.ts'
import { tx } from '@domain/i18n.ts'
import type { OfferLine, Totals } from '@domain/pricing.ts'
import { fn } from '../lib/api'
import { money } from '../lib/format'
import { supabase } from '../lib/supabase'
import { STATUS_STYLE } from '../ui/fields'
import { useCatalog, useSession } from './session'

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

  const action = async (a: string) => {
    setBusy(true)
    setErr(null)
    try {
      await fn('staff', `inquiries/${id}/status`, { body: { action: a } })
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
          <h1 className="font-display text-3xl">{[inq.first_name, inq.last_name].filter(Boolean).join(' ') || 'New visitor'}</h1>
          <p className="text-soft">{[inq.company, inq.email, inq.phone].filter(Boolean).join(' · ')}</p>
          <p className="mt-2">{inq.event_date} · {inq.start_time}–{inq.end_time} · {inq.guests} guests{space ? ` · ${tx(space.name, 'en')}` : ''}</p>
        </div>
        <span className={`chip !text-sm ${STATUS_STYLE[inq.status]}`}>{inq.status.replace('_', ' ')}</span>
      </div>

      <div className="flex flex-wrap gap-2">
        {inq.status === 'submitted' && <button className="btn btn-primary" disabled={busy} onClick={() => action('confirm')}>Confirm and send sheets</button>}
        {inq.status === 'submitted' && <button className="btn btn-ghost" disabled={busy} onClick={() => action('payment_pending')}>Awaiting deposit</button>}
        {inq.status === 'payment_pending' && <button className="btn btn-primary" disabled={busy} onClick={() => action('deposit_received')}>Deposit received → confirm</button>}
        {inq.status === 'confirmed' && !inq.final_paid_at && <button className="btn btn-ghost" disabled={busy} onClick={() => action('final_paid')}>Mark fully paid</button>}
        {['submitted', 'payment_pending', 'confirmed'].includes(inq.status) && <button className="btn btn-ghost" disabled={busy} onClick={() => action('reopen')}>Reopen for changes</button>}
        {!['declined', 'confirmed'].includes(inq.status) && <button className="btn btn-ghost" disabled={busy} onClick={() => action('decline')}>Decline</button>}
        <button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(link)}>Copy client link</button>
        {inq.email && <button className="btn btn-ghost" disabled={busy} onClick={async () => { await fn('staff', `inquiries/${id}/send-link`, { body: {} }); }}>Email link</button>}
        {offer && <a className="btn btn-ghost" href={`/${tenant?.slug}/o/${inq.token}`} target="_blank" rel="noreferrer">Open offer ↗</a>}
      </div>
      {err && <p className="text-bad text-sm">{err}</p>}
      {inq.deposit_paid_at && <p className="text-sm text-ok">Deposit received {new Date(inq.deposit_paid_at).toLocaleDateString()}</p>}

      <div className="grid lg:grid-cols-[1fr_380px] gap-6">
        <section className="card p-5">
          <h2 className="font-display text-xl mb-3">{offer ? `Offer v${offer.version}` : 'Current selection (not submitted)'}</h2>
          {lines.length ? (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {lines.map((l, i) => (
                  <tr key={i}><td className="py-2">{l.qty} × {tx(l.label, 'en')}{l.detail && <div className="text-soft text-xs">{tx(l.detail, 'en')}</div>}</td><td className="py-2 text-right tabular-nums">{l.complimentary ? 'Included' : money(l.gross)}</td></tr>
                ))}
              </tbody>
              {totals && <tfoot><tr><td className="pt-3 font-medium">Total incl. VAT</td><td className="pt-3 text-right font-display text-xl tabular-nums">{money(totals.gross)}</td></tr></tfoot>}
            </table>
          ) : (
            <p className="text-soft text-sm">The client has not submitted yet. Step: {flow?.step ?? '—'}.</p>
          )}
          {flow?.brief?.text && (<><h3 className="font-medium mt-6 mb-1">Brief</h3><p className="text-sm whitespace-pre-wrap">{flow.brief.text}</p></>)}
          {flow?.brief?.notes && (<><h3 className="font-medium mt-4 mb-1">Notes for the team</h3><p className="text-sm whitespace-pre-wrap">{flow.brief.notes}</p></>)}
          <h3 className="font-medium mt-6 mb-1">Internal notes</h3>
          <textarea className="field min-h-20 text-sm" value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} placeholder="Only your team sees this. Included on the kitchen and ops sheets." />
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
  )
}
