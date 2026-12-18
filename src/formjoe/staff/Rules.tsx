import { useMemo, useRef, useState } from 'react'
import { split } from '@domain/money.ts'
import { priceSelection, type Selection } from '@domain/pricing.ts'
import { checkRules, describeScope, emptyScope, ruleKind, rulesFor, suggestionsFor, termsFor, type RuleProblem } from '@domain/rules.ts'
import { ruleToRow } from '@domain/db.ts'
import { tx } from '@domain/i18n.ts'
import type { Catalog, Localized, Rule, RuleEffect, RuleKind, RuleScope, Weekday } from '@domain/types.ts'
import { fn } from '../lib/api'
import { money } from '../lib/format'
import { table } from '../lib/supabase'
import { Chips, Drawer, Label, LField, NumberField, PageHead, PriceField } from '../ui/fields'
import { useCatalog, useSession } from './session'
import { toAttachment, type Attachment } from './Setup'
import { newId } from './Catalog'

const n = (l?: Localized) => tx(l ?? {}, 'en')
const g = (cents: number) => money(cents)

const KINDS: { kind: RuleKind; title: string; hint: string }[] = [
  { kind: 'pricing', title: 'Pricing', hint: 'Surcharges, discounts and minimum spends, added to the offer automatically.' },
  { kind: 'availability', title: 'Availability', hint: 'When a booking is not possible. The client sees why and gets alternatives.' },
  { kind: 'requirement', title: 'Requirements', hint: 'Services added automatically, or choices the client must make.' },
  { kind: 'upsell', title: 'Recommendations', hint: 'Shown to the client as suggestions at the right step.' },
  { kind: 'terms', title: 'Offer terms', hint: 'Printed on the offer when they apply: deposits, cancellation, payment.' },
  { kind: 'guidance', title: 'Assistant guidance', hint: 'How the booking assistant should talk. Internal, never shown as a rule.' },
]
const KIND_TITLE = Object.fromEntries(KINDS.map((k) => [k.kind, k.title])) as Record<RuleKind, string>

const EXAMPLES = [
  'Music must stop at 23:00 from Sunday to Thursday.',
  '€100 per hour for every hour after midnight.',
  'Weddings need a 30% deposit when the offer is accepted.',
  'Groups over 100 guests need one security guard per 50 guests.',
  'No bookings less than 7 days ahead.',
  'Always mention our sunset view for evening events on the rooftop.',
]

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Plain-language summary of what a rule does. */
export function describeEffect(c: Catalog, e: RuleEffect, scope: RuleScope): string {
  const p = (x: { amount: number; includesVat: boolean; vatRate: number }) => `${g(split(x).gross)} incl. VAT`
  switch (e.type) {
    case 'surcharge':
      return `${e.amount.amount < 0 ? 'Discount' : 'Adds'} ${p(e.amount)} ${{ event: 'per event', person: 'per guest', hour: 'per hour', hour_after: `per hour after ${scope.endsAfter ?? '?'}` }[e.basis]}`
    case 'percent':
      return `${e.value > 0 ? '+' : ''}${e.value}% on ${{ space: 'hall hire', fnb: 'food & drinks', total: 'the whole offer' }[e.target]}`
    case 'min_spend':
      return `Minimum ${{ fnb: 'food & drinks', total: 'total' }[e.target]} spend ${p(e.amount)}; the shortfall is charged`
    case 'block':
      return 'Not bookable'
    case 'lead_time':
      return `Book at least ${e.days} days ahead`
    case 'latest_end':
      return `Must end by ${e.time}`
    case 'require_extra':
      return `Adds ${n(c.extras.find((x) => x.id === e.extraId)?.name)}${e.perGuests ? `, one per ${e.perGuests} guests` : ''}`
    case 'require_fnb':
      return `Client must choose from ${n(c.fnbCategories.find((x) => x.id === e.categoryId)?.name)}`
    case 'suggest':
      return `Recommends ${[...e.extraIds.map((id) => n(c.extras.find((x) => x.id === id)?.name)), ...e.menuIds.map((id) => n(c.presetMenus.find((x) => x.id === id)?.name)), ...e.packageIds.map((id) => n(c.packages.find((x) => x.id === id)?.name))].join(', ')}`
    case 'terms':
      return 'Printed on the offer'
    case 'guidance':
      return 'Instruction for the booking assistant'
  }
}

export function Rules() {
  const { tenant } = useSession()
  const role = tenant?.role
  const { catalog, reload } = useCatalog()
  const [text, setText] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [last, setLast] = useState<{ reply: string; questions: string[]; skipped: { text: string; reason: string }[]; fallback?: boolean } | null>(null)
  const [edit, setEdit] = useState<Rule | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  // Anyone on the team can write rules and make them live; every change is kept in the history.
  const canEdit = !!role

  const problems = useMemo(() => {
    if (!catalog) return new Map<string, RuleProblem[]>()
    // Drafts are checked as if they were switched on, next to the active rules.
    const asIfOn = catalog.rules.filter((r) => r.status !== 'paused').map((r) => ({ ...r, status: 'active' as const }))
    const m = new Map<string, RuleProblem[]>()
    for (const p of checkRules(catalog, asIfOn)) m.set(p.ruleId, [...(m.get(p.ruleId) ?? []), p])
    return m
  }, [catalog])

  if (!catalog || !tenant) return <div className="text-soft">Loading…</div>
  const drafts = catalog.rules.filter((r) => r.status === 'draft')
  const active = catalog.rules.filter((r) => r.status === 'active')
  const paused = catalog.rules.filter((r) => r.status === 'paused')

  const parse = async () => {
    setBusy(true)
    setErr(null)
    try {
      const r = await fn<{ reply: string; questions: string[]; skipped: { text: string; reason: string }[]; fallback?: boolean }>('staff', 'rules/parse', { body: { tenantId: tenant.id, text, attachments: files } })
      setLast(r)
      setText('')
      setFiles([])
      await reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const setStatus = async (rules: Rule[], status: Rule['status']) => {
    setErr(null)
    for (const r of rules) {
      const { error } = await table('rules').update({ status }).eq('id', r.id)
      if (error) return setErr(error.message)
    }
    await reload()
  }
  const remove = async (r: Rule) => {
    if (!confirm(`Delete "${n(r.title)}"? Its history is kept.`)) return
    const { error } = await table('rules').delete().eq('id', r.id)
    if (error) return setErr(error.message)
    await reload()
  }
  const approvable = drafts.filter((d) => !(problems.get(d.id) ?? []).some((p) => p.severity === 'error'))

  return (
    <div className="max-w-4xl">
      <PageHead
        title="Rules & memory"
        sub="Write your house rules the way you would explain them to a new sales manager. FormJoe turns each one into a rule it applies to every offer, and nothing goes live until someone on your team approves it."
        actions={<button className="btn btn-ghost" onClick={() => setEdit(blankRule(catalog))} disabled={!canEdit}>+ Write one by hand</button>}
      />

      {canEdit && (
        <section className="card p-5 mb-6">
          <textarea
            className="field min-h-[130px]"
            placeholder={'For example:\n' + EXAMPLES.slice(0, 3).join('\n')}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap gap-2 mt-3">
            {EXAMPLES.map((x) => (
              <button key={x} className="chip !text-xs" onClick={() => setText((t) => (t ? `${t}\n${x}` : x))}>{x}</button>
            ))}
          </div>
          {files.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3 text-sm">
              {files.map((f, i) => (
                <span key={i} className="chip">{f.name ?? f.kind}<button className="ml-1 text-mute" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></span>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between mt-4 gap-3">
            <div className="text-sm text-soft">
              <button className="text-accent" onClick={() => fileRef.current?.click()}>+ Upload a document</button> <span className="text-mute">contract, terms, price list or past offer (PDF, photo or text)</span>
              <input ref={fileRef} type="file" multiple accept="image/*,application/pdf,.txt,.md,.csv" className="hidden" onChange={async (e) => { const fs = [...(e.target.files ?? [])]; setFiles([...files, ...(await Promise.all(fs.map(toAttachment)))]); e.target.value = '' }} />
            </div>
            <button className="btn btn-primary" disabled={busy || (!text.trim() && !files.length)} onClick={parse}>{busy ? 'Reading…' : 'Turn into rules'}</button>
          </div>
          {err && <p className="text-bad text-sm mt-3">{err}</p>}
          {last && (
            <div className="mt-4 rounded-xl bg-cream/60 p-4 text-sm space-y-2">
              {last.reply && <p>{last.reply}</p>}
              {last.questions.length > 0 && (
                <div><div className="font-medium">Questions before I can add the rest</div><ul className="list-disc pl-5">{last.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></div>
              )}
              {last.skipped.length > 0 && (
                <div><div className="font-medium">Not turned into rules</div><ul className="list-disc pl-5">{last.skipped.map((s, i) => <li key={i}>“{s.text}”: <span className="text-soft">{s.reason}</span></li>)}</ul></div>
              )}
            </div>
          )}
        </section>
      )}

      {drafts.length > 0 && (
        <section className="mb-8">
          <div className="flex items-end justify-between mb-3">
            <div>
              <h2 className="font-display text-xl">To review ({drafts.length})</h2>
              <p className="text-sm text-soft">Check each rule says what you meant. Approved rules apply to new offers straight away.</p>
            </div>
            {canEdit && approvable.length > 1 && <button className="btn btn-primary" onClick={() => setStatus(approvable, 'active')}>Approve all {approvable.length}</button>}
          </div>
          <div className="space-y-3">
            {drafts.map((r) => (
              <RuleCard key={r.id} c={catalog} r={r} problems={problems.get(r.id)} actions={canEdit && (
                <>
                  <button className="text-bad text-sm" onClick={() => remove(r)}>Discard</button>
                  <button className="btn btn-ghost !py-1.5" onClick={() => setEdit(r)}>Edit</button>
                  <button className="btn btn-primary !py-1.5" disabled={(problems.get(r.id) ?? []).some((p) => p.severity === 'error')} onClick={() => setStatus([r], 'active')}>Approve</button>
                </>
              )} />
            ))}
          </div>
        </section>
      )}

      {KINDS.map(({ kind, title, hint }) => {
        const rs = active.filter((r) => ruleKind(r) === kind)
        if (!rs.length) return null
        return (
          <section key={kind} className="mb-6">
            <h2 className="font-display text-xl">{title}</h2>
            <p className="text-sm text-soft mb-3">{hint}</p>
            <div className="space-y-3">
              {rs.map((r) => (
                <RuleCard key={r.id} c={catalog} r={r} problems={problems.get(r.id)} actions={canEdit && (
                  <>
                    <button className="text-soft text-sm" onClick={() => setStatus([r], 'paused')}>Pause</button>
                    <button className="btn btn-ghost !py-1.5" onClick={() => setEdit(r)}>Edit</button>
                  </>
                )} />
              ))}
            </div>
          </section>
        )
      })}

      {!active.length && !drafts.length && (
        <div className="card p-6 text-sm text-soft mb-6">No rules yet. Write a few above, or upload your terms and conditions and FormJoe will pick out the rules in them.</div>
      )}

      {paused.length > 0 && (
        <section className="mb-8">
          <h2 className="font-display text-xl mb-3">Paused</h2>
          <div className="space-y-3 opacity-75">
            {paused.map((r) => (
              <RuleCard key={r.id} c={catalog} r={r} actions={canEdit && (
                <>
                  <button className="text-bad text-sm" onClick={() => remove(r)}>Delete</button>
                  <button className="btn btn-ghost !py-1.5" onClick={() => setStatus([r], 'active')}>Resume</button>
                </>
              )} />
            ))}
          </div>
        </section>
      )}

      {(active.length > 0 || drafts.length > 0) && <Tester c={catalog} />}

      {edit && <RuleEditor c={catalog} initial={edit} onClose={async (saved) => { setEdit(null); if (saved) await reload() }} />}
    </div>
  )
}

function blankRule(c: Catalog): Rule {
  return { id: newId('rule'), tenantId: c.tenant.id, title: {}, statement: {}, scope: emptyScope(), effect: { type: 'terms' }, status: 'draft', source: { kind: 'typed' }, sort: c.rules.length }
}

export function RuleCard({ c, r, problems, actions }: { c: Catalog; r: Rule; problems?: RuleProblem[]; actions?: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="chip !text-xs">{KIND_TITLE[ruleKind(r)]}</span>
            <span className="font-medium">{n(r.title)}</span>
          </div>
          <p className="text-[15px] mt-1.5">{n(r.statement)}</p>
          <div className="text-sm text-soft mt-1.5">
            <span className="text-ink/80">{describeEffect(c, r.effect, r.scope)}</span> · {describeScope(c, r.scope)}
          </div>
          {r.source?.name && <div className="text-xs text-mute mt-1">From {r.source.name}</div>}
          {problems?.map((p, i) => (
            <div key={i} className={`text-sm mt-1.5 ${p.severity === 'error' ? 'text-bad' : 'text-warn'}`}>{p.severity === 'error' ? 'Needs fixing: ' : 'Check: '}{p.message}</div>
          ))}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </div>
  )
}

// ─────────────────────────────── Editor ───────────────────────────────

const EFFECTS: { type: RuleEffect['type']; label: string }[] = [
  { type: 'surcharge', label: 'Surcharge or fee' },
  { type: 'percent', label: 'Percentage up or down' },
  { type: 'min_spend', label: 'Minimum spend' },
  { type: 'block', label: 'Not bookable' },
  { type: 'lead_time', label: 'Book at least N days ahead' },
  { type: 'latest_end', label: 'Must end by a time' },
  { type: 'require_extra', label: 'Add a required service' },
  { type: 'require_fnb', label: 'Client must choose food & drinks from…' },
  { type: 'suggest', label: 'Recommend to the client' },
  { type: 'terms', label: 'Offer terms (text)' },
  { type: 'guidance', label: 'Guidance for the assistant (internal)' },
]

function defaultEffect(type: RuleEffect['type'], c: Catalog): RuleEffect {
  const zero = { amount: 0, vatRate: c.tenant.vat.standard, includesVat: true }
  switch (type) {
    case 'surcharge': return { type, basis: 'event', amount: zero }
    case 'percent': return { type, target: 'total', value: 10 }
    case 'min_spend': return { type, target: 'fnb', amount: zero }
    case 'lead_time': return { type, days: 7 }
    case 'latest_end': return { type, time: '23:00' }
    case 'require_extra': return { type, extraId: c.extras[0]?.id ?? '' }
    case 'require_fnb': return { type, categoryId: c.fnbCategories[0]?.id ?? '' }
    case 'suggest': return { type, extraIds: [], menuIds: [], packageIds: [] }
    default: return { type } as RuleEffect
  }
}

function RuleEditor({ c, initial, onClose }: { c: Catalog; initial: Rule; onClose: (saved: boolean) => void }) {
  const [r, setR] = useState<Rule>(initial)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const exists = c.rules.some((x) => x.id === r.id)
  const e = r.effect
  const setEffect = (x: Partial<RuleEffect>) => setR({ ...r, effect: { ...e, ...x } as RuleEffect })
  const setScope = (x: Partial<RuleScope>) => setR({ ...r, scope: { ...r.scope, ...x } })
  const problems = checkRules(c, [{ ...r, status: 'active' }]).filter((p) => p.ruleId === r.id && p.severity === 'error')
  const vats = [...new Set([c.tenant.vat.standard, c.tenant.vat.accommodation])]

  const save = async () => {
    if (!Object.values(r.title).some((x) => x?.trim())) return setErr('Give the rule a short name.')
    if (problems.length) return setErr(problems[0].message)
    setBusy(true)
    const { error } = await table('rules').upsert(ruleToRow(r))
    setBusy(false)
    if (error) return setErr(error.message)
    onClose(true)
  }

  return (
    <Drawer
      title={exists ? 'Edit rule' : 'New rule'}
      onClose={() => onClose(false)}
      footer={
        <div className="flex items-center justify-between gap-3">
          {err ? <span className="text-bad text-sm">{err}</span> : <span className="text-sm text-soft">{r.status === 'draft' ? 'Saved as a draft until you approve it.' : 'Changes apply to new offers.'}</span>}
          <button className="btn btn-primary" disabled={busy} onClick={save}>Save</button>
        </div>
      }
    >
      <LField label="Short name" value={r.title} onChange={(title) => setR({ ...r, title })} />
      <LField label={e.type === 'guidance' ? 'Instruction for the assistant' : 'The rule, as the client should read it'} value={r.statement} onChange={(statement) => setR({ ...r, statement })} multiline />

      <label className="block">
        <Label>What it does</Label>
        <select className="field" value={e.type} onChange={(ev) => setR({ ...r, effect: defaultEffect(ev.target.value as RuleEffect['type'], c) })}>
          {EFFECTS.map((x) => <option key={x.type} value={x.type}>{x.label}</option>)}
        </select>
      </label>

      {e.type === 'surcharge' && (
        <>
          <label className="block"><Label>Charged</Label>
            <select className="field" value={e.basis} onChange={(ev) => setEffect({ basis: ev.target.value as 'event' })}>
              <option value="event">Once per event</option><option value="person">Per guest</option><option value="hour">Per hour of the event</option><option value="hour_after">Per hour after a time</option>
            </select>
          </label>
          {e.basis === 'hour_after' && <label className="block"><Label hint="each started hour after this time is charged">After</Label><input className="field !w-32" type="time" value={r.scope.endsAfter ?? ''} onChange={(ev) => setScope({ endsAfter: ev.target.value || undefined })} /></label>}
          <PriceField label="Amount" value={e.amount} onChange={(amount) => setEffect({ amount })} vatRates={vats} />
        </>
      )}
      {e.type === 'percent' && (
        <div className="grid grid-cols-2 gap-3">
          <label><Label>On</Label>
            <select className="field" value={e.target} onChange={(ev) => setEffect({ target: ev.target.value as 'total' })}><option value="space">Hall hire</option><option value="fnb">Food & drinks</option><option value="total">The whole offer</option></select>
          </label>
          <label><Label hint="minus for a discount">Percent</Label><input className="field tabular-nums" inputMode="numeric" value={e.value} onChange={(ev) => setEffect({ value: Number(ev.target.value.replace(/[^\d.-]/g, '')) || 0 })} /></label>
        </div>
      )}
      {e.type === 'min_spend' && (
        <>
          <label className="block"><Label>Counted on</Label><select className="field" value={e.target} onChange={(ev) => setEffect({ target: ev.target.value as 'fnb' })}><option value="fnb">Food & drinks</option><option value="total">The whole offer</option></select></label>
          <PriceField label="Minimum" value={e.amount} onChange={(amount) => setEffect({ amount })} vatRates={vats} />
        </>
      )}
      {e.type === 'lead_time' && <NumberField label="Days ahead" value={e.days} onChange={(days) => setEffect({ days: days ?? 1 })} />}
      {e.type === 'latest_end' && <label className="block"><Label hint="after midnight is fine, e.g. 02:00">Latest end</Label><input className="field !w-32" type="time" value={e.time} onChange={(ev) => setEffect({ time: ev.target.value })} /></label>}
      {e.type === 'require_extra' && (
        <>
          <label className="block"><Label>Service</Label><select className="field" value={e.extraId} onChange={(ev) => setEffect({ extraId: ev.target.value })}>{c.extras.map((x) => <option key={x.id} value={x.id}>{n(x.name)}</option>)}</select></label>
          <NumberField label="One per how many guests?" hint="empty = one per event" value={e.perGuests} onChange={(perGuests) => setEffect({ perGuests })} />
        </>
      )}
      {e.type === 'require_fnb' && (
        <label className="block"><Label>Category</Label><select className="field" value={e.categoryId} onChange={(ev) => setEffect({ categoryId: ev.target.value })}>{c.fnbCategories.map((x) => <option key={x.id} value={x.id}>{n(x.name)}</option>)}</select></label>
      )}
      {e.type === 'suggest' && (
        <>
          <Chips label="Services" options={c.extras.map((x) => ({ id: x.id, name: n(x.name) }))} value={e.extraIds} onChange={(extraIds) => setEffect({ extraIds })} />
          <Chips label="Menus" options={c.presetMenus.map((x) => ({ id: x.id, name: n(x.name) }))} value={e.menuIds} onChange={(menuIds) => setEffect({ menuIds })} />
          {c.packages.length > 0 && <Chips label="Packages" options={c.packages.map((x) => ({ id: x.id, name: n(x.name) }))} value={e.packageIds} onChange={(packageIds) => setEffect({ packageIds })} />}
        </>
      )}

      <div className="border-t border-line pt-4">
        <div className="font-display text-lg mb-1">When it applies</div>
        <p className="text-sm text-soft mb-3">Leave everything empty for every booking.</p>
        <div className="space-y-4">
          <Chips label="Days of the week" options={DAYS.map((d, i) => ({ id: String(i), name: d }))} value={r.scope.weekdays.map(String)} onChange={(d) => setScope({ weekdays: d.map(Number).sort() as Weekday[] })} />
          <div className="grid grid-cols-2 gap-3">
            <label><Label>From date</Label><input className="field" type="date" value={r.scope.dateFrom ?? ''} onChange={(ev) => setScope({ dateFrom: ev.target.value || undefined })} /></label>
            <label><Label>To date</Label><input className="field" type="date" value={r.scope.dateTo ?? ''} onChange={(ev) => setScope({ dateTo: ev.target.value || undefined })} /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="From guests" value={r.scope.minGuests} onChange={(minGuests) => setScope({ minGuests })} />
            <NumberField label="Up to guests" value={r.scope.maxGuests} onChange={(maxGuests) => setScope({ maxGuests })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Event ends after</Label><input className="field" type="time" value={r.scope.endsAfter ?? ''} onChange={(ev) => setScope({ endsAfter: ev.target.value || undefined })} /></label>
            <label><Label>Event starts before</Label><input className="field" type="time" value={r.scope.startsBefore ?? ''} onChange={(ev) => setScope({ startsBefore: ev.target.value || undefined })} /></label>
          </div>
          <Chips label="Spaces" options={c.spaces.map((x) => ({ id: x.id, name: n(x.name) }))} value={r.scope.spaceIds} onChange={(spaceIds) => setScope({ spaceIds })} />
          {c.locations.length > 0 && <Chips label="Locations" options={c.locations.map((x) => ({ id: x.id, name: n(x.name) }))} value={r.scope.locationIds} onChange={(locationIds) => setScope({ locationIds })} />}
          {c.eventTypes.length > 0 && <Chips label="Event types" options={c.eventTypes.map((x) => ({ id: x.id, name: n(x.name) }))} value={r.scope.eventTypeIds} onChange={(eventTypeIds) => setScope({ eventTypeIds })} />}
        </div>
      </div>
      {problems.map((p, i) => <p key={i} className="text-bad text-sm">{p.message}</p>)}
    </Drawer>
  )
}

// ─────────────────────────────── Try a booking ───────────────────────────────

function Tester({ c }: { c: Catalog }) {
  const [withDrafts, setWithDrafts] = useState(true)
  const [s, setS] = useState<Selection>(() => ({ date: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10), startTime: '19:00', endTime: '00:00', guests: 60, spaceId: c.spaces.find((x) => x.active)?.id }))
  const [eventTypeId, setEventTypeId] = useState<string>('')
  const today = new Date().toISOString().slice(0, 10)
  const cat: Catalog = withDrafts ? { ...c, rules: c.rules.map((r) => (r.status === 'draft' ? { ...r, status: 'active' as const } : r)) } : c
  const sel: Selection = { ...s, eventTypeId: eventTypeId || undefined, today }
  const ctx = { ...sel }
  const without = priceSelection({ ...cat, rules: [] }, sel)
  const withR = priceSelection(cat, sel)
  const applying = rulesFor(cat, ctx).filter((r) => r.effect.type !== 'guidance')
  const added = withR.lines.filter((l) => l.ref.startsWith('rule:') || (l.detail && applying.some((r) => n(r.title) === n(l.detail))))
  const issues = withR.issues.filter((i) => i.code.startsWith('rule_'))
  const sugg = suggestionsFor(cat, ctx, { extraIds: [], menuIds: [] })
  const terms = termsFor(cat, ctx)

  return (
    <section className="card p-5 mt-8">
      <h2 className="font-display text-xl">Try a booking</h2>
      <p className="text-sm text-soft mb-4">See which rules apply to an example booking and what they change. Nothing is saved.</p>
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
        <label className="md:col-span-2"><Label>Date</Label><input className="field" type="date" value={s.date} onChange={(e) => setS({ ...s, date: e.target.value })} /></label>
        <label><Label>Start</Label><input className="field" type="time" value={s.startTime} onChange={(e) => setS({ ...s, startTime: e.target.value })} /></label>
        <label><Label>End</Label><input className="field" type="time" value={s.endTime} onChange={(e) => setS({ ...s, endTime: e.target.value })} /></label>
        <label className="col-span-2"><Label>Guests</Label><input className="field" inputMode="numeric" value={s.guests} onChange={(e) => setS({ ...s, guests: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></label>
        <label className="md:col-span-3"><Label>Space</Label><select className="field" value={s.spaceId ?? ''} onChange={(e) => setS({ ...s, spaceId: e.target.value || undefined })}>{c.spaces.map((x) => <option key={x.id} value={x.id}>{n(x.name)}</option>)}</select></label>
        <label className="md:col-span-3"><Label>Event type</Label><select className="field" value={eventTypeId} onChange={(e) => setEventTypeId(e.target.value)}><option value="">Any</option>{c.eventTypes.map((x) => <option key={x.id} value={x.id}>{n(x.name)}</option>)}</select></label>
      </div>
      <label className="flex items-center gap-2 text-sm mt-3"><input type="checkbox" checked={withDrafts} onChange={(e) => setWithDrafts(e.target.checked)} /> Include rules still waiting for review</label>

      <div className="mt-5 grid md:grid-cols-2 gap-5 text-sm">
        <div>
          <div className="font-medium mb-2">Rules that apply ({applying.length})</div>
          <p className="text-xs text-mute mb-2">Assistant guidance applies to every conversation and is not listed.</p>
          {applying.length ? (
            <ul className="space-y-1.5">{applying.map((r) => <li key={r.id}><span className="chip !text-xs mr-2">{KIND_TITLE[ruleKind(r)]}</span>{n(r.title)}{r.status === 'draft' && <span className="text-mute"> (draft)</span>}</li>)}</ul>
          ) : <p className="text-soft">None for this booking.</p>}
        </div>
        <div className="space-y-3">
          {issues.length > 0 && <div><div className="font-medium text-bad mb-1">Client would be told</div><ul className="list-disc pl-5">{issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul></div>}
          {added.length > 0 && (
            <div>
              <div className="font-medium mb-1">Added to the offer</div>
              <ul>{added.map((l) => <li key={l.ref} className="flex justify-between gap-3"><span>{l.qty > 1 ? `${l.qty} × ` : ''}{n(l.label)}</span><span className="tabular-nums">{g(l.gross)}</span></li>)}</ul>
            </div>
          )}
          <div className="flex justify-between border-t border-line pt-2"><span className="text-soft">Hall hire without rules</span><span className="tabular-nums">{g(without.totals.gross)}</span></div>
          <div className="flex justify-between font-medium"><span>Hall hire with rules</span><span className="tabular-nums">{g(withR.totals.gross)}</span></div>
          {sugg.length > 0 && <div><div className="font-medium mb-1">Recommended to the client</div><p className="text-soft">{sugg.map((x) => describeEffect(cat, x.rule.effect, x.rule.scope).replace('Recommends ', '')).join('; ')}</p></div>}
          {terms.length > 0 && <div><div className="font-medium mb-1">Terms on the offer</div><ul className="list-disc pl-5">{terms.map((t) => <li key={t.id}>{n(t.statement)}</li>)}</ul></div>}
        </div>
      </div>
    </section>
  )
}
