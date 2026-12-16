import { useState } from 'react'
import { categoryToRow, eventTypeToRow, extraToRow, itemToRow, menuToRow, policyToRow, roomToRow, setupStyleToRow, spaceToRows, type CatalogTable } from '@domain/db.ts'
import { tx } from '@domain/i18n.ts'
import type { TablesInsert } from '@/integrations/supabase/types'
import { split } from '@domain/money.ts'
import type { Catalog, EventType, Extra, FnbCategory, FnbItem, Policy, PresetMenu, Price, RoomType, SetupStyle, Space } from '@domain/types.ts'
import { money } from '../lib/format'
import { supabase } from '../lib/supabase'
import { Chips, Drawer, Label, LField, NumberField, PageHead, PriceField, Toggle } from '../ui/fields'
import { useCatalog } from './session'

const TABS = ['Spaces', 'Food and drinks', 'Extras', 'Rooms', 'Event types', 'Setups', 'Terms'] as const
type Tab = (typeof TABS)[number]
const n = (l: Record<string, string | undefined>) => tx(l, 'en')
export const newId = (p: string) => `${p}_${crypto.randomUUID().slice(0, 8)}`
const g = (p?: Price) => (p ? money(split(p).gross) : '—')

export async function upload(tenantId: string, file: File): Promise<string> {
  const path = `${tenantId}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`
  const { error } = await supabase.storage.from('catalog-media').upload(path, file, { upsert: false })
  if (error) throw error
  return supabase.storage.from('catalog-media').getPublicUrl(path).data.publicUrl
}

export function Images({ tenantId, value, onChange }: { tenantId: string; value: string[]; onChange: (v: string[]) => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <div>
      <Label hint="the first three show in the client carousel">Photos</Label>
      <div className="flex flex-wrap gap-2">
        {value.map((src, i) => (
          <div key={src} className="relative">
            <img src={src} alt="" className="h-20 w-28 object-cover rounded-lg" />
            <button className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-ink text-paper text-xs" onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button>
            {i > 0 && <button className="absolute bottom-1 left-1 h-5 px-1 rounded bg-white/90 text-[10px]" onClick={() => onChange([value[i], ...value.filter((_, j) => j !== i)])}>first</button>}
          </div>
        ))}
        <label className="h-20 w-28 rounded-lg border border-dashed border-line grid place-items-center text-sm text-soft cursor-pointer hover:bg-cream">
          {busy ? '…' : '+ Add'}
          <input type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
            setBusy(true)
            try { onChange([...value, ...(await Promise.all([...(e.target.files ?? [])].map((f) => upload(tenantId, f))))]) } finally { setBusy(false) }
          }} />
        </label>
      </div>
    </div>
  )
}

export function CatalogEditor() {
  const { catalog, reload } = useCatalog()
  const [tab, setTab] = useState<Tab>('Spaces')
  const [edit, setEdit] = useState<{ kind: string; value: unknown } | null>(null)
  if (!catalog) return <div className="text-soft">Loading…</div>
  const tid = catalog.tenant.id
  const close = async () => { setEdit(null); await reload() }

  return (
    <div>
      <PageHead title="Catalog" sub="Everything here is yours to add, rename, reorder or delete. Clients only ever see active spaces." />
      <div className="flex flex-wrap gap-2 mb-5">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`chip !text-sm !px-3 !py-1.5 ${tab === t ? '!bg-ink !text-paper' : ''}`}>{t}</button>)}
      </div>

      {tab === 'Spaces' && (
        <List
          add={() => setEdit({ kind: 'space', value: { id: newId('space'), tenantId: tid, name: {}, description: {}, capacity: 0, features: [], images: [], setups: [], eventTypeIds: [], fnbCategoryIds: [], availability: [{ from: '09:00', to: '23:00' }], pricing: { mode: 'flat', rent: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true } }, addOnSpaces: [], exclusivity: 'unspecified', tags: [], sort: catalog.spaces.length, active: false } satisfies Space })}
          rows={catalog.spaces.map((s) => ({ key: s.id, img: s.images[0], title: n(s.name), sub: `${s.setups.map((x) => `${n(catalog.setupStyles.find((y) => y.id === x.setupStyleId)?.name ?? {})} ${x.capacity}`).join(' · ') || 'No setups yet'}`, right: s.pricing.mode === 'flat' ? g(s.pricing.rent) : `${g(s.pricing.hourly)}/h`, badge: s.active ? undefined : 'draft', onClick: () => setEdit({ kind: 'space', value: s }) }))}
        />
      )}
      {tab === 'Food and drinks' && <FnbTab catalog={catalog} onEdit={setEdit} />}
      {tab === 'Extras' && (
        <List
          add={() => setEdit({ kind: 'extra', value: { id: newId('extra'), tenantId: tid, name: {}, price: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true }, unit: 'event', maxQty: 1, options: [], spaceIds: [], complimentaryInSpaceIds: [], sort: catalog.extras.length } satisfies Extra })}
          rows={catalog.extras.map((x) => ({ key: x.id, title: n(x.name), sub: x.complimentaryInSpaceIds.length ? `Free in ${x.complimentaryInSpaceIds.map((id) => n(catalog.spaces.find((s) => s.id === id)?.name ?? {})).join(', ')}` : x.spaceIds.length ? `${x.spaceIds.length} spaces` : 'All spaces', right: g(x.price), onClick: () => setEdit({ kind: 'extra', value: x }) }))}
        />
      )}
      {tab === 'Rooms' && (
        <List
          add={() => setEdit({ kind: 'room', value: { id: newId('room'), tenantId: tid, name: {}, amenities: {}, images: [], priceSingle: { amount: 0, vatRate: catalog.tenant.vat.accommodation, includesVat: false }, priceDouble: { amount: 0, vatRate: catalog.tenant.vat.accommodation, includesVat: false }, sort: catalog.roomTypes.length } satisfies RoomType })}
          rows={catalog.roomTypes.map((r) => ({ key: r.id, img: r.images[0], title: n(r.name), sub: n(r.amenities), right: `${g(r.priceSingle)} / ${g(r.priceDouble)}`, onClick: () => setEdit({ kind: 'room', value: r }) }))}
        />
      )}
      {tab === 'Event types' && (
        <List
          add={() => setEdit({ kind: 'event_type', value: { id: newId('et'), tenantId: tid, name: {}, fnbCategoryIds: [] } satisfies EventType })}
          rows={catalog.eventTypes.map((e) => ({ key: e.id, title: `${e.icon ?? ''} ${n(e.name)}`, sub: `${e.fnbCategoryIds.length} F&B categories`, onClick: () => setEdit({ kind: 'event_type', value: e }) }))}
        />
      )}
      {tab === 'Setups' && (
        <List
          add={() => setEdit({ kind: 'setup_style', value: { id: newId('setup'), key: '', name: {} } satisfies SetupStyle })}
          rows={catalog.setupStyles.map((s) => ({ key: s.id, title: n(s.name), sub: s.key, onClick: () => setEdit({ kind: 'setup_style', value: s }) }))}
        />
      )}
      {tab === 'Terms' && (
        <List
          add={() => setEdit({ kind: 'policy', value: { id: newId('pol'), tenantId: tid, name: '', body: {}, eventTypeIds: [] } satisfies Policy })}
          rows={catalog.policies.map((p) => ({ key: p.id, title: p.name, sub: p.eventTypeIds.map((id) => n(catalog.eventTypes.find((e) => e.id === id)?.name ?? {})).join(', '), right: p.depositPercent ? `${p.depositPercent}% deposit` : '', onClick: () => setEdit({ kind: 'policy', value: p }) }))}
        />
      )}

      {edit && <Editor catalog={catalog} kind={edit.kind} initial={edit.value} onClose={close} />}
    </div>
  )
}

export function List({ rows, add }: { rows: { key: string; title: string; sub?: string; right?: string; img?: string; badge?: string; onClick: () => void }[]; add: () => void }) {
  return (
    <div className="card divide-y divide-line">
      {rows.map((r) => (
        <button key={r.key} onClick={r.onClick} className="w-full text-left px-5 py-3 flex items-center gap-4 hover:bg-cream/40">
          {r.img !== undefined && (r.img ? <img src={r.img} alt="" className="h-12 w-16 rounded-lg object-cover" /> : <div className="h-12 w-16 rounded-lg bg-cream" />)}
          <div className="flex-1 min-w-0"><div className="font-medium truncate">{r.title || 'Untitled'} {r.badge && <span className="chip !bg-warn-soft !text-warn ml-1">{r.badge}</span>}</div>{r.sub && <div className="text-sm text-soft truncate">{r.sub}</div>}</div>
          {r.right && <div className="text-sm tabular-nums text-soft">{r.right}</div>}
        </button>
      ))}
      <button onClick={add} className="w-full px-5 py-3 text-left text-accent hover:bg-cream/40">+ Add</button>
    </div>
  )
}

export function FnbTab({ catalog, onEdit }: { catalog: Catalog; onEdit: (e: { kind: string; value: unknown }) => void }) {
  const tid = catalog.tenant.id
  const vat = catalog.tenant.vat.standard
  return (
    <div className="space-y-5">
      {catalog.fnbCategories.map((c) => (
        <section key={c.id} className="card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 bg-cream/50">
            <button className="text-left" onClick={() => onEdit({ kind: 'category', value: c })}>
              <span className="font-display text-lg">{c.icon} {n(c.name)}</span>
              <span className="text-sm text-soft ml-2">{c.presentation.replace(/_/g, ' ')}{c.countsTowardMinDrinkSpend ? ' · counts toward drink minimum' : ''}</span>
            </button>
            <div className="flex gap-2 text-sm">
              <button className="text-accent" onClick={() => onEdit({ kind: 'item', value: { id: newId('item'), categoryId: c.id, name: {}, description: {}, price: { amount: 0, vatRate: vat, includesVat: true }, unit: 'piece', dietary: [], sort: 99 } satisfies FnbItem })}>+ Item</button>
              <button className="text-accent" onClick={() => onEdit({ kind: 'menu', value: { id: newId('menu'), categoryId: c.id, name: {}, description: {}, pricing: 'per_person', price: { amount: 0, vatRate: vat, includesVat: true }, courses: [], includes: [], sort: 99 } satisfies PresetMenu })}>+ Menu</button>
            </div>
          </div>
          <ul className="divide-y divide-line text-sm">
            {catalog.presetMenus.filter((m) => m.categoryId === c.id).map((m) => (
              <li key={m.id}><button className="w-full px-5 py-2.5 flex justify-between hover:bg-cream/40" onClick={() => onEdit({ kind: 'menu', value: m })}><span>{n(m.name)} <span className="text-soft">· {m.pricing === 'per_person' ? 'per person' : 'pack'}{m.courses.length ? ` · ${m.courses.length} courses` : ''}</span></span><span className="tabular-nums">{m.price.amount ? g(m.price) : 'by dish'}</span></button></li>
            ))}
            {catalog.fnbItems.filter((i) => i.categoryId === c.id).map((i) => (
              <li key={i.id}><button className="w-full px-5 py-2.5 flex justify-between hover:bg-cream/40" onClick={() => onEdit({ kind: 'item', value: i })}><span>{n(i.name)}{i.serving && <span className="text-soft"> · {i.serving}</span>}</span><span className="tabular-nums">{g(i.price)}</span></button></li>
            ))}
          </ul>
        </section>
      ))}
      <button className="btn btn-ghost" onClick={() => onEdit({ kind: 'category', value: { id: newId('cat'), tenantId: tid, name: {}, description: {}, presentation: 'per_item', countsTowardMinDrinkSpend: false, sort: catalog.fnbCategories.length } satisfies FnbCategory })}>+ Add category</button>
    </div>
  )
}

// ─────────────────────────────── Editors ───────────────────────────────

const TABLE: Record<string, Exclude<CatalogTable, 'space_setups'>> = { category: 'fnb_categories', item: 'fnb_items', menu: 'preset_menus', space: 'spaces', extra: 'extras', room: 'room_types', event_type: 'event_types', setup_style: 'setup_styles', policy: 'policies' }

export function Editor({ catalog, kind, initial, onClose }: { catalog: Catalog; kind: string; initial: unknown; onClose: () => void }) {
  // deno-lint-ignore no-explicit-any
  const [v, setV] = useState<any>(structuredClone(initial))
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const tid = catalog.tenant.id
  const exists = (() => {
    const lists: Record<string, { id: string }[]> = { category: catalog.fnbCategories, item: catalog.fnbItems, menu: catalog.presetMenus, space: catalog.spaces, extra: catalog.extras, room: catalog.roomTypes, event_type: catalog.eventTypes, setup_style: catalog.setupStyles, policy: catalog.policies }
    return lists[kind].some((x) => x.id === v.id)
  })()
  const vats = [catalog.tenant.vat.standard, catalog.tenant.vat.accommodation, 0]
  // deno-lint-ignore no-explicit-any
  const set = (k: string) => (val: any) => setV({ ...v, [k]: val })

  const save = async () => {
    setSaving(true)
    setErr(null)
    try {
      if (kind === 'space') {
        const sp = { ...(v as Space), active: (v as Space).active && (v as Space).setups.length > 0, capacity: Math.max((v as Space).capacity || 0, ...(v as Space).setups.map((s) => s.capacity)) }
        const { space, setups } = spaceToRows(sp)
        await must(supabase.from('spaces').upsert(space))
        await must(supabase.from('space_setups').delete().eq('space_id', sp.id))
        if (setups.length) await must(supabase.from('space_setups').insert(setups as TablesInsert<'space_setups'>[]))
      } else {
        const row =
          kind === 'category' ? categoryToRow(v) : kind === 'item' ? itemToRow(v, tid) : kind === 'menu' ? menuToRow(v, tid) : kind === 'extra' ? extraToRow(v) : kind === 'room' ? roomToRow(v) : kind === 'event_type' ? eventTypeToRow(v) : kind === 'setup_style' ? setupStyleToRow({ ...v, key: v.key || n(v.name).toLowerCase().replace(/[^a-z0-9]+/g, '_') }, tid) : policyToRow(v)
        await must(supabase.from(TABLE[kind]!).upsert(row as never))
      }
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  const remove = async () => {
    if (!confirm('Delete this permanently?')) return
    try {
      await must(supabase.from(TABLE[kind]!).delete().eq('id', v.id))
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const spaces = catalog.spaces.map((s) => ({ id: s.id, name: n(s.name) }))
  const cats = catalog.fnbCategories.map((c) => ({ id: c.id, name: n(c.name) }))
  const ets = catalog.eventTypes.map((e) => ({ id: e.id, name: n(e.name) }))

  return (
    <Drawer
      title={`${exists ? 'Edit' : 'New'} ${kind.replace('_', ' ')}`}
      onClose={onClose}
      footer={<>{exists ? <button className="text-bad text-sm" onClick={remove}>Delete</button> : <span />}<span className="text-bad text-sm self-center">{err}</span><button className="btn btn-primary" disabled={saving} onClick={save}>Save</button></>}
    >
      {kind === 'setup_style' || kind === 'event_type' || kind === 'category' || kind === 'item' || kind === 'menu' || kind === 'space' || kind === 'extra' || kind === 'room' ? (
        <LField label="Name" value={v.name} onChange={set('name')} />
      ) : (
        <label className="block"><Label>Name</Label><input className="field" value={v.name} onChange={(e) => set('name')(e.target.value)} /></label>
      )}

      {kind === 'space' && (
        <>
          <LField label="Description" value={v.description} onChange={set('description')} multiline />
          <Images tenantId={tid} value={v.images} onChange={set('images')} />
          <div>
            <Label hint="capacity per setup; the client sees the photo">Setups</Label>
            <div className="space-y-2">
              {catalog.setupStyles.map((st) => {
                const cur = (v as Space).setups.find((s) => s.setupStyleId === st.id)
                return (
                  <div key={st.id} className="flex items-center gap-3">
                    <Toggle label={n(st.name)} checked={!!cur} onChange={(on) => set('setups')(on ? [...v.setups, { setupStyleId: st.id, capacity: v.capacity || 10 }] : v.setups.filter((s: { setupStyleId: string }) => s.setupStyleId !== st.id))} />
                    {cur && <input className="field !w-24 !py-1.5 ml-auto" inputMode="numeric" value={cur.capacity} onChange={(e) => set('setups')(v.setups.map((s: { setupStyleId: string }) => (s.setupStyleId === st.id ? { ...s, capacity: Number(e.target.value) || 0 } : s)))} />}
                    {cur && (
                      <label className="text-xs text-accent cursor-pointer">{cur.imageUrl ? 'photo ✓' : '+ photo'}<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const url = await upload(tid, f); set('setups')(v.setups.map((s: { setupStyleId: string }) => (s.setupStyleId === st.id ? { ...s, imageUrl: url } : s))) }} /></label>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Available from</Label><input className="field" type="time" value={v.availability[0]?.from ?? ''} onChange={(e) => set('availability')([{ ...(v.availability[0] ?? {}), from: e.target.value }])} /></label>
            <label><Label>Until</Label><input className="field" type="time" value={v.availability[0]?.to ?? ''} onChange={(e) => set('availability')([{ ...(v.availability[0] ?? {}), to: e.target.value }])} /></label>
          </div>
          <div>
            <Label>Pricing</Label>
            <div className="flex gap-2 mb-2">
              {(['flat', 'hourly'] as const).map((m) => <button key={m} className={`chip !text-sm ${v.pricing.mode === m ? '!bg-ink !text-paper' : ''}`} onClick={() => set('pricing')(m === 'flat' ? { mode: 'flat', rent: v.pricing.rent ?? v.pricing.hourly } : { mode: 'hourly', hourly: v.pricing.hourly ?? v.pricing.rent, discountTiers: [] })}>{m === 'flat' ? 'Flat rent' : 'Per hour'}</button>)}
            </div>
            {v.pricing.mode === 'flat' ? (
              <PriceField label="Rent" value={v.pricing.rent} onChange={(p) => set('pricing')({ ...v.pricing, rent: p })} vatRates={vats} />
            ) : (
              <div className="space-y-3">
                <PriceField label="Per hour" value={v.pricing.hourly} onChange={(p) => set('pricing')({ ...v.pricing, hourly: p })} vatRates={vats} />
                <PriceField label="Minimum charge (optional)" value={v.pricing.minimumCharge} onChange={(p) => set('pricing')({ ...v.pricing, minimumCharge: p.amount ? p : undefined })} vatRates={vats} />
              </div>
            )}
          </div>
          <PriceField label="Minimum drink spend (optional, net)" value={v.minDrinkSpend} onChange={(p) => set('minDrinkSpend')(p.amount ? p : undefined)} vatRates={vats} />
          <NumberField label="Service fee %" hint="on food and drinks" value={v.serviceFeePercent} onChange={set('serviceFeePercent')} />
          <Chips label="Event types" options={ets} value={v.eventTypeIds} onChange={set('eventTypeIds')} />
          <Chips label="Food and drinks served here" options={cats} value={v.fnbCategoryIds} onChange={set('fnbCategoryIds')} />
          <div>
            <Label>Use</Label>
            <select className="field" value={v.exclusivity} onChange={(e) => set('exclusivity')(e.target.value)}><option value="unspecified">Not specified</option><option value="exclusive">Exclusive to the group</option><option value="shared">Shared with other guests</option></select>
          </div>
          <Toggle label={v.setups.length ? 'Bookable by clients' : 'Bookable (add a setup first)'} checked={v.active && v.setups.length > 0} onChange={set('active')} />
        </>
      )}

      {kind === 'category' && (
        <>
          <LField label="Description" value={v.description} onChange={set('description')} />
          <label className="block"><Label>Icon</Label><input className="field !w-24" value={v.icon ?? ''} onChange={(e) => set('icon')(e.target.value)} /></label>
          <div>
            <Label>How clients choose</Label>
            <select className="field" value={v.presentation} onChange={(e) => set('presentation')(e.target.value)}>
              <option value="per_item">Pick items and quantities</option>
              <option value="preset_menu">Pick a set menu or package</option>
              <option value="build_your_own">Build a course menu (dish per course)</option>
            </select>
          </div>
          <NumberField label="Minimum quantity per item" value={v.minQtyPerItem} onChange={set('minQtyPerItem')} />
          <Toggle label="Counts toward the minimum drink spend" checked={v.countsTowardMinDrinkSpend} onChange={set('countsTowardMinDrinkSpend')} />
          <LField label="Note shown to clients" value={v.note ?? {}} onChange={set('note')} multiline />
        </>
      )}

      {kind === 'item' && (
        <>
          <LField label="Description" value={v.description} onChange={set('description')} />
          <PriceField label="Price" value={v.price} onChange={set('price')} vatRates={vats} />
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Unit</Label><select className="field" value={v.unit} onChange={(e) => set('unit')(e.target.value)}>{['piece', 'portion', 'person', 'bottle'].map((u) => <option key={u}>{u}</option>)}</select></label>
            <label><Label>Serving</Label><input className="field" placeholder="330ml" value={v.serving ?? ''} onChange={(e) => set('serving')(e.target.value || undefined)} /></label>
          </div>
          <Chips label="Dietary" options={['vegetarian', 'vegan', 'gluten_free', 'lactose_free'].map((d) => ({ id: d, name: d.replace('_', '-') }))} value={v.dietary} onChange={set('dietary')} />
          <Images tenantId={tid} value={v.imageUrl ? [v.imageUrl] : []} onChange={(l) => set('imageUrl')(l[l.length - 1])} />
        </>
      )}

      {kind === 'menu' && (
        <>
          <LField label="Description" value={v.description} onChange={set('description')} multiline />
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Priced</Label><select className="field" value={v.pricing} onChange={(e) => set('pricing')(e.target.value)}><option value="per_person">Per person</option><option value="per_pack">Per pack</option></select></label>
            <NumberField label="Minimum people" value={v.minPeople} onChange={set('minPeople')} />
          </div>
          <PriceField label="Price (leave 0 if priced by dish)" value={v.price} onChange={set('price')} vatRates={vats} />
          <div className="space-y-3">
            <Label>Courses</Label>
            {(v as PresetMenu).courses.map((co, ci) => (
              <div key={co.id} className="rounded-xl border border-line p-3 space-y-2">
                <div className="flex gap-2"><input className="field" placeholder="Course (EN)" value={co.name.en ?? ''} onChange={(e) => set('courses')(v.courses.map((x: typeof co, j: number) => (j === ci ? { ...x, name: { ...x.name, en: e.target.value } } : x)))} /><button className="text-bad text-sm" onClick={() => set('courses')(v.courses.filter((_: unknown, j: number) => j !== ci))}>✕</button></div>
                {co.dishes.map((d, di) => (
                  <div key={d.id} className="flex gap-2 items-center">
                    <input className="field !py-1.5 text-sm" placeholder="Dish" value={d.name.en ?? ''} onChange={(e) => set('courses')(v.courses.map((x: typeof co, j: number) => (j === ci ? { ...x, dishes: x.dishes.map((y, k) => (k === di ? { ...y, name: { ...y.name, en: e.target.value } } : y)) } : x)))} />
                    <input className="field !py-1.5 !w-24 text-sm" placeholder="€ (opt.)" defaultValue={d.price ? (d.price.amount / 100).toFixed(2) : ''} onBlur={(e) => set('courses')(v.courses.map((x: typeof co, j: number) => (j === ci ? { ...x, dishes: x.dishes.map((y, k) => (k === di ? { ...y, price: e.target.value ? { amount: Math.round(parseFloat(e.target.value.replace(',', '.')) * 100), vatRate: catalog.tenant.vat.standard, includesVat: true } : undefined } : y)) } : x)))} />
                  </div>
                ))}
                <button className="text-accent text-sm" onClick={() => set('courses')(v.courses.map((x: typeof co, j: number) => (j === ci ? { ...x, dishes: [...x.dishes, { id: newId('dish'), name: {}, dietary: [] }] } : x)))}>+ Dish</button>
              </div>
            ))}
            <button className="text-accent text-sm" onClick={() => set('courses')([...v.courses, { id: newId('course'), name: {}, dishes: [] }])}>+ Course</button>
          </div>
        </>
      )}

      {kind === 'extra' && (
        <>
          <PriceField label="Price" value={v.price} onChange={set('price')} vatRates={vats} />
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Per</Label><select className="field" value={v.unit} onChange={(e) => set('unit')(e.target.value)}>{['event', 'unit', 'hour', 'person'].map((u) => <option key={u}>{u}</option>)}</select></label>
            <NumberField label="Max quantity" value={v.maxQty} onChange={(x) => set('maxQty')(x ?? 1)} />
          </div>
          <Chips label="Offered in (none = everywhere)" options={spaces} value={v.spaceIds} onChange={set('spaceIds')} />
          <Chips label="Included free in" options={spaces} value={v.complimentaryInSpaceIds} onChange={set('complimentaryInSpaceIds')} />
        </>
      )}

      {kind === 'room' && (
        <>
          <LField label="Amenities" value={v.amenities} onChange={set('amenities')} multiline />
          <Images tenantId={tid} value={v.images} onChange={set('images')} />
          <PriceField label="Single use / night" value={v.priceSingle} onChange={set('priceSingle')} vatRates={vats} />
          <PriceField label="Double use / night" value={v.priceDouble} onChange={set('priceDouble')} vatRates={vats} />
          <PriceField label="Breakfast per person (optional)" value={v.breakfastPerPerson} onChange={(p) => set('breakfastPerPerson')(p.amount ? p : undefined)} vatRates={vats} />
        </>
      )}

      {kind === 'event_type' && (
        <>
          <label className="block"><Label>Icon</Label><input className="field !w-24" value={v.icon ?? ''} onChange={(e) => set('icon')(e.target.value)} /></label>
          <Chips label="Food and drinks offered for this type" options={cats} value={v.fnbCategoryIds} onChange={set('fnbCategoryIds')} />
        </>
      )}

      {kind === 'policy' && (
        <>
          <LField label="Terms (HTML allowed)" value={v.body} onChange={set('body')} multiline />
          <NumberField label="Deposit %" value={v.depositPercent} onChange={set('depositPercent')} />
          <Chips label="Applies to" options={ets} value={v.eventTypeIds} onChange={set('eventTypeIds')} />
        </>
      )}
    </Drawer>
  )
}

async function must(p: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await p
  if (error) throw new Error(error.message)
}
