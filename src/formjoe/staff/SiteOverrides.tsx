import { useState } from 'react'
import { overrideToRow } from '@domain/db.ts'
import { tx } from '@domain/i18n.ts'
import type { Catalog, LocationOverride, OverrideKind, Price } from '@domain/types.ts'
import { money } from '../lib/format'
import { table } from '../lib/supabase'
import { Label, PriceField } from '../ui/fields'

const KIND_LABEL: Record<OverrideKind, string> = { fnb_item: 'Food or drink item', preset_menu: 'Set menu', extra: 'Service', package: 'Package', room: 'Room type' }
const n = (v: Record<string, string | undefined>) => tx(v, 'en')
const newId = () => `ovr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

function itemsOf(c: Catalog, k: OverrideKind): { id: string; name: string; price?: Price; priceDouble?: Price }[] {
  switch (k) {
    case 'fnb_item':
      return c.fnbItems.map((i) => ({ id: i.id, name: `${n(c.fnbCategories.find((x) => x.id === i.categoryId)?.name ?? {})} · ${n(i.name)}`, price: i.price }))
    case 'preset_menu':
      return c.presetMenus.map((m) => ({ id: m.id, name: n(m.name), price: m.price }))
    case 'extra':
      return c.extras.map((x) => ({ id: x.id, name: n(x.name), price: x.percent ? undefined : x.price }))
    case 'package':
      return c.packages.map((p) => ({ id: p.id, name: n(p.name), price: p.price }))
    case 'room':
      return c.roomTypes.map((r) => ({ id: r.id, name: n(r.name), price: r.priceSingle, priceDouble: r.priceDouble }))
  }
}

const gross = (p?: Price) => (p ? money(p.includesVat ? p.amount : Math.round(p.amount * (1 + p.vatRate / 100))) : '')

/**
 * The catalog is shared by every site; here a site changes the price of an item or stops
 * selling it. Everything not listed is sold at this site as in the shared catalog.
 */
export function SiteOverrides({ catalog, locationId }: { catalog: Catalog; locationId: string }) {
  const [list, setList] = useState<LocationOverride[]>(() => (catalog.locationOverrides ?? []).filter((o) => o.locationId === locationId))
  const [kind, setKind] = useState<OverrideKind>('fnb_item')
  const [itemId, setItemId] = useState('')
  const [mode, setMode] = useState<'price' | 'hidden'>('price')
  const [price, setPrice] = useState<Price | undefined>()
  const [priceDouble, setPriceDouble] = useState<Price | undefined>()
  const [err, setErr] = useState<string | null>(null)
  const vats = [catalog.tenant.vat.standard, catalog.tenant.vat.accommodation, 0]
  const items = itemsOf(catalog, kind)
  const picked = items.find((i) => i.id === itemId)

  const pick = (id: string) => {
    setItemId(id)
    const it = items.find((i) => i.id === id)
    setPrice(it?.price)
    setPriceDouble(it?.priceDouble)
    if (!it?.price) setMode('hidden')
  }
  const save = async () => {
    setErr(null)
    if (!picked) return setErr('Pick an item.')
    const existing = list.find((o) => o.kind === kind && o.itemId === itemId)
    const o: LocationOverride = { id: existing?.id ?? newId(), tenantId: catalog.tenant.id, locationId, kind, itemId, hidden: mode === 'hidden', price: mode === 'price' ? price : undefined, priceDouble: mode === 'price' && kind === 'room' ? priceDouble : undefined }
    const { error } = await table('location_overrides').upsert(overrideToRow(o), { onConflict: 'location_id,kind,item_id' })
    if (error) return setErr(error.message)
    setList([...list.filter((x) => x.id !== o.id && !(x.kind === kind && x.itemId === itemId)), o])
    setItemId('')
  }
  const remove = async (o: LocationOverride) => {
    await table('location_overrides').delete().eq('id', o.id)
    setList(list.filter((x) => x.id !== o.id))
  }
  const nameOf = (o: LocationOverride) => itemsOf(catalog, o.kind).find((i) => i.id === o.itemId)?.name ?? 'Removed item'

  return (
    <div className="space-y-3">
      <div>
        <Label>Prices and items at this site</Label>
        <p className="text-sm text-soft">Menus, services and packages are shared by all your sites. Change a price here, or stop selling an item here. Everything else is sold as in the shared catalog.</p>
      </div>
      {list.length > 0 && (
        <ul className="divide-y divide-line border-y border-line text-sm">
          {list.map((o) => (
            <li key={o.id} className="py-2 flex items-center gap-3">
              <span className="flex-1">
                {nameOf(o)} <span className="text-soft">· {KIND_LABEL[o.kind].toLowerCase()}</span>
              </span>
              <span className={o.hidden ? 'text-bad' : 'tabular-nums'}>{o.hidden ? 'Not sold here' : [gross(o.price), o.priceDouble && `${gross(o.priceDouble)} double`].filter(Boolean).join(' / ')}</span>
              <button className="text-soft hover:text-bad" aria-label="Remove" onClick={() => remove(o)}>✕</button>
            </li>
          ))}
        </ul>
      )}
      <div className="rounded-xl border border-line p-3 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <select className="field" value={kind} onChange={(e) => { setKind(e.target.value as OverrideKind); setItemId('') }}>
            {(Object.keys(KIND_LABEL) as OverrideKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
          <select className="field" value={itemId} onChange={(e) => pick(e.target.value)}>
            <option value="">Choose…</option>
            {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </div>
        {picked && (
          <>
            <div className="flex gap-2">
              {picked.price && <button className={`chip !text-sm ${mode === 'price' ? '!bg-ink !text-paper' : ''}`} onClick={() => setMode('price')}>Different price here</button>}
              <button className={`chip !text-sm ${mode === 'hidden' ? '!bg-ink !text-paper' : ''}`} onClick={() => setMode('hidden')}>Not sold here</button>
            </div>
            {mode === 'price' && picked.price && (
              <>
                <PriceField label={kind === 'room' ? 'Single use / night here' : `Price here (shared: ${gross(picked.price)})`} value={price} onChange={setPrice} vatRates={vats} />
                {kind === 'room' && <PriceField label="Double use / night here" value={priceDouble} onChange={setPriceDouble} vatRates={vats} />}
              </>
            )}
            <div className="flex items-center justify-between">
              <span className="text-bad text-sm">{err}</span>
              <button className="btn btn-primary !py-1.5" onClick={save}>Save for this site</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
