import { useState } from 'react'
import { feeToRow } from '@domain/db.ts'
import { describeFee, emptyScope, PER_LABEL, PERCENT_BASE } from '@domain/fees.ts'
import { tx } from '@domain/i18n.ts'
import type { Catalog, Fee, PercentBase, RuleScope } from '@domain/types.ts'
import { table } from '../lib/supabase'
import { Drawer, Label, LField, PriceField, Toggle } from '../ui/fields'
import { ScopeFields } from './Rules'

const n = (v?: Record<string, string | undefined>) => tx(v ?? {}, 'en')
const newId = () => `fee_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Short "where/when" summary of a fee's conditions. */
export function conditionsText(c: Catalog, w: RuleScope): string {
  const parts = [
    w.spaceIds.length && w.spaceIds.map((id) => n(c.spaces.find((s) => s.id === id)?.name)).join(', '),
    w.locationIds.length && w.locationIds.map((id) => n(c.locations.find((s) => s.id === id)?.name)).join(', '),
    w.eventTypeIds.length && w.eventTypeIds.map((id) => n(c.eventTypes.find((s) => s.id === id)?.name)).join(', '),
    w.weekdays.length && w.weekdays.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', '),
    (w.dateFrom || w.dateTo) && `${w.dateFrom ?? '…'} to ${w.dateTo ?? '…'}`,
    (w.minGuests || w.maxGuests) && `${w.minGuests ?? 1}–${w.maxGuests ?? '∞'} guests`,
    w.endsAfter && `ending after ${w.endsAfter}`,
    w.startsBefore && `starting before ${w.startsBefore}`,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'every event'
}

/** Catalog → Fees: the venue's own charges. Clients never choose these. */
export function FeesTab({ catalog, reload }: { catalog: Catalog; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<Fee | null>(null)
  const fees = catalog.fees ?? []
  const blank = (): Fee => ({
    id: newId(),
    tenantId: catalog.tenant.id,
    name: {},
    charge: { kind: 'percent', value: 10, of: 'fnb', vatRate: catalog.tenant.vat.standard },
    auto: true,
    when: emptyScope(),
    active: true,
    sort: fees.length,
  })
  const toggle = async (f: Fee) => {
    await table('fees').update({ active: !f.active }).eq('id', f.id)
    await reload()
  }
  return (
    <div>
      <p className="text-sm text-soft mb-3 max-w-3xl">
        Charges your venue decides on: a service fee, a late-night fee, a weekend surcharge, a discount. Clients never choose them; they only see them as lines on the offer.
        An automatic fee is added whenever its conditions match the event. Your team can also add a fee to one event, or waive an automatic one there, from the request page. No fees here means nothing is charged.
      </p>
      <div className="card overflow-hidden">
        <ul className="divide-y divide-line">
          {fees.map((f) => (
            <li key={f.id} className="px-5 py-3 flex items-center gap-4 hover:bg-voice-soft">
              <button className="flex-1 text-left" onClick={() => setEdit(f)}>
                <div className="font-medium">{n(f.name)}</div>
                <div className="text-sm text-soft">{describeFee(catalog, f)}{f.auto ? `: ${conditionsText(catalog, f.when)}` : ''}</div>
              </button>
              <label className="flex items-center gap-2 text-sm text-soft"><input type="checkbox" checked={f.active} onChange={() => toggle(f)} />{f.active ? 'On' : 'Off'}</label>
            </li>
          ))}
          {!fees.length && <li className="px-5 py-8 text-center text-soft">No fees. Your offers have no extra charges.</li>}
        </ul>
        <button className="w-full text-left px-5 py-3 border-t border-line text-accent-deep" onClick={() => setEdit(blank())}>+ Add a fee</button>
      </div>
      {edit && <FeeEditor catalog={catalog} initial={edit} onClose={async (saved) => { setEdit(null); if (saved) await reload() }} />}
    </div>
  )
}

function FeeEditor({ catalog, initial, onClose }: { catalog: Catalog; initial: Fee; onClose: (saved: boolean) => void }) {
  const [f, setF] = useState<Fee>(initial)
  const [err, setErr] = useState<string | null>(null)
  const exists = (catalog.fees ?? []).some((x) => x.id === f.id)
  const vats = [...new Set([catalog.tenant.vat.standard, catalog.tenant.vat.accommodation, 0])]
  const ch = f.charge
  const setWhen = (x: Partial<RuleScope>) => setF({ ...f, when: { ...f.when, ...x } })

  const save = async () => {
    setErr(null)
    if (!Object.values(f.name).some((x) => x?.trim())) return setErr('Give the fee a name.')
    if (ch.kind === 'percent' && !Number.isFinite(ch.value)) return setErr('Enter a percentage.')
    if (ch.kind === 'fixed' && !ch.price.amount) return setErr('Enter an amount.')
    if (ch.kind === 'fixed' && ch.per === 'hour_after' && !f.when.endsAfter) return setErr('Set the time after which each hour is charged (under When it applies: "Event ends after").')
    const { error } = await table('fees').upsert(feeToRow(f))
    if (error) return setErr(error.message)
    onClose(true)
  }
  const remove = async () => {
    if (!confirm(`Delete the fee "${n(f.name)}"? Offers already sent keep it.`)) return
    await table('fees').delete().eq('id', f.id)
    onClose(true)
  }

  return (
    <Drawer
      title={exists ? 'Edit fee' : 'New fee'}
      onClose={() => onClose(false)}
      footer={
        <>
          {exists ? <button className="text-bad text-sm" onClick={remove}>Delete</button> : <span />}
          <span className="text-bad text-sm">{err}</span>
          <button className="btn btn-primary" onClick={save}>Save</button>
        </>
      }
    >
      <LField label="Name, as it appears on the offer" value={f.name} onChange={(name) => setF({ ...f, name })} />
      <LField label="Explanation under the line on the offer (optional)" value={f.description ?? {}} onChange={(description) => setF({ ...f, description })} multiline />

      <div>
        <Label>Amount</Label>
        <div className="flex gap-2 mb-3">
          <button className={`pill !text-[14px] !py-1 !px-3 ${ch.kind === 'percent' ? 'pill-on' : ''}`} onClick={() => setF({ ...f, charge: { kind: 'percent', value: 10, of: 'fnb', vatRate: catalog.tenant.vat.standard } })}>A percentage</button>
          <button className={`pill !text-[14px] !py-1 !px-3 ${ch.kind === 'fixed' ? 'pill-on' : ''}`} onClick={() => setF({ ...f, charge: { kind: 'fixed', price: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true }, per: 'event' } })}>A fixed amount</button>
        </div>
        {ch.kind === 'percent' ? (
          <div className="grid grid-cols-3 gap-3">
            <label><Label hint="any number; minus = discount">Percent</Label><input className="field tabular-nums" type="number" step="any" value={Number.isFinite(ch.value) ? ch.value : ''} onChange={(e) => setF({ ...f, charge: { ...ch, value: e.target.value === '' ? NaN : Number(e.target.value) } })} /></label>
            <label><Label>Of</Label><select className="field" value={ch.of} onChange={(e) => setF({ ...f, charge: { ...ch, of: e.target.value as PercentBase } })}>{(Object.keys(PERCENT_BASE) as PercentBase[]).map((k) => <option key={k} value={k}>{PERCENT_BASE[k]}</option>)}</select></label>
            <label><Label>VAT on it</Label><select className="field" value={ch.vatRate} onChange={(e) => setF({ ...f, charge: { ...ch, vatRate: Number(e.target.value) } })}>{vats.map((r) => <option key={r} value={r}>{r}%</option>)}</select></label>
          </div>
        ) : (
          <div className="space-y-3">
            <PriceField label="Amount" value={ch.price} onChange={(price) => setF({ ...f, charge: { ...ch, price } })} vatRates={vats} />
            <label className="block"><Label>Charged</Label>
              <select className="field" value={ch.per} onChange={(e) => setF({ ...f, charge: { ...ch, per: e.target.value as typeof ch.per } })}>
                {(Object.keys(PER_LABEL) as (keyof typeof PER_LABEL)[]).map((k) => <option key={k} value={k}>{k === 'event' ? 'Once per event' : k === 'hour_after' ? 'Per hour after a time (set below)' : PER_LABEL[k][0].toUpperCase() + PER_LABEL[k].slice(1)}</option>)}
              </select>
            </label>
          </div>
        )}
      </div>

      <div>
        <Label>How it gets on an offer</Label>
        <div className="space-y-1.5 text-sm">
          <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={f.auto} onChange={() => setF({ ...f, auto: true })} /><span><b className="font-medium">Automatically</b> <span className="text-soft">whenever the conditions below match. Your team can waive it on one event.</span></span></label>
          <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={!f.auto} onChange={() => setF({ ...f, auto: false })} /><span><b className="font-medium">Only when your team adds it</b> <span className="text-soft">to a specific event, from the request page.</span></span></label>
        </div>
      </div>

      {(f.auto || (ch.kind === 'fixed' && ch.per === 'hour_after')) && (
        <ScopeFields c={catalog} scope={f.when} onChange={setWhen} hint={f.auto ? 'The fee is added when all of these match. Leave everything empty to add it to every event.' : 'Only the "Event ends after" time is used, for the per-hour charge.'} />
      )}
      <Toggle label="On" checked={f.active} onChange={(active) => setF({ ...f, active })} />
    </Drawer>
  )
}

