import { useState } from 'react'
import { blackoutToRow, categoryToRow, eventTypeToRow, extraToRow, itemToRow, locationToRow, menuToRow, packageToRow, policyToRow, rateSeasonToRow, roomToRow, serviceCategoryToRow, setupStyleToRow, spaceToRows } from '@domain/db.ts'
import { tx } from '@domain/i18n.ts'
import { split } from '@domain/money.ts'
import type { Blackout, Catalog, EventType, Extra, FnbCategory, FnbItem, Location, Package, Policy, PresetMenu, Price, RateSeason, RoomType, ServiceCategory, SetupStyle, Space, Weekday } from '@domain/types.ts'
import { money } from '../lib/format'
import { supabase, table } from '../lib/supabase'
import { Chips, Drawer, Label, LField, NumberField, PageHead, PriceField, Toggle } from '../ui/fields'
import { useCatalog } from './session'
import { SiteOverrides } from './SiteOverrides'

const TABS = ['Locations', 'Spaces', 'Food and drinks', 'Services', 'Packages', 'Price calendar', 'Rooms', 'Event types', 'Setups', 'Terms'] as const
type Tab = (typeof TABS)[number]
const n = (l: Record<string, string | undefined>) => tx(l, 'en')
export const newId = (p: string) => `${p}_${crypto.randomUUID().slice(0, 8)}`
const g = (p?: Price) => (p ? money(split(p).gross) : '—')
const WEEKDAYS: { id: string; name: string }[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => ({ id: String(i), name: d }))
const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const range = (a: string, b: string) => (a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`)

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
  const locName = (id?: string) => (id ? n(catalog?.locations.find((l) => l.id === id)?.name ?? {}) : '')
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

      {tab === 'Locations' && (
        <>
          <p className="text-sm text-soft mb-3">A location is a site of your business: a hotel, a restaurant, a venue at its own address. One site? Add it once so clients see the address. Several? Each hall is assigned to its site and clients can ask for a site by name or city.</p>
          <List
            add={() => setEdit({ kind: 'location', value: { id: newId('loc'), tenantId: tid, name: {}, description: {}, images: [], sort: catalog.locations.length, active: true } satisfies Location })}
            rows={catalog.locations.map((l) => ({ key: l.id, img: l.images[0] ?? '', title: n(l.name), sub: [l.address, l.city, l.country].filter(Boolean).join(', ') + ` · ${catalog.spaces.filter((s) => s.locationId === l.id).length} spaces`, badge: l.active ? undefined : 'hidden', onClick: () => setEdit({ kind: 'location', value: l }) }))}
          />
        </>
      )}
      {tab === 'Spaces' && (
        <List
          add={() => setEdit({ kind: 'space', value: { id: newId('space'), tenantId: tid, name: {}, description: {}, capacity: 0, features: [], images: [], setups: [], eventTypeIds: [], fnbCategoryIds: [], availability: [{ from: '09:00', to: '23:00' }], pricing: { mode: 'flat', rent: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true } }, addOnSpaces: [], exclusivity: 'unspecified', tags: [], sort: catalog.spaces.length, active: false } satisfies Space })}
          rows={catalog.spaces.map((s) => ({ key: s.id, img: s.images[0], title: n(s.name), sub: `${s.locationId ? `${locName(s.locationId)} · ` : ''}${s.areaSqm ? `${s.areaSqm} m² · ` : ''}${s.setups.map((x) => `${n(catalog.setupStyles.find((y) => y.id === x.setupStyleId)?.name ?? {})} ${x.capacity}`).join(' · ') || 'No setups yet'}`, right: s.pricing.mode === 'flat' ? g(s.pricing.rent) : `${g(s.pricing.hourly)}/h`, badge: s.active ? undefined : 'draft', onClick: () => setEdit({ kind: 'space', value: s }) }))}
        />
      )}
      {tab === 'Food and drinks' && <FnbTab catalog={catalog} onEdit={setEdit} />}
      {tab === 'Services' && <ServicesTab catalog={catalog} onEdit={setEdit} />}
      {tab === 'Packages' && (
        <>
          <p className="text-sm text-soft mb-3">A package sells several things at one price, e.g. a day-delegate package: hall hire, two coffee breaks, lunch and a projector per person. The offer still lists each part (at zero) so the kitchen and ops sheets stay complete.</p>
          <List
            add={() => setEdit({ kind: 'package', value: { id: newId('pkg'), tenantId: tid, name: {}, description: {}, pricing: 'per_person', price: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true }, spaceIds: [], includesSpaceRent: true, waivesMinDrinkSpend: false, menuIds: [], items: [], extraIds: [], sort: catalog.packages.length, active: true } satisfies Package })}
            rows={catalog.packages.map((p) => ({ key: p.id, title: n(p.name), sub: [p.includesSpaceRent ? 'hall hire' : '', ...p.menuIds.map((id) => n(catalog.presetMenus.find((m) => m.id === id)?.name ?? {})), ...p.extraIds.map((id) => n(catalog.extras.find((x) => x.id === id)?.name ?? {}))].filter(Boolean).join(' + ') || 'Nothing included yet', right: `${g(p.price)}${p.pricing === 'per_person' ? ' pp' : ''}`, badge: p.active ? undefined : 'hidden', onClick: () => setEdit({ kind: 'package', value: p }) }))}
          />
        </>
      )}
      {tab === 'Price calendar' && (
        <div className="space-y-6">
          <section>
            <h3 className="font-display text-lg mb-1">Price periods</h3>
            <p className="text-sm text-soft mb-3">Change hall hire for dates: +20% in December, a fixed price for summer weekends. When periods overlap, the lower one in this list wins.</p>
            <List
              add={() => setEdit({ kind: 'rate_season', value: { id: newId('season'), tenantId: tid, name: {}, from: '', to: '', weekdays: [], spaceIds: [], adjust: { kind: 'percent', value: 10 }, sort: catalog.rateSeasons.length } satisfies RateSeason })}
              rows={catalog.rateSeasons.map((r) => ({ key: r.id, title: n(r.name), sub: `${range(r.from, r.to)}${r.weekdays.length ? ` · ${r.weekdays.map((d) => WEEKDAYS[d].name).join(', ')}` : ''} · ${r.spaceIds.length ? r.spaceIds.map((id) => n(catalog.spaces.find((s) => s.id === id)?.name ?? {})).join(', ') : 'all spaces'}`, right: r.adjust.kind === 'percent' ? `${r.adjust.value > 0 ? '+' : ''}${r.adjust.value}%` : g(r.adjust.rent), onClick: () => setEdit({ kind: 'rate_season', value: r }) }))}
            />
          </section>
          <section>
            <h3 className="font-display text-lg mb-1">Closed dates</h3>
            <p className="text-sm text-soft mb-3">Dates a space (or the whole venue) can't be booked. Clients see the reason and are offered other spaces.</p>
            <List
              add={() => setEdit({ kind: 'blackout', value: { id: newId('closed'), tenantId: tid, from: '', to: '', spaceIds: [] } satisfies Blackout })}
              rows={catalog.blackouts.map((b) => ({ key: b.id, title: range(b.from, b.to), sub: `${b.spaceIds.length ? b.spaceIds.map((id) => n(catalog.spaces.find((s) => s.id === id)?.name ?? {})).join(', ') : 'Whole venue'}${b.reason ? ` · ${n(b.reason)}` : ''}`, onClick: () => setEdit({ kind: 'blackout', value: b }) }))}
            />
          </section>
        </div>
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

export function ServicesTab({ catalog, onEdit }: { catalog: Catalog; onEdit: (e: { kind: string; value: unknown }) => void }) {
  const tid = catalog.tenant.id
  const newExtra = (categoryId?: string): Extra => ({ id: newId('extra'), tenantId: tid, categoryId, name: {}, price: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true }, unit: 'event', maxQty: 1, options: [], spaceIds: [], complimentaryInSpaceIds: [], addedBy: 'client', sort: catalog.extras.length })
  const groups: { cat?: ServiceCategory; items: Extra[] }[] = [
    ...catalog.serviceCategories.map((cat) => ({ cat, items: catalog.extras.filter((x) => x.categoryId === cat.id) })),
    { items: catalog.extras.filter((x) => !x.categoryId || !catalog.serviceCategories.some((c) => c.id === x.categoryId)) },
  ]
  return (
    <div className="space-y-5">
      <p className="text-sm text-soft">Everything beyond food and drinks: equipment, entertainment, decor, staff, transport. Group them however your team thinks about them.</p>
      {groups.map(({ cat, items }) =>
        !cat && !items.length && catalog.serviceCategories.length ? null : (
          <section key={cat?.id ?? 'other'} className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 bg-cream/50">
              {cat ? (
                <button className="text-left" onClick={() => onEdit({ kind: 'service_category', value: cat })}>
                  <span className="font-display text-lg">{cat.icon} {n(cat.name)}</span>
                  {n(cat.description) && <span className="text-sm text-soft ml-2">{n(cat.description)}</span>}
                </button>
              ) : (
                <span className="font-display text-lg">{catalog.serviceCategories.length ? 'Other services' : 'Services'}</span>
              )}
              <button className="text-accent text-sm" onClick={() => onEdit({ kind: 'extra', value: newExtra(cat?.id) })}>+ Service</button>
            </div>
            <ul className="divide-y divide-line text-sm">
              {items.map((x) => (
                <li key={x.id}>
                  <button className="w-full px-5 py-2.5 flex justify-between gap-4 hover:bg-cream/40" onClick={() => onEdit({ kind: 'extra', value: x })}>
                    <span className="text-left">{n(x.name)} <span className="text-soft">· {x.complimentaryInSpaceIds.length ? `free in ${x.complimentaryInSpaceIds.map((id) => n(catalog.spaces.find((s) => s.id === id)?.name ?? {})).join(', ')}` : x.spaceIds.length ? `${x.spaceIds.length} spaces` : 'all spaces'}</span></span>
                    <span className="tabular-nums text-right">
                      {x.percent ? `${x.percent.value}% of ${PERCENT_OF[x.percent.of].toLowerCase()}` : `${g(x.price)}${x.unit !== 'event' ? ` / ${x.unit}` : ''}`}
                      {x.addedBy !== 'client' && <span className="block text-xs text-soft">{ADDED_BY[x.addedBy ?? 'client'].short}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {!items.length && <li className="px-5 py-2.5 text-soft">Nothing here yet.</li>}
            </ul>
          </section>
        ),
      )}
      <button className="btn btn-ghost" onClick={() => onEdit({ kind: 'service_category', value: { id: newId('svc'), tenantId: tid, name: {}, description: {}, sort: catalog.serviceCategories.length } satisfies ServiceCategory })}>+ Add service category</button>
    </div>
  )
}

export const PERCENT_OF = { fnb: 'Food and drinks', space: 'Hall hire and packages', extras: 'Other services', rooms: 'Rooms', all: 'Everything on the offer' } as const
export const ADDED_BY = {
  client: { label: 'The client chooses it', hint: 'shown in the client flow', short: 'client chooses' },
  staff: { label: 'Your team adds it per event', hint: 'hidden from clients; tick it on a request', short: 'added by your team' },
  auto: { label: 'Always added', hint: 'your team can still waive it on one event', short: 'always added' },
} as const

// ─────────────────────────────── Editors ───────────────────────────────

const TABLE: Record<string, string> = { category: 'fnb_categories', item: 'fnb_items', menu: 'preset_menus', space: 'spaces', extra: 'extras', room: 'room_types', event_type: 'event_types', setup_style: 'setup_styles', policy: 'policies', location: 'locations', service_category: 'service_categories', package: 'packages', rate_season: 'rate_seasons', blackout: 'blackouts' }
const LABEL: Record<string, string> = { category: 'category', item: 'item', menu: 'menu', space: 'space', extra: 'service', room: 'room type', event_type: 'event type', setup_style: 'setup', policy: 'terms', location: 'location', service_category: 'service category', package: 'package', rate_season: 'price period', blackout: 'closed dates' }

export function Editor({ catalog, kind, initial, onClose }: { catalog: Catalog; kind: string; initial: unknown; onClose: () => void }) {
  // deno-lint-ignore no-explicit-any
  const [v, setV] = useState<any>(structuredClone(initial))
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const tid = catalog.tenant.id
  const exists = (() => {
    const lists: Record<string, { id: string }[]> = { category: catalog.fnbCategories, item: catalog.fnbItems, menu: catalog.presetMenus, space: catalog.spaces, extra: catalog.extras, room: catalog.roomTypes, event_type: catalog.eventTypes, setup_style: catalog.setupStyles, policy: catalog.policies, location: catalog.locations, service_category: catalog.serviceCategories, package: catalog.packages, rate_season: catalog.rateSeasons, blackout: catalog.blackouts }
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
        await must(table('spaces').upsert(space))
        await must(table('space_setups').delete().eq('space_id', sp.id))
        if (setups.length) await must(table('space_setups').insert(setups))
      } else {
        const problem = validate(kind, v)
        if (problem) throw new Error(problem)
        const row =
          kind === 'category' ? categoryToRow(v) : kind === 'item' ? itemToRow(v, tid) : kind === 'menu' ? menuToRow(v, tid) : kind === 'extra' ? extraToRow(v) : kind === 'room' ? roomToRow(v) : kind === 'event_type' ? eventTypeToRow(v) : kind === 'setup_style' ? setupStyleToRow({ ...v, key: v.key || n(v.name).toLowerCase().replace(/[^a-z0-9]+/g, '_') }, tid)
          : kind === 'location' ? locationToRow(v) : kind === 'service_category' ? serviceCategoryToRow(v) : kind === 'package' ? packageToRow(v) : kind === 'rate_season' ? rateSeasonToRow(v) : kind === 'blackout' ? blackoutToRow({ ...v, reason: v.reason && Object.values(v.reason).some(Boolean) ? v.reason : undefined }) : policyToRow(v)
        await must(table(TABLE[kind]!).upsert(row))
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
      await must(table(TABLE[kind]!).delete().eq('id', v.id))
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
      title={`${exists ? 'Edit' : 'New'} ${LABEL[kind] ?? kind}`}
      onClose={onClose}
      footer={<>{exists ? <button className="text-bad text-sm" onClick={remove}>Delete</button> : <span />}<span className="text-bad text-sm self-center">{err}</span><button className="btn btn-primary" disabled={saving} onClick={save}>Save</button></>}
    >
      {kind === 'blackout' ? null : kind !== 'policy' ? (
        <LField label="Name" value={v.name} onChange={set('name')} />
      ) : (
        <label className="block"><Label>Name</Label><input className="field" value={v.name} onChange={(e) => set('name')(e.target.value)} /></label>
      )}

      {kind === 'space' && (
        <>
          <LField label="Description" value={v.description} onChange={set('description')} multiline />
          {catalog.locations.length > 0 && (
            <label className="block">
              <Label>Location</Label>
              <select className="field" value={v.locationId ?? ''} onChange={(e) => set('locationId')(e.target.value || undefined)}>
                <option value="">Not assigned</option>
                {catalog.locations.map((l) => <option key={l.id} value={l.id}>{n(l.name)}</option>)}
              </select>
            </label>
          )}
          <Images tenantId={tid} value={v.images} onChange={set('images')} />
          <NumberField label="Size" hint="m²" value={v.areaSqm} onChange={(x) => set('areaSqm')(x && x > 0 ? x : undefined)} />
          <Features value={v.features ?? []} onChange={set('features')} />
          <div>
            <Label hint="optional; shown to clients as a download">Floor plan</Label>
            <div className="flex items-center gap-3 text-sm">
              {v.floorPlanUrl && <a className="text-accent underline" href={v.floorPlanUrl} target="_blank" rel="noreferrer">current plan</a>}
              <label className="text-accent cursor-pointer">{v.floorPlanUrl ? 'Replace' : '+ Upload plan (image or PDF)'}<input type="file" accept="image/*,application/pdf" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set('floorPlanUrl')(await upload(tid, f)) }} /></label>
              {v.floorPlanUrl && <button className="text-bad" onClick={() => set('floorPlanUrl')(undefined)}>Remove</button>}
            </div>
          </div>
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
          <label className="block">
            <Label>Service category</Label>
            <select className="field" value={v.categoryId ?? ''} onChange={(e) => set('categoryId')(e.target.value || undefined)}>
              <option value="">Other services</option>
              {catalog.serviceCategories.map((c) => <option key={c.id} value={c.id}>{n(c.name)}</option>)}
            </select>
          </label>
          <LField label="Description (optional)" value={v.description ?? {}} onChange={set('description')} multiline />
          <div>
            <Label>Priced as</Label>
            <div className="flex gap-2">
              <button className={`chip !text-sm ${!v.percent ? '!bg-ink !text-paper' : ''}`} onClick={() => set('percent')(undefined)}>A fixed price</button>
              <button className={`chip !text-sm ${v.percent ? '!bg-ink !text-paper' : ''}`} onClick={() => setV({ ...v, percent: v.percent ?? { value: 10, of: 'fnb' }, unit: 'event', maxQty: 1 })}>A percentage</button>
            </div>
          </div>
          {v.percent ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label><Label hint="any number">Percent</Label><input className="field" type="number" step="any" value={v.percent.value} onChange={(e) => set('percent')({ ...v.percent, value: Number(e.target.value) })} /></label>
                <label><Label>Of the net total of</Label><select className="field" value={v.percent.of} onChange={(e) => set('percent')({ ...v.percent, of: e.target.value })}>{Object.entries(PERCENT_OF).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
              </div>
              <label className="block"><Label>VAT on it</Label><select className="field" value={v.price.vatRate} onChange={(e) => set('price')({ ...v.price, amount: 0, vatRate: Number(e.target.value) })}>{vats.map((r) => <option key={r} value={r}>{r}%</option>)}</select></label>
            </>
          ) : (
            <>
              <PriceField label="Price" value={v.price} onChange={set('price')} vatRates={vats} />
              <div className="grid grid-cols-2 gap-3">
                <label><Label>Per</Label><select className="field" value={v.unit} onChange={(e) => set('unit')(e.target.value)}>{['event', 'unit', 'hour', 'person'].map((u) => <option key={u}>{u}</option>)}</select></label>
                <NumberField label="Max quantity" value={v.maxQty} onChange={(x) => set('maxQty')(x ?? 1)} />
              </div>
            </>
          )}
          <div>
            <Label>How it gets on an offer</Label>
            <div className="space-y-1.5">
              {(Object.keys(ADDED_BY) as (keyof typeof ADDED_BY)[]).map((k) => (
                <label key={k} className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1" checked={(v.addedBy ?? 'client') === k} onChange={() => set('addedBy')(k)} /><span><b className="font-medium">{ADDED_BY[k].label}</b> <span className="text-soft">{ADDED_BY[k].hint}</span></span></label>
              ))}
            </div>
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

      {kind === 'location' && (
        <>
          <LField label="Description" value={v.description} onChange={set('description')} multiline />
          <label className="block"><Label>Street address</Label><input className="field" value={v.address ?? ''} onChange={(e) => set('address')(e.target.value || undefined)} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label><Label>City</Label><input className="field" value={v.city ?? ''} onChange={(e) => set('city')(e.target.value || undefined)} /></label>
            <label><Label>Country</Label><input className="field" value={v.country ?? ''} onChange={(e) => set('country')(e.target.value || undefined)} /></label>
          </div>
          <Images tenantId={tid} value={v.images} onChange={set('images')} />
          <div>
            <Label hint="assign spaces from each space's own page">Spaces here</Label>
            <p className="text-sm text-soft">{catalog.spaces.filter((s) => s.locationId === v.id).map((s) => n(s.name)).join(', ') || 'None yet'}</p>
          </div>
          <Toggle label="Shown to clients" checked={v.active} onChange={set('active')} />
          {exists ? <SiteOverrides catalog={catalog} locationId={v.id} /> : <p className="text-sm text-soft">Save the site first to set its own prices or hide items there.</p>}
        </>
      )}

      {kind === 'service_category' && (
        <>
          <LField label="Description (optional)" value={v.description} onChange={set('description')} />
          <label className="block"><Label>Icon</Label><input className="field !w-24" value={v.icon ?? ''} onChange={(e) => set('icon')(e.target.value || undefined)} /></label>
          {exists && <p className="text-xs text-mute">Deleting a category keeps its services; they move to "Other services".</p>}
        </>
      )}

      {kind === 'package' && (
        <>
          <LField label="What's included, in a sentence" value={v.description} onChange={set('description')} multiline />
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Priced</Label><select className="field" value={v.pricing} onChange={(e) => set('pricing')(e.target.value)}><option value="per_person">Per person</option><option value="flat">One price for the event</option></select></label>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label="Min guests" value={v.minGuests} onChange={set('minGuests')} />
              <NumberField label="Max guests" value={v.maxGuests} onChange={set('maxGuests')} />
            </div>
          </div>
          <PriceField label={v.pricing === 'per_person' ? 'Price per person' : 'Price'} value={v.price} onChange={set('price')} vatRates={vats} />
          <Chips label="Bookable in (none = every space)" options={spaces} value={v.spaceIds} onChange={set('spaceIds')} />
          <div className="flex flex-col items-start gap-2">
            <Toggle label="Hall hire is included" checked={v.includesSpaceRent} onChange={set('includesSpaceRent')} />
            <Toggle label="No minimum drink spend with this package" checked={v.waivesMinDrinkSpend} onChange={set('waivesMinDrinkSpend')} />
          </div>
          <Chips label="Menus included (served to every guest)" options={catalog.presetMenus.filter((m) => m.pricing === 'per_person').map((m) => ({ id: m.id, name: n(m.name) }))} value={v.menuIds} onChange={set('menuIds')} />
          <div>
            <Label hint="quantity per guest">Items included</Label>
            <div className="space-y-2">
              {(v as Package).items.map((it, i) => (
                <div key={it.itemId} className="flex items-center gap-2 text-sm">
                  <span className="flex-1">{n(catalog.fnbItems.find((x) => x.id === it.itemId)?.name ?? {})}</span>
                  <input className="field !w-20 !py-1.5" inputMode="decimal" value={it.qtyPerGuest} onChange={(e) => set('items')(v.items.map((x: typeof it, j: number) => (j === i ? { ...x, qtyPerGuest: Number(e.target.value.replace(',', '.')) || 0 } : x)))} />
                  <span className="text-soft">per guest</span>
                  <button className="text-bad" onClick={() => set('items')(v.items.filter((_: unknown, j: number) => j !== i))}>✕</button>
                </div>
              ))}
              <select className="field" value="" onChange={(e) => e.target.value && set('items')([...v.items, { itemId: e.target.value, qtyPerGuest: 1 }])}>
                <option value="">+ Add an item…</option>
                {catalog.fnbCategories.map((c) => (
                  <optgroup key={c.id} label={n(c.name)}>
                    {catalog.fnbItems.filter((i) => i.categoryId === c.id && !(v as Package).items.some((x) => x.itemId === i.id)).map((i) => <option key={i.id} value={i.id}>{n(i.name)}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
          <Chips label="Services included (one each)" options={catalog.extras.map((x) => ({ id: x.id, name: n(x.name) }))} value={v.extraIds} onChange={set('extraIds')} />
          <Toggle label="Shown to clients" checked={v.active} onChange={set('active')} />
        </>
      )}

      {kind === 'rate_season' && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label><Label>From</Label><input className="field" type="date" value={v.from} onChange={(e) => set('from')(e.target.value)} /></label>
            <label><Label>To (inclusive)</Label><input className="field" type="date" value={v.to} onChange={(e) => set('to')(e.target.value)} /></label>
          </div>
          <div>
            <Label>Hall hire in this period</Label>
            <div className="flex gap-2 mb-2">
              <button className={`chip !text-sm ${v.adjust.kind === 'percent' ? '!bg-ink !text-paper' : ''}`} onClick={() => set('adjust')({ kind: 'percent', value: 10 })}>Change by %</button>
              <button className={`chip !text-sm ${v.adjust.kind === 'fixed' ? '!bg-ink !text-paper' : ''}`} onClick={() => set('adjust')({ kind: 'fixed', rent: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true } })}>Fixed price</button>
            </div>
            {v.adjust.kind === 'percent' ? (
              <label className="block"><Label hint="use a minus for a discount, e.g. -15">Percent</Label><input className="field !w-32 tabular-nums" inputMode="numeric" value={v.adjust.value} onChange={(e) => set('adjust')({ kind: 'percent', value: Number(e.target.value.replace(/[^\d.-]/g, '')) || 0 })} /></label>
            ) : (
              <PriceField label="Hall hire for the event" value={v.adjust.rent} onChange={(p) => set('adjust')({ kind: 'fixed', rent: p })} vatRates={vats} />
            )}
          </div>
          <Chips label="Only on (none = every day)" options={WEEKDAYS} value={v.weekdays.map(String)} onChange={(d) => set('weekdays')(d.map(Number).sort() as Weekday[])} />
          <Chips label="Spaces (none = all)" options={spaces} value={v.spaceIds} onChange={set('spaceIds')} />
        </>
      )}

      {kind === 'blackout' && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label><Label>From</Label><input className="field" type="date" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value, to: v.to && v.to >= e.target.value ? v.to : e.target.value })} /></label>
            <label><Label>To (inclusive)</Label><input className="field" type="date" value={v.to} onChange={(e) => set('to')(e.target.value)} /></label>
          </div>
          <Chips label="Spaces (none = the whole venue)" options={spaces} value={v.spaceIds} onChange={set('spaceIds')} />
          <LField label="Reason shown to clients (optional)" value={v.reason ?? {}} onChange={set('reason')} />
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

function validate(kind: string, v: Record<string, unknown>): string | null {
  const hasName = (x: unknown) => !!x && Object.values(x as Record<string, string>).some((s) => s?.trim())
  if (['location', 'service_category', 'package', 'rate_season', 'extra'].includes(kind) && !hasName(v.name)) return 'Give it a name.'
  if (kind === 'rate_season' || kind === 'blackout') {
    if (!v.from || !v.to) return 'Choose both dates.'
    if ((v.from as string) > (v.to as string)) return 'The end date is before the start date.'
  }
  if (kind === 'package' && !(v.price as Price)?.amount) return 'Set the package price.'
  return null
}

function Features({ value, onChange }: { value: Record<string, string | undefined>[]; onChange: (v: Record<string, string | undefined>[]) => void }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const t = draft.trim()
    if (t) onChange([...value, { en: t }])
    setDraft('')
  }
  return (
    <div>
      <Label hint="shown on the hall card: daylight, stage, built-in projector…">Features</Label>
      <div className="flex flex-wrap gap-2 mb-2">
        {value.map((f, i) => (
          <span key={i} className="chip !text-sm">{n(f)}<button className="ml-1 text-mute" onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button></span>
        ))}
      </div>
      <div className="flex gap-2">
        <input className="field" placeholder="Add a feature and press Enter" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
        <button className="btn btn-ghost" onClick={add}>Add</button>
      </div>
    </div>
  )
}

async function must(p: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await p
  if (error) throw new Error(error.message)
}
