import { useState } from 'react'
import { blackoutToRow, categoryToRow, eventTypeToRow, extraToRow, itemToRow, locationToRow, menuToRow, packageToRow, policyToRow, rateSeasonToRow, roomToRow, serviceCategoryToRow, setupStyleToRow, spaceToRows } from '@domain/db.ts'
import { tx } from '@domain/i18n.ts'
import { split } from '@domain/money.ts'
import type { Blackout, Catalog, EventType, Extra, FnbCategory, FnbItem, Location, Package, Policy, PresetMenu, Price, RateSeason, RoomType, ServiceCategory, SetupStyle, Space, Weekday } from '@domain/types.ts'
import { money } from '../lib/format'
import { supabase, table } from '../lib/supabase'
import { Chips, Drawer, Label, LField, NumberField, PageHead, PriceField, Toggle } from '../ui/fields'
import { useCatalog, useSession } from './session'
import { canEdit } from './access'
import { PackageExample } from './package-example'
import { AmenityChips } from './amenities'
import { isPackMenu, packMenuToItem } from '@domain/packs.ts'
import { CatIcon, IconPicker } from '../ui/icons'
import { sanitizeHtml, textToHtml } from '@domain/richtext.ts'
import { DepositFields, RichTextL } from '../ui/richtext'
import { SiteOverrides } from './SiteOverrides'
import { FeesTab } from './Fees'
import { HallSetups, SETUP_SUGGESTIONS } from './setups'
import { forgetImported, isImported } from './imported'

const TABS = ['Locations', 'Spaces', 'Food and drinks', 'Services', 'Fees', 'Packages', 'Price calendar', 'Hotel accommodation', 'Event types', 'Setups', 'Terms'] as const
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
  const { tenant } = useSession()
  const editor = canEdit(tenant?.role)
  const [tab, setTab] = useState<Tab>(() => (typeof location !== 'undefined' && new URLSearchParams(location.search).get('tab') === 'fees' ? 'Fees' : 'Spaces'))
  const locName = (id?: string) => (id ? n(catalog?.locations.find((l) => l.id === id)?.name ?? {}) : '')
  const [edit, setEdit] = useState<{ kind: string; value: unknown } | null>(null)
  if (!catalog) return <div className="text-soft">Loading…</div>
  const tid = catalog.tenant.id
  const close = async () => { setEdit(null); await reload() }

  return (
    <div>
      <PageHead title="Catalog" sub={editor ? 'Everything here is yours to add, rename, reorder or delete. Clients only ever see active spaces.' : 'What clients can book: halls, menus, services and prices. You can look; editors change it.'} />
      {!editor && <p className="mb-4 rounded-[12px] bg-accent-soft px-4 py-2.5 text-sm">View only. Something wrong or missing? Tell an editor on your team.</p>}
      <div className="flex flex-wrap gap-2 mb-5">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`tab ${tab === t ? 'tab-on' : ''}`}>{t}</button>)}
      </div>
      <fieldset disabled={!editor} className="contents view-only">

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
      {tab === 'Food and drinks' && <FnbTab catalog={catalog} onEdit={setEdit} reload={reload} />}
      {tab === 'Services' && <ServicesTab catalog={catalog} onEdit={setEdit} />}
      {tab === 'Fees' && <FeesTab catalog={catalog} reload={reload} />}
      {tab === 'Packages' && (
        <>
          <p className="text-sm text-soft mb-2">A package sells several things at one price, e.g. a day-delegate package: hall hire, two coffee breaks, lunch and a projector per person. The offer still lists each part (at zero) so the kitchen and ops sheets stay complete.</p>
          <div className="mb-3"><PackageExample catalog={catalog} onStart={(p) => setEdit({ kind: 'package', value: p })} /></div>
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
      {tab === 'Hotel accommodation' && (
        <List
          add={() => setEdit({ kind: 'room', value: { id: newId('room'), tenantId: tid, name: {}, amenities: {}, images: [], priceSingle: { amount: 0, vatRate: catalog.tenant.vat.accommodation, includesVat: false }, priceDouble: { amount: 0, vatRate: catalog.tenant.vat.accommodation, includesVat: false }, sort: catalog.roomTypes.length } satisfies RoomType })}
          rows={catalog.roomTypes.map((r) => ({ key: r.id, img: r.images[0], title: n(r.name), sub: n(r.amenities).split(/\n|,|·|;/).map((x) => x.trim()).filter(Boolean).join(' · '), right: `${g(r.priceSingle)} / ${g(r.priceDouble)}`, onClick: () => setEdit({ kind: 'room', value: r }) }))}
        />
      )}
      {tab === 'Event types' && (
        <List
          add={() => setEdit({ kind: 'event_type', value: { id: newId('et'), tenantId: tid, name: {}, fnbCategoryIds: [] } satisfies EventType })}
          rows={catalog.eventTypes.map((e) => ({ key: e.id, title: n(e.name), iconKey: e.icon, sub: `${e.fnbCategoryIds.length} F&B categories`, onClick: () => setEdit({ kind: 'event_type', value: e }) }))}
        />
      )}
      {tab === 'Setups' && (
        <>
          <p className="text-sm text-soft mb-3">How your rooms can be arranged. Switch them on per hall in the hall editor, with that hall's capacity and minimum.</p>
          <List
            add={() => setEdit({ kind: 'setup_style', value: { id: newId('setup'), key: '', name: {}, description: {} } satisfies SetupStyle })}
            rows={catalog.setupStyles.map((s) => ({ key: s.id, title: n(s.name), sub: [s.description ? n(s.description) : '', ((k) => `${k} hall${k === 1 ? '' : 's'}`)(catalog.spaces.filter((sp) => sp.setups.some((x) => x.setupStyleId === s.id)).length)].filter(Boolean).join(' · '), onClick: () => setEdit({ kind: 'setup_style', value: s }) }))}
          />
          {SETUP_SUGGESTIONS.some((x) => !catalog.setupStyles.some((s) => s.key === x.key)) && (
            <div className="mt-4">
              <div className="text-xs text-soft mb-1.5">Suggested, tap to add:</div>
              <div className="flex flex-wrap gap-2">
                {SETUP_SUGGESTIONS.filter((x) => !catalog.setupStyles.some((s) => s.key === x.key)).map((x) => (
                  <button key={x.key} type="button" className="pill" title={x.description.en} onClick={() => setEdit({ kind: 'setup_style', value: { id: newId('setup'), key: x.key, name: x.name, description: x.description } satisfies SetupStyle })}>+ {x.name.en}</button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {tab === 'Terms' && (
        <List
          add={() => setEdit({ kind: 'policy', value: { id: newId('pol'), tenantId: tid, name: '', body: {}, eventTypeIds: [] } satisfies Policy })}
          rows={catalog.policies.map((p) => ({ key: p.id, title: p.name, sub: p.eventTypeIds.map((id) => n(catalog.eventTypes.find((e) => e.id === id)?.name ?? {})).join(', '), right: p.depositPercent ? `${p.depositPercent}% deposit` : '', onClick: () => setEdit({ kind: 'policy', value: p }) }))}
        />
      )}

      </fieldset>
      {edit && editor && <Editor catalog={catalog} kind={edit.kind} initial={edit.value} onClose={close} />}
    </div>
  )
}

const ITEM_UNITS: [FnbItem['unit'], string][] = [['piece', 'Piece'], ['portion', 'Portion'], ['pack', 'Pack (a fixed set)'], ['person', 'Person'], ['bottle', 'Bottle']]

export function List({ rows, add }: { rows: { key: string; title: string; sub?: string; right?: string; img?: string; badge?: string; iconKey?: string; onClick: () => void }[]; add: () => void }) {
  return (
    <div className="card divide-y divide-line">
      {rows.map((r) => (
        <button key={r.key} data-row onClick={r.onClick} className="w-full text-left px-5 py-3 flex items-center gap-4 hover:bg-voice-soft">
          {r.img !== undefined && (r.img ? <img src={r.img} alt="" className="h-12 w-16 rounded-lg object-cover" /> : <div className="h-12 w-16 rounded-lg bg-cream" />)}
          {r.iconKey && <CatIcon value={r.iconKey} size={22} className="text-soft" />}
          <div className="flex-1 min-w-0"><div className="font-medium truncate">{r.title || 'Untitled'} {r.badge && <span className="chip !bg-warn-soft !text-warn ml-1">{r.badge}</span>}{!r.badge && isImported(r.key) && <span className="chip chip-pending ml-1" title="Added from your files. Open and save it to confirm.">imported</span>}</div>{r.sub && <div className="text-sm text-soft truncate">{r.sub}</div>}</div>
          {r.right && <div className="text-sm tabular-nums text-soft">{r.right}</div>}
        </button>
      ))}
      <button onClick={add} className="w-full px-5 py-3 text-left text-accent-deep hover:bg-voice-soft">+ Add</button>
    </div>
  )
}

export function FnbTab({ catalog, onEdit, reload }: { catalog: Catalog; onEdit: (e: { kind: string; value: unknown }) => void; reload: () => Promise<void> }) {
  const tid = catalog.tenant.id
  const vat = catalog.tenant.vat.standard
  const packs = catalog.presetMenus.filter(isPackMenu)
  const [msg, setMsg] = useState<string | null>(null)
  const convert = async (menus: PresetMenu[]) => {
    setMsg(null)
    const done: string[] = []
    for (const m of menus) {
      const usedIn = [...catalog.packages.filter((p) => p.menuIds.includes(m.id)).map((p) => `package “${n(p.name)}”`), ...catalog.rules.filter((r) => r.effect.type === 'suggest' && r.effect.menuIds.includes(m.id)).map((r) => `rule “${n(r.title)}”`)]
      if (usedIn.length) {
        setMsg(`“${n(m.name)}” is used in ${usedIn.join(', ')}. Take it out there first, then turn it into an item.`)
        continue
      }
      const { error } = await table('fnb_items').upsert(itemToRow(packMenuToItem(catalog, m), tid))
      if (error) return setMsg(error.message)
      await table('preset_menus').delete().eq('id', m.id)
      done.push(n(m.name))
    }
    if (done.length) setMsg(`${done.join(', ')} ${done.length === 1 ? 'is' : 'are'} now ${done.length === 1 ? 'an item' : 'items'} sold per pack.`)
    await reload()
  }
  return (
    <div className="space-y-5">
      <p className="text-sm text-soft">
        <b className="text-ink">Items</b> are picked one by one with a quantity (bites, drinks, packs of 10). <b className="text-ink">Menus</b> are set menus served to every guest, priced per person (coffee break, set lunch).
      </p>
      {packs.length > 0 && (
        <div className="rounded-[14px] bg-warn/10 px-4 py-3 text-sm flex flex-wrap items-center gap-3">
          <span className="flex-1">{packs.length === 1 ? `“${n(packs[0].name)}” is a menu priced per pack.` : `${packs.length} menus are priced per pack.`} Packs work better as items sold per pack: clients pick how many, and the kitchen sees what's in each.</span>
          <button className="btn btn-primary !min-h-[38px] !py-1" onClick={() => convert(packs)}>Turn {packs.length === 1 ? 'it' : 'them'} into items</button>
        </div>
      )}
      {msg && <p className="text-sm">{msg}</p>}
      {catalog.fnbCategories.map((c) => (
        <section key={c.id} className="card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 bg-cream/50">
            <button className="text-left" onClick={() => onEdit({ kind: 'category', value: c })}>
              <span className="font-display text-lg inline-flex items-center gap-2"><CatIcon value={c.icon} /> {n(c.name)}</span>
              <span className="text-sm text-soft ml-2">{c.presentation.replace(/_/g, ' ')}{c.countsTowardMinDrinkSpend ? ' · counts toward drink minimum' : ''}</span>
            </button>
            <div className="flex gap-2 text-sm">
              <button className="text-accent-deep" onClick={() => onEdit({ kind: 'item', value: { id: newId('item'), categoryId: c.id, name: {}, description: {}, price: { amount: 0, vatRate: vat, includesVat: true }, unit: 'piece', dietary: [], sort: 99 } satisfies FnbItem })}>+ Item</button>
              <button className="text-accent-deep" onClick={() => onEdit({ kind: 'menu', value: { id: newId('menu'), categoryId: c.id, name: {}, description: {}, pricing: 'per_person', price: { amount: 0, vatRate: vat, includesVat: true }, courses: [], includes: [], sort: 99 } satisfies PresetMenu })}>+ Menu</button>
            </div>
          </div>
          <ul className="divide-y divide-line text-sm">
            {catalog.presetMenus.filter((m) => m.categoryId === c.id).map((m) => (
              <li key={m.id}><button className="w-full px-5 py-2.5 flex justify-between hover:bg-voice-soft" onClick={() => onEdit({ kind: 'menu', value: m })}><span>{n(m.name)} <span className="text-soft">· {m.pricing === 'per_person' ? 'per person' : 'per pack (turn into an item)'}{m.courses.length ? ` · ${m.courses.length} courses` : ''}</span></span><span className="tabular-nums">{m.price.amount ? g(m.price) : 'by dish'}</span></button></li>
            ))}
            {catalog.fnbItems.filter((i) => i.categoryId === c.id).map((i) => (
              <li key={i.id}><button className="w-full px-5 py-2.5 flex justify-between hover:bg-voice-soft" onClick={() => onEdit({ kind: 'item', value: i })}><span>{n(i.name)}{i.serving && <span className="text-soft"> · {i.serving}</span>}</span><span className="tabular-nums">{g(i.price)}{i.unit === 'pack' ? ` / pack${i.portionQty ? ` of ${i.portionQty}` : ''}` : i.unit !== 'piece' ? ` / ${i.unit}` : ''}</span></button></li>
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
  const newExtra = (categoryId?: string): Extra => ({ id: newId('extra'), tenantId: tid, categoryId, name: {}, price: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true }, unit: 'event', maxQty: 1, options: [], spaceIds: [], complimentaryInSpaceIds: [], sort: catalog.extras.length })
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
                  <span className="font-display text-lg inline-flex items-center gap-2"><CatIcon value={cat.icon} /> {n(cat.name)}</span>
                  {n(cat.description) && <span className="text-sm text-soft ml-2">{n(cat.description)}</span>}
                </button>
              ) : (
                <span className="font-display text-lg">{catalog.serviceCategories.length ? 'Other services' : 'Services'}</span>
              )}
              <button className="text-accent-deep text-sm" onClick={() => onEdit({ kind: 'extra', value: newExtra(cat?.id) })}>+ Service</button>
            </div>
            <ul className="divide-y divide-line text-sm">
              {items.map((x) => (
                <li key={x.id}>
                  <button className="w-full px-5 py-2.5 flex justify-between gap-4 hover:bg-voice-soft" onClick={() => onEdit({ kind: 'extra', value: x })}>
                    <span className="text-left">{n(x.name)} <span className="text-soft">· {x.complimentaryInSpaceIds.length ? `free in ${x.complimentaryInSpaceIds.map((id) => n(catalog.spaces.find((s) => s.id === id)?.name ?? {})).join(', ')}` : x.spaceIds.length ? `${x.spaceIds.length} spaces` : 'all spaces'}</span></span>
                    <span className="tabular-nums">{g(x.price)}{x.unit !== 'event' ? ` / ${x.unit}` : ''}</span>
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

// ─────────────────────────────── Editors ───────────────────────────────

const TABLE: Record<string, string> = { category: 'fnb_categories', item: 'fnb_items', menu: 'preset_menus', space: 'spaces', extra: 'extras', room: 'room_types', event_type: 'event_types', setup_style: 'setup_styles', policy: 'policies', location: 'locations', service_category: 'service_categories', package: 'packages', rate_season: 'rate_seasons', blackout: 'blackouts' }
const LABEL: Record<string, string> = { category: 'category', item: 'item', menu: 'menu', space: 'space', extra: 'service', room: 'hotel room type', event_type: 'event type', setup_style: 'setup', policy: 'terms', location: 'location', service_category: 'service category', package: 'package', rate_season: 'price period', blackout: 'closed dates' }

/**
 * Edit one catalog item. With onSubmit, nothing is written: the corrected item is handed back
 * (used to fix a proposed import before it is saved).
 */
export function Editor({ catalog, kind, initial, onClose, onSubmit }: { catalog: Catalog; kind: string; initial: unknown; onClose: () => void; onSubmit?: (value: unknown) => void }) {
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
      if (onSubmit) {
        const out = kind === 'space' ? { ...(v as Space), capacity: Math.max((v as Space).capacity || 0, ...(v as Space).setups.map((s) => s.capacity)) } : v
        const problem = kind === 'space' ? (n((v as Space).name) ? null : 'Give it a name.') : validate(kind, v)
        if (problem) throw new Error(problem)
        onSubmit(out)
      } else if (kind === 'space') {
        const sp = { ...(v as Space), active: (v as Space).active && (v as Space).setups.length > 0, capacity: Math.max((v as Space).capacity || 0, ...(v as Space).setups.map((s) => s.capacity)) }
        const { space, setups } = spaceToRows(sp)
        await must(table('spaces').upsert(space))
        await must(table('space_setups').delete().eq('space_id', sp.id))
        if (setups.length) await must(table('space_setups').insert(setups))
      } else {
        const problem = validate(kind, v)
        if (problem) throw new Error(problem)
        const row =
          kind === 'category' ? categoryToRow(v) : kind === 'item' ? itemToRow(v, tid) : kind === 'menu' ? menuToRow(v, tid) : kind === 'extra' ? extraToRow(v) : kind === 'room' ? roomToRow(v) : kind === 'event_type' ? eventTypeToRow(v) : kind === 'setup_style' ? setupStyleToRow({ ...v, key: setupKey(catalog, v) }, tid)
          : kind === 'location' ? locationToRow(v) : kind === 'service_category' ? serviceCategoryToRow(v) : kind === 'package' ? packageToRow(v) : kind === 'rate_season' ? rateSeasonToRow(v) : kind === 'blackout' ? blackoutToRow({ ...v, reason: v.reason && Object.values(v.reason).some(Boolean) ? v.reason : undefined }) : policyToRow({ ...v, body: { en: sanitizeHtml(v.body?.en), bg: sanitizeHtml(v.body?.bg) }, depositPercent: v.depositPercent || undefined, depositDueDays: v.depositDueDays || undefined, balanceDaysBefore: v.balanceDaysBefore || undefined, source: v.source ?? { kind: 'typed', at: new Date().toISOString() } })
        await must(table(TABLE[kind]!).upsert(row))
      }
      if (!onSubmit) forgetImported([v.id])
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
      wide={kind === 'policy'}
      title={onSubmit ? `Check ${LABEL[kind] ?? kind} before saving` : `${exists ? 'Edit' : 'New'} ${LABEL[kind] ?? kind}`}
      onClose={onClose}
      footer={<>{exists && !onSubmit ? <button className="text-bad text-sm" onClick={remove}>Delete</button> : <span />}<span className="text-bad text-sm self-center">{err}</span><button className="btn btn-primary" disabled={saving} onClick={save}>{onSubmit ? 'Use these values' : 'Save'}</button></>}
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
              {v.floorPlanUrl && <a className="text-accent-deep underline" href={v.floorPlanUrl} target="_blank" rel="noreferrer">current plan</a>}
              <label className="text-accent-deep cursor-pointer">{v.floorPlanUrl ? 'Replace' : '+ Upload plan (image or PDF)'}<input type="file" accept="image/*,application/pdf" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set('floorPlanUrl')(await upload(tid, f)) }} /></label>
              {v.floorPlanUrl && <button className="text-bad" onClick={() => set('floorPlanUrl')(undefined)}>Remove</button>}
            </div>
          </div>
          <HallSetups catalog={catalog} value={v.setups} onChange={set('setups')} defaultCapacity={v.capacity} uploadPhoto={(f) => upload(tid, f)} />
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Available from</Label><input className="field" type="time" value={v.availability[0]?.from ?? ''} onChange={(e) => set('availability')([{ ...(v.availability[0] ?? {}), from: e.target.value }])} /></label>
            <label><Label>Until</Label><input className="field" type="time" value={v.availability[0]?.to ?? ''} onChange={(e) => set('availability')([{ ...(v.availability[0] ?? {}), to: e.target.value }])} /></label>
          </div>
          <div>
            <Label info="Flat rent: one price for the event, however long. Per hour: the hourly rate × the hours booked; clients see how it adds up.">Pricing</Label>
            <div className="flex gap-2 mb-2">
              {(['flat', 'hourly'] as const).map((m) => <button key={m} className={`pill !text-[14px] !py-1 !px-3 ${v.pricing.mode === m ? 'pill-on' : ''}`} onClick={() => set('pricing')(m === 'flat' ? { mode: 'flat', rent: v.pricing.rent ?? v.pricing.hourly } : { mode: 'hourly', hourly: v.pricing.hourly ?? v.pricing.rent, discountTiers: [] })}>{m === 'flat' ? 'Flat rent' : 'Per hour'}</button>)}
            </div>
            {v.pricing.mode === 'flat' ? (
              <PriceField label="Rent" value={v.pricing.rent} onChange={(p) => set('pricing')({ ...v.pricing, rent: p })} vatRates={vats} />
            ) : (
              <div className="space-y-3">
                <PriceField label="Per hour" value={v.pricing.hourly} onChange={(p) => set('pricing')({ ...v.pricing, hourly: p })} vatRates={vats} />
                <PriceField label="Minimum charge (optional)" info="The least you charge for this hall however short the event, e.g. €200 even for one hour." value={v.pricing.minimumCharge} onChange={(p) => set('pricing')({ ...v.pricing, minimumCharge: p.amount ? p : undefined })} vatRates={vats} />
              </div>
            )}
          </div>
          <PriceField label="Minimum drink spend (optional, net)" value={v.minDrinkSpend} onChange={(p) => set('minDrinkSpend')(p.amount ? p : undefined)} vatRates={vats} />
          <Chips label="Event types" options={ets} value={v.eventTypeIds} onChange={set('eventTypeIds')} />
          <Chips label="Food and drinks served here (none ticked = all)" options={cats} value={v.fnbCategoryIds} onChange={set('fnbCategoryIds')} />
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
          <IconPicker value={v.icon} onChange={set('icon')} />
          <div>
            <Label info={<>“Pick items” suits bites, pastries and drinks: clients choose each one with a quantity. “Set menu” suits coffee breaks and set lunches: one price per person for everyone. “Course menu” lets clients pick one dish per course.</>}>How clients choose</Label>
            <select className="field" value={v.presentation} onChange={(e) => set('presentation')(e.target.value)}>
              <option value="per_item">Pick items and quantities</option>
              <option value="preset_menu">Pick a set menu or package</option>
              <option value="build_your_own">Build a course menu (dish per course)</option>
            </select>
          </div>
          <NumberField label="Minimum quantity per item" value={v.minQtyPerItem} onChange={set('minQtyPerItem')} info="E.g. 10: clients can't order fewer than 10 of any item in this category. Leave empty for no minimum." />
          <Toggle label="Counts toward the minimum drink spend" checked={v.countsTowardMinDrinkSpend} onChange={set('countsTowardMinDrinkSpend')} info="If a hall has a minimum drink spend, what clients order from this category counts toward it. Usually on for drinks, off for food." />
          <LField label="Note shown to clients" value={v.note ?? {}} onChange={set('note')} multiline />
        </>
      )}

      {kind === 'item' && (
        <>
          <LField label="Description" value={v.description} onChange={set('description')} />
          <PriceField label="Price" value={v.price} onChange={set('price')} vatRates={vats} />
          <div className="grid grid-cols-2 gap-3">
            <label><Label info="How the price is counted. Piece: each one (a croissant). Portion: a serving that may hold several pieces. Pack: a fixed set sold as one (10 mini burgers). Person: per guest. Bottle: drinks by the bottle.">Sold per</Label><select className="field" value={v.unit} onChange={(e) => set('unit')(e.target.value)}>{ITEM_UNITS.map(([u, label]) => <option key={u} value={u}>{label}</option>)}</select></label>
            <label><Label hint="optional">Serving</Label><input className="field" placeholder="330ml, 400g" value={v.serving ?? ''} onChange={(e) => set('serving')(e.target.value || undefined)} /></label>
          </div>
          {(v.unit === 'pack' || v.unit === 'portion') && (
            <NumberField label={v.unit === 'pack' ? 'Pieces in each pack' : 'Pieces in each portion'} hint="optional, shown to clients" value={v.portionQty} onChange={set('portionQty')} />
          )}
          {v.unit === 'pack' && <p className="text-sm text-soft -mt-1">Put what's in the pack in the description, e.g. “5 mini burgers, 5 chicken skewers”. Clients see it, and so does the kitchen.</p>}
          <Chips label="Dietary" options={['vegetarian', 'vegan', 'gluten_free', 'lactose_free'].map((d) => ({ id: d, name: d.replace('_', '-') }))} value={v.dietary} onChange={set('dietary')} />
          <Images tenantId={tid} value={v.imageUrl ? [v.imageUrl] : []} onChange={(l) => set('imageUrl')(l[l.length - 1])} />
        </>
      )}

      {kind === 'menu' && (
        <>
          <LField label="Description" value={v.description} onChange={set('description')} multiline />
          {v.pricing === 'per_pack' && (
            <p className="rounded-[12px] bg-warn/10 px-3 py-2 text-sm">This menu is priced per pack. Packs are now items sold per pack: close this and use “Turn into items” at the top of Food and drinks.</p>
          )}
          <p className="text-sm text-soft">A set menu is served to every guest and priced per person. For something sold in packs (“10 mini burgers”), add an item sold per pack instead.</p>
          <NumberField label="Minimum people" value={v.minPeople} onChange={set('minPeople')} info="The smallest group this menu is served to. Smaller groups are charged for this many people." />
          <PriceField label="Price per person (leave 0 if priced by dish)" value={v.price} onChange={set('price')} vatRates={vats} />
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
                <button className="text-accent-deep text-sm" onClick={() => set('courses')(v.courses.map((x: typeof co, j: number) => (j === ci ? { ...x, dishes: [...x.dishes, { id: newId('dish'), name: {}, dietary: [] }] } : x)))}>+ Dish</button>
              </div>
            ))}
            <button className="text-accent-deep text-sm" onClick={() => set('courses')([...v.courses, { id: newId('course'), name: {}, dishes: [] }])}>+ Course</button>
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
          <PriceField label="Price" value={v.price} onChange={set('price')} vatRates={vats} />
          <div className="grid grid-cols-2 gap-3">
            <label><Label>Per</Label><select className="field" value={v.unit} onChange={(e) => set('unit')(e.target.value)}>{['event', 'unit', 'hour', 'person'].map((u) => <option key={u}>{u}</option>)}</select></label>
            <NumberField label="Max quantity" value={v.maxQty} onChange={(x) => set('maxQty')(x ?? 1)} info="How many a client can order. 1 = it's either on or off (a DJ); more = they pick a number (microphones)." />
          </div>
          <Chips label="Offered in (none = everywhere)" options={spaces} value={v.spaceIds} onChange={set('spaceIds')} />
          <Chips label="Included free in" options={spaces} value={v.complimentaryInSpaceIds} onChange={set('complimentaryInSpaceIds')} info="In these halls the service is part of the hire: it shows on the offer as included, at no charge." />
        </>
      )}

      {kind === 'room' && (
        <>
          <AmenityChips value={v.amenities} onChange={set('amenities')} />
          <Images tenantId={tid} value={v.images} onChange={set('images')} />
          <PriceField label="Single use / night" info="One guest in the room, per night. Accommodation usually has its own VAT rate: pick it next to the price." value={v.priceSingle} onChange={set('priceSingle')} vatRates={vats} />
          <PriceField label="Double use / night" value={v.priceDouble} onChange={set('priceDouble')} vatRates={vats} />
          <PriceField label="Breakfast per person (optional)" info="Leave at 0 if breakfast is included in the room rate. Otherwise clients can add it per guest per night." value={v.breakfastPerPerson} onChange={(p) => set('breakfastPerPerson')(p.amount ? p : undefined)} vatRates={vats} />
        </>
      )}

      {kind === 'setup_style' && (
        <LField label="What it looks like (shown to clients)" value={v.description ?? {}} onChange={set('description')} multiline />
      )}
      {kind === 'event_type' && (
        <>
          <IconPicker value={v.icon} onChange={set('icon')} />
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
          <IconPicker value={v.icon} onChange={set('icon')} />
          {exists && <p className="text-xs text-mute">Deleting a category keeps its services; they move to "Other services".</p>}
        </>
      )}

      {kind === 'package' && (
        <>
          <LField label="What's included, in a sentence" value={v.description} onChange={set('description')} multiline />
          <div className="grid grid-cols-2 gap-3">
            <label><Label info="Per person: the price × guests (a day-delegate rate). One price: a fixed amount for the whole event (a wedding package).">Priced</Label><select className="field" value={v.pricing} onChange={(e) => set('pricing')(e.target.value)}><option value="per_person">Per person</option><option value="flat">One price for the event</option></select></label>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label="Min guests" value={v.minGuests} onChange={set('minGuests')} />
              <NumberField label="Max guests" value={v.maxGuests} onChange={set('maxGuests')} />
            </div>
          </div>
          <PriceField label={v.pricing === 'per_person' ? 'Price per person' : 'Price'} value={v.price} onChange={set('price')} vatRates={vats} />
          <Chips label="Bookable in (none = every space)" options={spaces} value={v.spaceIds} onChange={set('spaceIds')} info="Clients only see this package after choosing one of these halls." />
          <div className="flex flex-col items-start gap-2">
            <Toggle label="Hall hire is included" checked={v.includesSpaceRent} onChange={set('includesSpaceRent')} info="On: the hall costs nothing extra with this package. Off: the hall is charged on top at its normal price." />
            <Toggle label="No minimum drink spend with this package" checked={v.waivesMinDrinkSpend} onChange={set('waivesMinDrinkSpend')} info="On: a hall's minimum drink spend doesn't apply when the client books this package." />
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
              <button className={`pill !text-[14px] !py-1 !px-3 ${v.adjust.kind === 'percent' ? 'pill-on' : ''}`} onClick={() => set('adjust')({ kind: 'percent', value: 10 })}>Change by %</button>
              <button className={`pill !text-[14px] !py-1 !px-3 ${v.adjust.kind === 'fixed' ? 'pill-on' : ''}`} onClick={() => set('adjust')({ kind: 'fixed', rent: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true } })}>Fixed price</button>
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
          <Chips label="Applies to" options={ets} value={v.eventTypeIds} onChange={set('eventTypeIds')} />
          {v.source && <p className="text-sm text-soft">{v.source.kind === 'starter' ? "FormJoe's starting draft, not from your files." : v.source.kind === 'document' ? `Taken from ${v.source.name ?? 'your files'}.` : 'Written by your team.'}</p>}
          <div>
            <Label hint="printed under the total on every offer under these terms">Deposit</Label>
            <DepositFields value={{ depositPercent: v.depositPercent, depositDueDays: v.depositDueDays, balanceDaysBefore: v.balanceDaysBefore }} onChange={(d) => setV({ ...v, ...d })} />
          </div>
          <RichTextL label="Conditions" value={{ en: textToHtml(v.body?.en), bg: textToHtml(v.body?.bg) }} onChange={(b) => setV({ ...v, body: b, source: { kind: 'typed', at: new Date().toISOString() } })} />
        </>
      )}
    </Drawer>
  )
}

/** A setup's stable key, unique within the venue (a second "Banquet" becomes banquet_2). */
function setupKey(catalog: Catalog, v: SetupStyle): string {
  if (v.key) return v.key
  const base = n(v.name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 36) || `custom_${Date.now().toString(36)}`
  let k = base
  for (let i = 2; catalog.setupStyles.some((s) => s.key === k && s.id !== v.id); i++) k = `${base}_${i}`
  return k
}

function validate(kind: string, v: Record<string, unknown>): string | null {
  const hasName = (x: unknown) => !!x && Object.values(x as Record<string, string>).some((s) => s?.trim())
  if (['location', 'service_category', 'package', 'rate_season', 'extra', 'setup_style'].includes(kind) && !hasName(v.name)) return 'Give it a name.'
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
