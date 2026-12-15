import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { setupProgress, type CatalogPatch } from '@domain/catalog-patch.ts'
import { tx } from '@domain/i18n.ts'
import type { Catalog, EventType } from '@domain/types.ts'
import { fn } from '../lib/api'
import { supabase } from '../lib/supabase'
import { Label, LField, NumberField } from '../ui/fields'
import { Editor, FnbTab, List, newId, upload } from './Catalog'
import { Review, toAttachment, type Msg } from './Setup'
import { useCatalog, useSession } from './session'

/**
 * Venue setup wizard. Every step saves as you go, so a venue can leave and resume where it stopped
 * (tenants.onboarding.step). The catalog steps reuse the catalog editor, and the F&B step can also
 * read an uploaded menu through the setup assistant (staff approve before anything is saved).
 */

const STEPS = [
  { key: 'venue', title: 'Your venue', hint: 'Name, link, address, event types' },
  { key: 'business', title: 'Business details', hint: 'Legal entity, VAT, currency' },
  { key: 'branding', title: 'Branding', hint: 'Logo, photo, colour' },
  { key: 'halls', title: 'Halls and spaces', hint: 'Photos, setups, capacity, pricing' },
  { key: 'fnb', title: 'Food and drinks', hint: 'Menus, bites, drinks, packages' },
  { key: 'extras', title: 'Extras and rooms', hint: 'Equipment, services, accommodation' },
  { key: 'terms', title: 'Terms', hint: 'Deposit, cancellation, conditions' },
  { key: 'live', title: 'Go live', hint: 'Test and publish your link' },
] as const
type StepKey = (typeof STEPS)[number]['key']

const COUNTRIES: { code: string; name: string; currency: string; vat: [number, number] }[] = [
  { code: 'BG', name: 'Bulgaria', currency: 'EUR', vat: [20, 9] },
  { code: 'RO', name: 'Romania', currency: 'RON', vat: [21, 11] },
  { code: 'GR', name: 'Greece', currency: 'EUR', vat: [24, 13] },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', vat: [21, 9] },
  { code: 'DE', name: 'Germany', currency: 'EUR', vat: [19, 7] },
  { code: 'XX', name: 'Other', currency: 'EUR', vat: [20, 10] },
]

const VENUE_TYPES = ['Hotel', 'Event venue', 'Restaurant', 'Rooftop / bar', 'Conference centre', 'Other']

const EVENT_PRESETS: { en: string; bg: string; icon: string }[] = [
  { en: 'Conference', bg: 'Конференция', icon: '🎤' },
  { en: 'Meeting', bg: 'Среща', icon: '💼' },
  { en: 'Workshop / training', bg: 'Обучение', icon: '🧩' },
  { en: 'Corporate party', bg: 'Фирмено парти', icon: '🎉' },
  { en: 'Private party', bg: 'Частно парти', icon: '🥂' },
  { en: 'Wedding', bg: 'Сватба', icon: '💍' },
  { en: 'Product launch', bg: 'Представяне на продукт', icon: '🚀' },
  { en: 'Dinner', bg: 'Вечеря', icon: '🍽️' },
]

const toSlug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export function Onboarding() {
  const { tenant, refreshTenants, setTenant } = useSession()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const invite = params.get('invite')
  const { catalog, tenantRow, reload } = useCatalog()
  const [step, setStep] = useState<StepKey>('venue')

  // Resume where the venue left off.
  useEffect(() => {
    const saved = (tenantRow?.onboarding as { step?: StepKey } | undefined)?.step
    if (saved && saved !== ('done' as StepKey)) setStep(saved)
  }, [tenantRow])

  const go = useCallback(
    async (next: StepKey | 'done') => {
      // Only move the saved progress forward; revisiting an earlier step never rewinds it.
      const saved = (tenantRow?.onboarding as { step?: string } | undefined)?.step
      const order = [...STEPS.map((s) => s.key as string), 'done']
      if (tenant && order.indexOf(next) > order.indexOf(saved ?? 'venue')) await supabase.from('tenants').update({ onboarding: { step: next } }).eq('id', tenant.id)
      await reload()
      if (next === 'done') nav('/app')
      else setStep(next)
    },
    [tenant, tenantRow, reload, nav],
  )

  if (invite) return <AcceptInvite token={invite} />

  const idx = STEPS.findIndex((s) => s.key === step)
  const next = STEPS[idx + 1]?.key ?? 'done'
  const prev = STEPS[idx - 1]?.key
  const progress = catalog ? setupProgress(catalog) : null

  return (
    <div className="grid lg:grid-cols-[240px_1fr] gap-8">
      <nav className="space-y-1">
        <div className="font-display text-2xl mb-3">Set up your venue</div>
        {STEPS.map((s, i) => {
          const done = i < idx
          const active = s.key === step
          return (
            <button
              key={s.key}
              disabled={!tenant || i > idx}
              onClick={() => setStep(s.key)}
              className={`w-full text-left flex gap-3 rounded-xl px-3 py-2.5 ${active ? 'bg-white border border-line' : ''} disabled:opacity-50`}
            >
              <span className={`mt-0.5 h-6 w-6 shrink-0 rounded-full grid place-items-center text-xs ${done ? 'bg-ok text-white' : active ? 'bg-ink text-paper' : 'border border-line'}`}>{done ? '✓' : i + 1}</span>
              <span><span className="block text-sm font-medium">{s.title}</span><span className="block text-xs text-soft">{s.hint}</span></span>
            </button>
          )
        })}
      </nav>
      <section className="min-w-0">
        {step === 'venue' && (
          <VenueStep
            tenantRow={tenantRow}
            catalog={catalog}
            onSaved={async (id) => {
              await refreshTenants()
              setTenant(id)
              await go(next)
            }}
          />
        )}
        {tenant && catalog && tenantRow && (
          <>
            {step === 'business' && <BusinessStep row={tenantRow} onSaved={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'branding' && <BrandingStep row={tenantRow} onSaved={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'halls' && <HallsStep catalog={catalog} reload={reload} onNext={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'fnb' && <FnbStep catalog={catalog} reload={reload} onNext={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'extras' && <ExtrasStep catalog={catalog} reload={reload} onNext={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'terms' && <TermsStep catalog={catalog} onSaved={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'live' && <LiveStep catalog={catalog} row={tenantRow} percent={progress?.percent ?? 0} canGoLive={!!progress?.canGoLive} onDone={() => go('done')} onBack={() => prev && setStep(prev)} />}
          </>
        )}
      </section>
    </div>
  )
}

function StepHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-6">
      <h1 className="font-display text-3xl">{title}</h1>
      <p className="text-soft mt-1 max-w-2xl">{sub}</p>
    </div>
  )
}

function Nav({ onBack, onNext, nextLabel = 'Save and continue', disabled, hint }: { onBack?: () => void; onNext: () => void; nextLabel?: string; disabled?: boolean; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 mt-8 pt-5 border-t border-line">
      {onBack ? <button className="btn btn-ghost" onClick={onBack}>← Back</button> : <span />}
      <div className="flex items-center gap-3">
        {hint && <span className="text-sm text-soft">{hint}</span>}
        <button className="btn btn-primary" disabled={disabled} onClick={onNext}>{nextLabel} →</button>
      </div>
    </div>
  )
}

// ─────────────────────────────── 1. Venue ───────────────────────────────

function VenueStep({ tenantRow, catalog, onSaved }: { tenantRow: Row | null; catalog: Catalog | null; onSaved: (tenantId: string) => void }) {
  const existing = tenantRow
  const [f, setF] = useState({
    name: existing?.name ?? '',
    slug: existing?.slug ?? '',
    venueType: existing?.venue_type ?? 'Hotel',
    address: existing?.address ?? '',
    city: existing?.city ?? '',
    country: existing?.country ?? 'BG',
    website: existing?.website ?? '',
    phone: existing?.phone ?? '',
    eventsEmail: existing?.events_email ?? '',
  })
  const [slugTouched, setSlugTouched] = useState(!!existing)
  const [slugOk, setSlugOk] = useState<boolean | null>(existing ? true : null)
  const [types, setTypes] = useState<string[]>(() => catalog?.eventTypes.map((e) => tx(e.name, 'en')) ?? [])
  const [custom, setCustom] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })

  useEffect(() => {
    if (catalog) setTypes(catalog.eventTypes.map((e) => tx(e.name, 'en')))
  }, [catalog])

  useEffect(() => {
    if (!slugTouched) setF((x) => ({ ...x, slug: toSlug(x.name) }))
  }, [f.name, slugTouched])

  useEffect(() => {
    if (existing && f.slug === existing.slug) return setSlugOk(true)
    if (f.slug.length < 2) return setSlugOk(null)
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('slug_available', { p_slug: f.slug })
      setSlugOk(!!data)
    }, 350)
    return () => clearTimeout(t)
  }, [f.slug, existing])

  const save = async () => {
    setErr(null)
    if (!f.name.trim() || !f.city.trim()) return setErr('Venue name and city are required.')
    if (!slugOk) return setErr('Choose an available link.')
    if (!types.length) return setErr('Pick at least one type of event you host.')
    setBusy(true)
    try {
      let id = existing?.id as string | undefined
      if (!id) {
        const { data, error } = await supabase.rpc('create_tenant', { p_slug: f.slug, p_name: f.name.trim() })
        if (error) throw error
        id = data as string
        const c = COUNTRIES.find((x) => x.code === f.country)!
        await supabase.from('tenants').update({ currency: c.currency, vat: { standard: c.vat[0], accommodation: c.vat[1] } }).eq('id', id)
      }
      const { error } = await supabase
        .from('tenants')
        .update({
          name: f.name.trim(), venue_type: f.venueType, address: f.address, city: f.city, country: f.country, website: f.website, phone: f.phone, events_email: f.eventsEmail,
          notify_emails: f.eventsEmail ? [f.eventsEmail] : [],
          ...(!existing || existing.onboarding?.step === 'venue' ? { onboarding: { step: 'business' } } : {}),
        })
        .eq('id', id)
      if (error) throw error
      // Event types: add the chosen ones that don't exist yet.
      const have = new Set(catalog?.eventTypes.map((e) => tx(e.name, 'en').toLowerCase()) ?? [])
      const add = types.filter((t) => !have.has(t.toLowerCase()))
      if (add.length) {
        const rows = add.map((t, i) => {
          const p = EVENT_PRESETS.find((x) => x.en === t)
          const et: EventType = { id: newId('et'), tenantId: id!, name: p ? { en: p.en, bg: p.bg } : { en: t }, icon: p?.icon, fnbCategoryIds: [] }
          return { id: et.id, tenant_id: id, name: et.name, icon: et.icon ?? null, fnb_category_ids: [], sort: (catalog?.eventTypes.length ?? 0) + i }
        })
        const { error: e2 } = await supabase.from('event_types').insert(rows as never)
        if (e2) throw e2
      }
      onSaved(id!)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const allTypes = [...new Set([...EVENT_PRESETS.map((p) => p.en), ...types])]
  return (
    <div>
      <StepHead title="Your venue" sub="The basics your clients see first. You can change all of this later in Settings." />
      <div className="card p-6 grid sm:grid-cols-2 gap-4">
        <label className="sm:col-span-2"><Label>Venue name</Label><input className="field" value={f.name} onChange={set('name')} placeholder="Kitchen59" /></label>
        <label className="sm:col-span-2">
          <Label hint="where clients plan their event">Your FormJoe link</Label>
          <div className="flex items-center gap-1">
            <span className="text-soft text-sm whitespace-nowrap">{location.host}/</span>
            <input className="field" value={f.slug} disabled={!!existing} onChange={(e) => { setSlugTouched(true); setF({ ...f, slug: toSlug(e.target.value) }) }} />
          </div>
          {!existing && slugOk === false && <span className="text-xs text-bad">That link is taken. Try another.</span>}
          {!existing && slugOk === true && <span className="text-xs text-ok">Available</span>}
        </label>
        <label><Label>Type of venue</Label><select className="field" value={f.venueType} onChange={set('venueType')}>{VENUE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label><Label>Country</Label><select className="field" value={f.country} onChange={set('country')} disabled={!!existing}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label className="sm:col-span-2"><Label>Address</Label><input className="field" value={f.address} onChange={set('address')} autoComplete="street-address" /></label>
        <label><Label>City</Label><input className="field" value={f.city} onChange={set('city')} autoComplete="address-level2" /></label>
        <label><Label>Website</Label><input className="field" value={f.website} onChange={set('website')} placeholder="https://" /></label>
        <label><Label hint="new requests arrive here">Events email</Label><input className="field" type="email" value={f.eventsEmail} onChange={set('eventsEmail')} /></label>
        <label><Label>Events phone</Label><input className="field" type="tel" value={f.phone} onChange={set('phone')} /></label>
        <div className="sm:col-span-2">
          <Label hint="clients pick one; it shapes which catering we suggest">Events you host</Label>
          <div className="flex flex-wrap gap-2">
            {allTypes.map((t) => {
              const on = types.includes(t)
              return (
                <button key={t} type="button" onClick={() => setTypes(on ? types.filter((x) => x !== t) : [...types, t])} className={`text-sm rounded-full border px-3 py-1 ${on ? 'bg-ink text-paper border-ink' : 'border-line bg-white'}`}>
                  {EVENT_PRESETS.find((p) => p.en === t)?.icon} {t}
                </button>
              )
            })}
            <input className="field !w-40 !py-1 text-sm" placeholder="+ Other" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && custom.trim()) { e.preventDefault(); setTypes([...types, custom.trim()]); setCustom('') } }} />
          </div>
        </div>
      </div>
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      <Nav onNext={save} disabled={busy} />
    </div>
  )
}

// ─────────────────────────────── 2. Business ───────────────────────────────

function BusinessStep({ row, onSaved, onBack }: { row: Row; onSaved: () => void; onBack: () => void }) {
  const legal = (row.legal ?? {}) as Record<string, string>
  const [f, setF] = useState({
    legalName: legal.legalName ?? '',
    companyId: legal.companyId ?? '',
    vatNumber: legal.vatNumber ?? '',
    address: legal.address ?? row.address ?? '',
    representative: legal.representative ?? '',
    currency: row.currency ?? 'EUR',
    vatStandard: String(row.vat?.standard ?? 20),
    vatAccommodation: String(row.vat?.accommodation ?? 9),
    defaultLocale: row.default_locale ?? 'en',
    bilingual: (row.locales ?? ['en', 'bg']).length > 1,
  })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })
  const save = async () => {
    const s = Number(f.vatStandard)
    const a = Number(f.vatAccommodation)
    if (!(s >= 0 && s < 100 && a >= 0 && a < 100)) return setErr('VAT rates must be percentages.')
    const { error } = await supabase
      .from('tenants')
      .update({
        legal: { legalName: f.legalName.trim(), companyId: f.companyId.trim(), vatNumber: f.vatNumber.trim(), address: f.address.trim(), representative: f.representative.trim() },
        currency: f.currency,
        vat: { standard: s, accommodation: a },
        default_locale: f.defaultLocale,
        locales: f.bilingual ? ['en', 'bg'] : [f.defaultLocale],
      })
      .eq('id', row.id)
    if (error) return setErr(error.message)
    onSaved()
  }
  return (
    <div>
      <StepHead title="Business details" sub="The legal entity that sends offers to your clients. These details appear on every offer and kitchen sheet. You can finish them later, but they're needed before the first offer goes out." />
      <div className="card p-6 grid sm:grid-cols-2 gap-4">
        <label className="sm:col-span-2"><Label>Legal company name</Label><input className="field" value={f.legalName} onChange={set('legalName')} placeholder="Kitchen 59 EOOD" /></label>
        <label><Label hint="ЕИК / registration no.">Company ID</Label><input className="field" value={f.companyId} onChange={set('companyId')} /></label>
        <label><Label>VAT number</Label><input className="field" value={f.vatNumber} onChange={set('vatNumber')} placeholder="BG…" /></label>
        <label className="sm:col-span-2"><Label>Registered address</Label><input className="field" value={f.address} onChange={set('address')} /></label>
        <label className="sm:col-span-2"><Label hint="МОЛ / authorised representative">Representative</Label><input className="field" value={f.representative} onChange={set('representative')} /></label>
      </div>
      <div className="card p-6 grid sm:grid-cols-2 gap-4 mt-4">
        <label><Label>Currency</Label><select className="field" value={f.currency} onChange={set('currency')}>{['EUR', 'BGN', 'RON', 'USD', 'GBP'].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label><Label>Default client language</Label><select className="field" value={f.defaultLocale} onChange={set('defaultLocale')}><option value="en">English</option><option value="bg">Български</option></select></label>
        <label><Label hint="food, drinks, venue, extras">Standard VAT %</Label><input className="field" inputMode="decimal" value={f.vatStandard} onChange={set('vatStandard')} /></label>
        <label><Label hint="rooms">Accommodation VAT %</Label><input className="field" inputMode="decimal" value={f.vatAccommodation} onChange={set('vatAccommodation')} /></label>
        <label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.bilingual} onChange={set('bilingual')} /> Offer both English and Bulgarian to clients (language switcher)</label>
      </div>
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      <Nav onBack={onBack} onNext={save} />
    </div>
  )
}

// ─────────────────────────────── 3. Branding ───────────────────────────────

function BrandingStep({ row, onSaved, onBack }: { row: Row; onSaved: () => void; onBack: () => void }) {
  const [b, setB] = useState<{ logoUrl?: string; heroImageUrl?: string; accentColor?: string }>(row.branding ?? {})
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const pick = (key: 'logoUrl' | 'heroImageUrl') => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(key)
    try {
      setB({ ...b, [key]: await upload(row.id, file) })
    } catch (x) {
      setErr((x as Error).message)
    } finally {
      setBusy(null)
    }
  }
  const save = async () => {
    const { error } = await supabase.from('tenants').update({ branding: b }).eq('id', row.id)
    if (error) return setErr(error.message)
    onSaved()
  }
  return (
    <div>
      <StepHead title="Branding" sub="Your logo and a welcome photo on the client page." />
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card p-6 space-y-5">
          <div>
            <Label hint="PNG or SVG, transparent background works best">Logo</Label>
            <label className="btn btn-ghost cursor-pointer">{busy === 'logoUrl' ? 'Uploading…' : b.logoUrl ? 'Replace logo' : 'Upload logo'}<input type="file" accept="image/*" className="hidden" onChange={pick('logoUrl')} /></label>
          </div>
          <div>
            <Label hint="landscape, at least 1600px wide">Welcome photo</Label>
            <label className="btn btn-ghost cursor-pointer">{busy === 'heroImageUrl' ? 'Uploading…' : b.heroImageUrl ? 'Replace photo' : 'Upload photo'}<input type="file" accept="image/*" className="hidden" onChange={pick('heroImageUrl')} /></label>
          </div>
          <div>
            <Label>Accent colour</Label>
            <div className="flex items-center gap-3"><input type="color" value={b.accentColor ?? '#26211c'} onChange={(e) => setB({ ...b, accentColor: e.target.value })} className="h-10 w-14 rounded-lg border border-line" /><span className="text-sm text-soft">{b.accentColor ?? 'Default'}</span></div>
          </div>
        </div>
        <div className="card overflow-hidden" aria-label="Preview">
          <div className="h-12 border-b border-line flex items-center px-4">{b.logoUrl ? <img src={b.logoUrl} alt="" className="h-6" /> : <span className="font-display text-lg">{row.name}</span>}</div>
          {b.heroImageUrl ? <img src={b.heroImageUrl} alt="" className="w-full aspect-[16/7] object-cover" /> : <div className="w-full aspect-[16/7] bg-cream grid place-items-center text-soft text-sm">Welcome photo</div>}
          <div className="p-5 space-y-3">
            <p className="font-display text-xl">Welcome to {row.name}. Let's start with a few details about you and your event.</p>
            <span className="btn btn-primary !py-1.5" style={b.accentColor ? { background: b.accentColor } : undefined}>Continue →</span>
          </div>
        </div>
      </div>
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      <Nav onBack={onBack} onNext={save} />
    </div>
  )
}

// ─────────────────────────────── 4. Halls ───────────────────────────────

function HallsStep({ catalog, reload, onNext, onBack }: { catalog: Catalog; reload: () => Promise<void>; onNext: () => void; onBack: () => void }) {
  const [edit, setEdit] = useState<unknown>(null)
  const active = catalog.spaces.filter((s) => s.active).length
  const blank = () => ({
    id: newId('space'), tenantId: catalog.tenant.id, name: {}, description: {}, capacity: 0, images: [], setups: [], eventTypeIds: catalog.eventTypes.map((e) => e.id), fnbCategoryIds: catalog.fnbCategories.map((c) => c.id),
    availability: [{ from: '09:00', to: '23:00' }], pricing: { mode: 'flat', rent: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true } }, addOnSpaces: [], exclusivity: 'unspecified', tags: [], sort: catalog.spaces.length, active: true,
  })
  return (
    <div>
      <StepHead title="Halls and spaces" sub="Add each space clients can book. For every hall: photos (the first three appear in the client carousel), the setups it offers with their capacity and a photo of each, opening hours and pricing. A hall goes live once it has at least one setup." />
      <List
        add={() => setEdit(blank())}
        rows={catalog.spaces.map((s) => ({
          key: s.id,
          img: s.images[0] ?? '',
          title: tx(s.name, 'en'),
          sub: s.setups.length ? s.setups.map((x) => `${tx(catalog.setupStyles.find((y) => y.id === x.setupStyleId)?.name ?? {}, 'en')} ${x.capacity}`).join(' · ') : 'Add setups and capacities',
          badge: s.active ? undefined : 'draft',
          onClick: () => setEdit(s),
        }))}
      />
      {edit !== null && <Editor catalog={catalog} kind="space" initial={edit} onClose={async () => { setEdit(null); await reload() }} />}
      <Nav onBack={onBack} onNext={onNext} disabled={!active} hint={active ? `${active} bookable` : 'Add at least one hall with a setup'} />
    </div>
  )
}

// ─────────────────────────────── 5. Food & drinks ───────────────────────────────

function FnbStep({ catalog, reload, onNext, onBack }: { catalog: Catalog; reload: () => Promise<void>; onNext: () => void; onBack: () => void }) {
  const { tenant } = useSession()
  const [edit, setEdit] = useState<{ kind: string; value: unknown } | null>(null)
  const [reading, setReading] = useState(false)
  const [proposal, setProposal] = useState<Msg | null>(null)
  const [keep, setKeep] = useState<Set<number>>(new Set())
  const [err, setErr] = useState<string | null>(null)
  const count = catalog.fnbItems.length + catalog.presetMenus.length

  const importMenu = async (files: FileList | null) => {
    if (!files?.length || !tenant) return
    setErr(null)
    setReading(true)
    try {
      const attachments = await Promise.all([...files].slice(0, 6).map(toAttachment))
      const r = await fn<{ messageId: number; reply: string; questions: string[]; patch: CatalogPatch | null; preview: Msg['preview'] }>('staff', 'setup/turn', {
        body: { tenantId: tenant.id, message: 'Add this menu to our catalog. Create categories as they appear on the menu, with every item and its price. Ask about anything unclear.', attachments },
      })
      if (!r.patch) setErr(r.reply || "I couldn't read a menu from that file.")
      setProposal({ id: r.messageId, role: 'assistant', content: [r.reply, ...r.questions.map((q) => `• ${q}`)].join('\n'), patch: r.patch, patch_status: r.patch ? 'proposed' : null, preview: r.preview })
      if (r.patch) setKeep(new Set(r.patch.ops.map((_, i) => i).filter((i) => !r.preview?.errors.some((e) => e.index === i))))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setReading(false)
    }
  }
  const decide = async (apply: boolean) => {
    if (!tenant || !proposal?.id) return
    await fn('staff', `setup/${apply ? 'apply' : 'dismiss'}`, { body: { tenantId: tenant.id, messageId: proposal.id, keep: apply ? [...keep] : undefined } })
    setProposal({ ...proposal, patch_status: apply ? 'applied' : 'dismissed' })
    await reload()
  }

  return (
    <div>
      <StepHead title="Food and drinks" sub="Create the categories you offer (for example Coffee breaks, Lunch, Drinks) and add items or set menus to each. You can upload a menu (a PDF or a photo) and we'll fill it in for you to check." />
      <div className="card p-5 mb-5 flex flex-wrap items-center justify-between gap-3 bg-cream/40">
        <div>
          <div className="font-medium">Import from a menu</div>
          <div className="text-sm text-soft">PDF or photo. Nothing is saved until you approve it.</div>
        </div>
        <label className="btn btn-ghost cursor-pointer">{reading ? 'Reading the menu…' : 'Upload menu'}<input type="file" accept="image/*,application/pdf" multiple className="hidden" disabled={reading} onChange={(e) => importMenu(e.target.files)} /></label>
      </div>
      {err && <p className="text-bad text-sm mb-3">{err}</p>}
      {proposal?.patch && (
        <div className="mb-5 space-y-2">
          <p className="font-display text-lg whitespace-pre-wrap">{proposal.content}</p>
          <Review m={proposal} keep={keep} setKeep={setKeep} onDecide={decide} busy={reading} />
        </div>
      )}
      <FnbTab catalog={catalog} onEdit={setEdit} />
      {edit && <Editor catalog={catalog} kind={edit.kind} initial={edit.value} onClose={async () => { setEdit(null); await reload() }} />}
      <Nav onBack={onBack} onNext={onNext} disabled={count === 0} hint={count ? `${count} items and menus` : 'Add at least one item or menu'} />
    </div>
  )
}

// ─────────────────────────────── 6. Extras & rooms ───────────────────────────────

function ExtrasStep({ catalog, reload, onNext, onBack }: { catalog: Catalog; reload: () => Promise<void>; onNext: () => void; onBack: () => void }) {
  const [edit, setEdit] = useState<{ kind: string; value: unknown } | null>(null)
  const tid = catalog.tenant.id
  const vat = catalog.tenant.vat
  return (
    <div>
      <StepHead title="Extras and rooms" sub="Equipment and services clients can add (projector, DJ, extra tables…), and group room rates if you're a hotel. Both are optional; you can skip this step." />
      <h2 className="font-display text-xl mb-2">Extras</h2>
      <List
        add={() => setEdit({ kind: 'extra', value: { id: newId('extra'), tenantId: tid, name: {}, price: { amount: 0, vatRate: vat.standard, includesVat: true }, unit: 'event', maxQty: 1, options: [], spaceIds: [], complimentaryInSpaceIds: [], sort: catalog.extras.length } })}
        rows={catalog.extras.map((x) => ({ key: x.id, title: tx(x.name, 'en'), sub: x.complimentaryInSpaceIds.length ? 'Included in some halls' : '', onClick: () => setEdit({ kind: 'extra', value: x }) }))}
      />
      <h2 className="font-display text-xl mt-8 mb-2">Rooms</h2>
      <List
        add={() => setEdit({ kind: 'room', value: { id: newId('room'), tenantId: tid, name: {}, amenities: {}, images: [], priceSingle: { amount: 0, vatRate: vat.accommodation, includesVat: false }, priceDouble: { amount: 0, vatRate: vat.accommodation, includesVat: false }, sort: catalog.roomTypes.length } })}
        rows={catalog.roomTypes.map((r) => ({ key: r.id, img: r.images[0] ?? '', title: tx(r.name, 'en'), sub: tx(r.amenities, 'en'), onClick: () => setEdit({ kind: 'room', value: r }) }))}
      />
      {edit && <Editor catalog={catalog} kind={edit.kind} initial={edit.value} onClose={async () => { setEdit(null); await reload() }} />}
      <Nav onBack={onBack} onNext={onNext} nextLabel={catalog.extras.length + catalog.roomTypes.length ? 'Continue' : 'Skip for now'} />
    </div>
  )
}

// ─────────────────────────────── 7. Terms ───────────────────────────────

const DEFAULT_TERMS = {
  en: 'The event is confirmed upon written confirmation and payment of a 50% deposit. The deposit is refundable if the event is cancelled at least 10 days before the event date. Final guest numbers and menu choices are due 5 working days before the event. The balance is due within 3 days after the event.',
  bg: 'Събитието се потвърждава с писмено потвърждение и плащане на 50% депозит. Депозитът се възстановява при отказ най-малко 10 дни преди датата на събитието. Окончателният брой гости и изборът на меню се подават до 5 работни дни преди събитието. Остатъкът се заплаща до 3 дни след събитието.',
}

function TermsStep({ catalog, onSaved, onBack }: { catalog: Catalog; onSaved: () => void; onBack: () => void }) {
  const existing = catalog.policies[0]
  const strip = (h?: string) => (h ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const [body, setBody] = useState<{ en?: string; bg?: string }>(existing ? { en: strip(existing.body.en), bg: strip(existing.body.bg) } : DEFAULT_TERMS)
  const [deposit, setDeposit] = useState<number | undefined>(existing?.depositPercent ?? 50)
  const [err, setErr] = useState<string | null>(null)
  const multiple = catalog.policies.length > 1
  const save = async () => {
    if (multiple) return onSaved() // edited per event type in the catalog
    const html = (t?: string) => (t ? `<p>${t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n+/g, '</p><p>')}</p>` : undefined)
    const row = {
      id: existing?.id ?? newId('pol'),
      tenant_id: catalog.tenant.id,
      name: existing?.name ?? 'Terms',
      body: { en: html(body.en), bg: html(body.bg) },
      event_type_ids: catalog.eventTypes.map((e) => e.id),
      deposit_percent: deposit ?? null,
    }
    const { error } = await supabase.from('policies').upsert(row as never)
    if (error) return setErr(error.message)
    onSaved()
  }
  return (
    <div>
      <StepHead title="Terms" sub="The conditions printed on every offer: deposit, cancellation, deadlines. We've drafted a starting point; adjust it to how you work." />
      {multiple ? (
        <p className="card p-5 text-sm">You have {catalog.policies.length} sets of terms for different event types. Edit them in Catalog → Terms.</p>
      ) : (
        <div className="card p-6 space-y-4">
          <NumberField label="Deposit %" value={deposit} onChange={setDeposit} hint="shown on the offer" />
          <LField label="Terms" value={body} onChange={setBody} multiline />
        </div>
      )}
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      <Nav onBack={onBack} onNext={save} />
    </div>
  )
}

// ─────────────────────────────── 8. Go live ───────────────────────────────

function LiveStep({ catalog, row, percent, canGoLive, onDone, onBack }: { catalog: Catalog; row: Row; percent: number; canGoLive: boolean; onDone: () => void; onBack: () => void }) {
  const [busy, setBusy] = useState(false)
  const link = `${location.origin}/${row.slug}`
  const missing = useMemo(() => {
    const m: string[] = []
    if (!row.legal?.legalName) m.push('Legal company name (Business details)')
    if (!row.events_email) m.push('Events email (Your venue)')
    if (catalog.spaces.some((s) => !s.images.length)) m.push('Photos for every hall')
    return m
  }, [row, catalog])
  const test = async () => {
    const r = await fn<{ url: string }>('staff', 'preview', { body: { tenantId: row.id } })
    window.open(new URL(r.url).pathname, '_blank')
  }
  const goLive = async () => {
    setBusy(true)
    await supabase.from('tenants').update({ live: true }).eq('id', row.id)
    setBusy(false)
    onDone()
  }
  return (
    <div>
      <StepHead title="Go live" sub="Try your booking flow as a client would, then publish your link. Clients can't start requests until you go live; test runs never send emails." />
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card p-6 space-y-4">
          <div className="flex justify-between items-baseline"><span className="font-display text-xl">Setup</span><span className="text-soft">{percent}%</span></div>
          <div className="h-1.5 rounded-full bg-cream"><div className="h-1.5 rounded-full bg-ink" style={{ width: `${percent}%` }} /></div>
          {missing.length > 0 && (
            <div className="rounded-xl bg-warn-soft text-warn p-3 text-sm">
              <div className="font-medium mb-1">Recommended before going live</div>
              <ul className="list-disc ml-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          <button className="btn btn-ghost w-full" onClick={test}>Test as a client ↗</button>
        </div>
        <div className="card p-6 space-y-4">
          <div className="font-display text-xl">Your link</div>
          <div className="flex gap-2"><input className="field" readOnly value={link} /><button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(link)}>Copy</button></div>
          <p className="text-sm text-soft">Share it, put it on your website (API, MCP and embed), or send personal links to clients from Inquiries.</p>
          <button className="btn btn-primary w-full" disabled={busy || !canGoLive} onClick={goLive}>{row.live ? 'Finish' : 'Go live'}</button>
          {!canGoLive && <p className="text-xs text-soft">Needs at least one bookable hall and one food or drink item.</p>}
        </div>
      </div>
      <Nav onBack={onBack} onNext={onDone} nextLabel="Finish later" />
    </div>
  )
}

// ─────────────────────────────── Invites ───────────────────────────────

function AcceptInvite({ token }: { token: string }) {
  const { refreshTenants, setTenant } = useSession()
  const nav = useNavigate()
  const [err, setErr] = useState<string | null>(null)
  const accept = async () => {
    const { data, error } = await supabase.rpc('accept_invite', { p_token: token })
    if (error) return setErr(error.message)
    await refreshTenants()
    setTenant(data as string)
    nav('/app')
  }
  return (
    <div className="max-w-md card p-6 space-y-4">
      <h1 className="font-display text-2xl">Join your team</h1>
      <p className="text-soft">You were invited to a venue on FormJoe.</p>
      <button className="btn btn-primary" onClick={accept}>Accept invitation</button>
      {err && <p className="text-bad text-sm">{err}</p>}
    </div>
  )
}
