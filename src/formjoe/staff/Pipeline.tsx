import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { fullName, pipelineTotals, stageOf, STAGE_LABEL, STAGES, winRate, type Stage } from '@domain/crm.ts'
import { money } from '../lib/format'
import { table } from '../lib/supabase'
import { PageHead } from '../ui/fields'
import { STAGE_STYLE } from './Clients'
import { ago, fmtDate } from './Links'
import { useSession } from './session'
import { Avatar, matchesPerson, PersonFilterSelect, useTeam, type PersonFilter } from './people'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

const HINT: Record<Stage, string> = {
  lead: 'Link sent or client is planning',
  offer_sent: 'Waiting for the client',
  changes: 'Client asked for changes',
  accepted: 'Accepted: confirm when paid',
  won: 'Confirmed events',
  lost: 'Declined, expired or lost',
}

/** The sales pipeline: every request by stage, with value, win rate and the team's open tasks. */
export function Pipeline() {
  const { tenant, session } = useSession()
  const [rows, setRows] = useState<Row[]>([])
  const [tasks, setTasks] = useState<Row[]>([])
  const [who, setWho] = useState<PersonFilter>('everyone')
  const [period, setPeriod] = useState<'all' | '90'>('90')

  const load = useCallback(async () => {
    if (!tenant) return
    let q = table('inquiries')
      .select('id,status,source,first_name,last_name,email,company,label,event_date,guests,value_gross,accepted_at,expires_at,revoked_at,archived_at,updated_at,created_at,assigned_to,lost_reason,offers(status,expires_at,version)')
      .eq('tenant_id', tenant.id)
      .eq('is_preview', false)
      .is('archived_at', null)
      .order('updated_at', { ascending: false })
      .limit(1000)
    if (period === '90') q = q.gte('created_at', new Date(Date.now() - 90 * 86_400_000).toISOString())
    const [{ data }, { data: t }] = await Promise.all([
      q,
      table('activities').select('id,body,due_at,inquiry_id,contact_id,assigned_to').eq('tenant_id', tenant.id).eq('kind', 'task').is('done_at', null).order('due_at', { ascending: true }).limit(50),
    ])
    // Anonymous visitors still planning on the public page are not leads yet; staff links are.
    setRows((data ?? []).filter((r: Row) => r.source === 'link' || r.first_name || r.email || r.company))
    setTasks(t ?? [])
  }, [tenant, period])
  useEffect(() => { load() }, [load])

  const now = new Date().toISOString()
  const me = session?.user?.id
  const { byId } = useTeam()
  const items = useMemo(
    () => rows.filter((r) => matchesPerson(r.assigned_to, who, me)).map((r) => ({ r, stage: stageOf(r as never, [...(r.offers ?? [])].sort((a: Row, b: Row) => b.version - a.version)[0] as never, now), valueGross: r.value_gross ?? 0 })),
    [rows, who, me, now],
  )
  const totals = pipelineTotals(items)
  const rate = winRate(totals)
  const openValue = totals.offer_sent.value + totals.changes.value + totals.accepted.value
  const myTasks = tasks.filter((t) => matchesPerson(t.assigned_to, who, me))

  const done = async (id: number) => {
    await table('activities').update({ done_at: new Date().toISOString() }).eq('id', id)
    await load()
  }

  return (
    <div>
      <PageHead eyebrow="Client book" title="Pipeline" sub="Every request by stage. Stages move by themselves as clients open links, receive offers and accept them; you confirm or mark lost on the request." />
      <div className="flex flex-wrap items-center gap-2 mb-4 text-sm">
        <button onClick={() => setPeriod('90')} className={`tab ${period === '90' ? 'tab-on' : ''}`}>Last 90 days</button>
        <button onClick={() => setPeriod('all')} className={`tab ${period === 'all' ? 'tab-on' : ''}`}>All time</button>
        <span className="ml-auto" /><PersonFilterSelect value={who} onChange={setWho} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <div className="card p-4">
          <div className="text-[13px] text-soft">Open offers</div>
          <div className="font-display text-[34px] leading-[40px] tabular-nums whitespace-nowrap">{money(openValue)}</div>
          <div className="text-[13px] text-soft">{totals.offer_sent.count + totals.changes.count + totals.accepted.count} waiting on clients</div>
        </div>
        <div className="rounded-[14px] border-2 border-ink bg-volt p-4">
          <div className="text-[13px] text-ink">Confirmed</div>
          <div className="font-display text-[34px] leading-[40px] tabular-nums whitespace-nowrap">{money(totals.won.value)}</div>
          <div className="text-[13px] text-ink">{totals.won.count} {totals.won.count === 1 ? 'event' : 'events'}{period === '90' ? ' in the last 90 days' : ''}</div>
        </div>
        <div className="card p-4">
          <div className="text-[13px] text-soft">Win rate</div>
          <div className="font-display text-[34px] leading-[40px]">{rate === null ? '—' : `${rate}%`}</div>
          <div className="text-[13px] text-soft">confirmed out of decided</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {STAGES.map((s) => (
          <section key={s} className="rounded-[14px] bg-cream/70 p-2 min-h-40">
            <div className="px-2 pt-1 pb-2">
              <div className="flex items-center justify-between gap-2"><span className={`chip ${STAGE_STYLE[s]}`}>{STAGE_LABEL[s]}</span><span className="text-soft text-sm">{totals[s].count}</span></div>
              <div className="text-xs text-mute">{HINT[s]}</div>
              {totals[s].value > 0 && <div className="text-sm tabular-nums mt-0.5">{money(totals[s].value)}</div>}
            </div>
            <div className="space-y-2">
              {items.filter((x) => x.stage === s).slice(0, 40).map(({ r }) => (
                <Link key={r.id} to={`/app/inquiries/${r.id}`} className="block card p-3 hover:shadow-md transition-shadow">
                  <div className="font-medium text-sm leading-tight">{fullName(r)}</div>
                  {(r.company || r.label) && <div className="text-xs text-soft truncate">{[r.company, r.label].filter(Boolean).join(' · ')}</div>}
                  <div className="flex justify-between text-xs mt-1.5">
                    <span className="text-soft">{r.event_date ? fmtDate(r.event_date) : 'No date'}{r.guests ? ` · ${r.guests}` : ''}</span>
                    {r.value_gross ? <span className="tabular-nums">{money(r.value_gross)}</span> : null}
                  </div>
                  {s === 'lost' && r.lost_reason && <div className="text-xs text-bad mt-1">{r.lost_reason}</div>}
                  <div className="flex items-center justify-between mt-1"><span className="text-[11px] text-mute">updated {ago(r.updated_at)}</span><Avatar m={byId(r.assigned_to)} size={22} /></div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="card p-5 mt-6 max-w-2xl">
        <h2 className="font-display text-xl mb-2">Open tasks</h2>
        {myTasks.length ? (
          <ul className="space-y-1.5 text-sm">
            {myTasks.map((t) => (
              <li key={t.id} className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" onChange={() => done(t.id)} />
                <span className="flex-1">
                  {t.body}
                  {t.due_at && <span className={`ml-2 ${Date.parse(t.due_at) < Date.now() ? 'text-bad' : 'text-soft'}`}>due {fmtDate(t.due_at)}</span>}
                  {t.inquiry_id ? <Link className="ml-2 text-accent-deep" to={`/app/inquiries/${t.inquiry_id}`}>open</Link> : t.contact_id ? <Link className="ml-2 text-accent-deep" to={`/app/clients/${t.contact_id}`}>open</Link> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-soft">No open tasks. Add tasks from a request or a client page.</p>
        )}
      </section>
    </div>
  )
}
