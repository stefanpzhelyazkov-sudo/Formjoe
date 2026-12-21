import { useEffect, useMemo, useState } from 'react'
import { CatIcon } from '../ui/icons'
import type { FlowAction, FlowState, SpaceCandidate } from '@domain/flow.ts'
import { extrasFor, packagesNow, selectionOf } from '@domain/flow.ts'
import { requiredExtras, suggestionsFor } from '@domain/rules.ts'
import type { Catalog, Extra, FnbCategory, Id, Package, PresetMenu } from '@domain/types.ts'
import { split } from '@domain/money.ts'
import { servesCategory } from '@domain/pricing.ts'
import { extraSuggestions, fnbSuggestions, packageSaving, type Suggestion } from '@domain/upsell.ts'
import { useT } from '../lib/i18n'
import { money } from '../lib/format'

type Act = (a: FlowAction) => void | Promise<void>
interface StepProps {
  catalog: Catalog
  flow: FlowState
  act: Act
  busy?: boolean
}

const gross = (p: { amount: number; includesVat: boolean; vatRate: number }) => split(p).gross

// ─────────────────────────────── Basics ───────────────────────────────

export function BasicsCard({ flow, act, busy }: StepProps) {
  const { t } = useT()
  const s = flow.selection
  const [f, setF] = useState({
    firstName: flow.contact?.firstName ?? '',
    lastName: flow.contact?.lastName ?? '',
    email: flow.contact?.email ?? '',
    phone: flow.contact?.phone ?? '',
    company: flow.contact?.company ?? '',
    date: s.date,
    startTime: s.startTime || '09:00',
    endTime: s.endTime || '17:00',
    guests: s.guests ? String(s.guests) : '',
  })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const today = new Date().toISOString().slice(0, 10)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    act({
      type: 'set_basics',
      contact: { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), phone: f.phone.trim() || undefined, company: f.company.trim() || undefined },
      date: f.date,
      startTime: f.startTime,
      endTime: f.endTime,
      guests: Number(f.guests),
    })
  }
  return (
    <form onSubmit={submit} className="card p-5 sm:p-6 grid grid-cols-2 gap-3 fade-in">
      <input className="field" placeholder={t('firstName')} value={f.firstName} onChange={set('firstName')} autoComplete="given-name" required />
      <input className="field" placeholder={t('lastName')} value={f.lastName} onChange={set('lastName')} autoComplete="family-name" required />
      <input className="field col-span-2" type="email" placeholder={t('email')} value={f.email} onChange={set('email')} autoComplete="email" required />
      <input className="field" placeholder={t('company')} value={f.company} onChange={set('company')} autoComplete="organization" />
      <input className="field" placeholder={t('phone')} value={f.phone} onChange={set('phone')} autoComplete="tel" />
      <label className="col-span-2 sm:col-span-1 text-xs text-soft">
        {t('date')}{flow.brief?.facts?.date && flow.brief.facts.date === f.date && <span className="ml-1 text-ok">· {t('fromDescription')}</span>}
        <input className="field mt-1" type="date" min={today} value={f.date} onChange={set('date')} required />
      </label>
      <label className="col-span-2 sm:col-span-1 text-xs text-soft">
        {t('guests')}{flow.brief?.facts?.guests && String(flow.brief.facts.guests) === f.guests && <span className="ml-1 text-ok">· {t('fromDescription')}</span>}
        <input className="field mt-1" type="number" min={1} max={5000} inputMode="numeric" value={f.guests} onChange={set('guests')} required />
      </label>
      <label className="text-xs text-soft">
        {t('from')}
        <input className="field mt-1" type="time" step={900} value={f.startTime} onChange={set('startTime')} required />
      </label>
      <label className="text-xs text-soft">
        {t('to')}
        <input className="field mt-1" type="time" step={900} value={f.endTime} onChange={set('endTime')} required />
      </label>
      <div className="col-span-2 flex justify-end pt-1">
        <button className="btn btn-primary" disabled={busy}>{t('continue')} →</button>
      </div>
    </form>
  )
}

// ─────────────────────────────── Brief ───────────────────────────────

/**
 * Describe-first start: the client writes what they are planning in their own words (or answers a
 * few quick questions that compose the same description). The assistant reads it and prefills the
 * details step.
 */
export function BriefCard({ catalog, flow, onSend, busy }: { catalog: Catalog; flow: FlowState; onSend: (text: string) => void; busy?: boolean }) {
  const { t, l, locale } = useT()
  const [text, setText] = useState('')
  const [guided, setGuided] = useState(false)
  const accent = catalog.tenant.branding.accentColor || '#2f6bff'
  void flow
  return (
    <div className="fade-in space-y-4">
      {!guided ? (
        <>
          <div className="panel p-5 sm:p-6 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent-soft transition">
            <textarea
              className="w-full min-h-36 resize-none bg-transparent outline-none text-[19px] leading-relaxed placeholder:text-soft/80"
              placeholder={t('briefPlaceholder')}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim().length >= 3) onSend(text)
              }}
              // Focus on large screens only: on phones it would scroll the headline away and open the keyboard.
              autoFocus={typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches}
            />
            <div className="flex justify-end mt-2">
              <button className="btn btn-primary !px-7 !min-h-[48px]" style={{ background: accent }} disabled={busy || text.trim().length < 3} onClick={() => onSend(text)}>
                {busy ? t('thinking') : <>{t('startPlanning')} <span aria-hidden>→</span></>}
              </button>
            </div>
          </div>
          {!text && catalog.eventTypes.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2 -mt-1">
              {catalog.eventTypes.slice(0, 5).map((e) => {
                const name = l(e.name)
                return (
                  <button key={e.id} className="pill" onClick={() => setText(t('quickStart').replace('{type}', locale === 'bg' ? name : name.toLowerCase()))}>
                    {name}
                  </button>
                )
              })}
            </div>
          )}
          <button className="block mx-auto text-[17px] underline underline-offset-[6px] decoration-[1.5px] decoration-ink text-ink hover:text-accent-deep" onClick={() => setGuided(true)}>
            {t('askMe')}
          </button>
        </>
      ) : (
        <GuidedBrief catalog={catalog} busy={busy} onBack={() => setGuided(false)} onDone={onSend} accent={accent} l={l} locale={locale} />
      )}
    </div>
  )
}

/** The opening headline above the assistant's first message. */
export function BriefHero({ catalog }: { catalog: Catalog }) {
  const { t } = useT()
  return (
    <div className="text-center pt-8 pb-3 fade-in">
      <h1 className="font-display text-[46px] leading-[50px] sm:text-[72px] sm:leading-[74px] text-ink tracking-[-0.02em]">
        {t('heroLine1')}
        <br />
        <span className="italic">{t('heroAt')} <span className="swash not-italic">{catalog.tenant.name}</span></span>
      </h1>
      <p className="mt-6 text-[18px] leading-7 text-soft max-w-xl mx-auto">{t('heroSub')}</p>
    </div>
  )
}

/** A few tap-to-answer questions that write the description for the client. */
function GuidedBrief({ catalog, busy, onBack, onDone, accent, l, locale }: { catalog: Catalog; busy?: boolean; onBack: () => void; onDone: (text: string) => void; accent: string; l: (x?: Record<string, string | undefined>) => string; locale: string }) {
  const { t } = useT()
  const [type, setType] = useState<string | null>(null)
  const [guests, setGuests] = useState('')
  const [date, setDate] = useState('')
  const [food, setFood] = useState<string[]>([])
  const [extra, setExtra] = useState('')
  const types = catalog.eventTypes.map((e) => l(e.name)).filter(Boolean)
  const foods = catalog.fnbCategories.map((c) => l(c.name)).filter(Boolean).slice(0, 10)
  const compose = () => {
    const bg = locale === 'bg'
    const parts = [
      type ? (bg ? `${type}` : `A ${type.toLowerCase()}`) : bg ? 'Събитие' : 'An event',
      guests ? (bg ? `за ${guests} души` : `for ${guests} people`) : '',
      date ? (bg ? `на ${date}` : `on ${date}`) : '',
    ].filter(Boolean)
    let out = parts.join(' ') + '.'
    if (food.length) out += bg ? ` Искаме: ${food.join(', ')}.` : ` We would like: ${food.join(', ')}.`
    if (extra.trim()) out += ` ${extra.trim()}`
    return out
  }
  const chip = (on: boolean) => `pill ${on ? 'pill-on' : ''}`
  return (
    <div className="panel p-5 sm:p-6 space-y-5">
      <div>
        <div className="text-sm font-medium mb-2">{t('qWhat')}</div>
        <div className="flex flex-wrap gap-2">
          {types.map((x) => <button key={x} className={chip(type === x)} aria-pressed={type === x} onClick={() => setType(type === x ? null : x)}>{x}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">{t('qGuests')}<input className="field mt-1" inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
        <label className="text-sm font-medium">{t('qWhen')}<input className="field mt-1" type="date" min={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {foods.length > 0 && (
        <div>
          <div className="text-sm font-medium mb-2">{t('qFood')}</div>
          <div className="flex flex-wrap gap-2">
            {foods.map((x) => { const on = food.includes(x); return <button key={x} className={chip(on)} aria-pressed={on} onClick={() => setFood(on ? food.filter((y) => y !== x) : [...food, x])}>{x}</button> })}
          </div>
        </div>
      )}
      <label className="block text-sm font-medium">{t('qExtra')}<input className="field mt-1" placeholder={t('qExtraPh')} value={extra} onChange={(e) => setExtra(e.target.value)} /></label>
      <div className="flex justify-between">
        <button className="btn btn-ghost" onClick={onBack}>← {t('back')}</button>
        <button className="btn btn-primary" style={{ background: accent }} disabled={busy || (!type && !guests)} onClick={() => onDone(compose())}>{busy ? t('thinking') : t('qDone')} →</button>
      </div>
    </div>
  )
}

// ─────────────────────────────── Space carousel ───────────────────────────────

function Photos({ images, alt }: { images: string[]; alt: string }) {
  const [i, setI] = useState(0)
  const pics = images.length ? images.slice(0, 4) : []
  if (!pics.length) return <div className="aspect-[4/3] bg-cream rounded-t-[13px]" />
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-t-[13px] bg-cream group">
      <img src={pics[i]} alt={alt} className="h-full w-full object-cover transition-opacity duration-300" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
      {pics.length > 1 && (
        <div className="absolute bottom-2 inset-x-0 flex justify-center gap-1.5">
          {pics.map((_, j) => (
            <button key={j} aria-label={`Photo ${j + 1}`} onClick={() => setI(j)} className={`h-1.5 rounded-full transition-all ${j === i ? 'w-5 bg-white' : 'w-1.5 bg-white/60'}`} />
          ))}
        </div>
      )}
      {pics.length > 1 && (
        <>
          <button aria-label="Previous" onClick={() => setI((i - 1 + pics.length) % pics.length)} className="absolute left-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-white/80 opacity-0 group-hover:opacity-100 transition">‹</button>
          <button aria-label="Next" onClick={() => setI((i + 1) % pics.length)} className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-white/80 opacity-0 group-hover:opacity-100 transition">›</button>
        </>
      )}
    </div>
  )
}

export function SpaceCarousel({ catalog, flow, act, busy, why }: StepProps & { why?: Record<string, string> }) {
  const { t, l, locale } = useT()
  const cands: SpaceCandidate[] = flow.candidates ?? []
  return (
    <div className="scroll-x -mx-4 px-4 flex gap-4 overflow-x-auto pb-2 fade-in">
      {cands.map((c) => {
        const sp = catalog.spaces.find((s) => s.id === c.spaceId)
        if (!sp) return null
        const setupName = l(catalog.setupStyles.find((s) => s.id === c.setupStyleId)?.name)
        const chosen = flow.selection.spaceId === sp.id
        return (
          <article key={sp.id} className={`card shrink-0 w-[82%] sm:w-[300px] flex flex-col overflow-hidden ${chosen ? 'outline outline-[3px] outline-accent outline-offset-0' : ''}`}>
            <Photos images={sp.images} alt={l(sp.name)} />
            <div className={`px-4 py-2.5 text-[15px] ${chosen ? 'bg-blush' : 'border-b border-line'}`}>
              <b className="font-bold">{l(sp.name)}</b> · {t('upTo')} {c.capacity}
              {!c.fits && <span className="chip !bg-warn-soft !text-warn ml-2">{t('notAvailable')}</span>}
            </div>
            <div className="p-4 flex flex-col gap-2 flex-1">
              {setupName && <p className="text-[13px] text-soft">{setupName}</p>}
              {why?.[sp.id] && <p className="text-[17px] font-display italic text-ink leading-snug">“{why[sp.id]}”</p>}
              {sp.features?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {sp.features.slice(0, 4).map((f, i) => <span key={i} className="chip !text-xs">{l(f)}</span>)}
                </div>
              )}
              <ul className="text-sm space-y-1">
                {c.reasons.slice(0, 3).map((r, i) => (
                  <li key={i} className="flex gap-2"><span className="text-ok">✓</span>{l(r)}</li>
                ))}
                {c.problems.slice(0, 2).map((r, i) => (
                  <li key={`p${i}`} className="flex gap-2 text-warn"><span>!</span>{l(r)}</li>
                ))}
              </ul>
              {sp.floorPlanUrl && <a className="text-sm text-accent-deep underline self-start" href={sp.floorPlanUrl} target="_blank" rel="noreferrer">{t('floorPlan')}</a>}
              <div className="mt-auto pt-3 flex items-center justify-between">
                <span className="text-[13px] text-soft whitespace-nowrap">{t('from_')} <span className="text-ink font-bold tabular-nums">{money(c.estimateGross, catalog.tenant.currency, locale)}</span></span>
                <button className={`btn ${chosen ? 'bg-blush' : 'btn-ghost'} !min-h-[40px] !py-1.5`} aria-pressed={chosen} disabled={busy} onClick={() => act({ type: 'choose_space', spaceId: sp.id })}>
                  {chosen ? t('chosen') : t('choose')}
                </button>
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}

// ─────────────────────────────── Setup ───────────────────────────────

export function SetupPicker({ catalog, flow, act, busy }: StepProps) {
  const { t, l } = useT()
  const sp = catalog.spaces.find((s) => s.id === flow.selection.spaceId)
  if (!sp) return null
  return (
    <div className="fade-in">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {sp.setups.map((x) => {
          const st = catalog.setupStyles.find((s) => s.id === x.setupStyleId)
          const on = flow.selection.setupStyleId === x.setupStyleId
          const tooSmall = x.capacity < flow.selection.guests
          const tooFew = !!x.minGuests && flow.selection.guests < x.minGuests
          return (
            <button
              key={x.setupStyleId}
              disabled={busy}
              onClick={() => act({ type: 'choose_setup', setupStyleId: x.setupStyleId })}
              className={`card overflow-hidden text-left transition ${on ? 'outline outline-[3px] outline-accent' : 'hover:border-ink'} ${tooSmall || tooFew ? 'opacity-60' : ''}`}
            >
              {x.imageUrl ? <img src={x.imageUrl} alt="" className="aspect-[4/3] w-full object-cover bg-cream" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} /> : <div className="aspect-[4/3] bg-cream" />}
              <div className={`p-3 ${on ? 'bg-blush' : ''}`}>
                <div className="font-bold">{l(st?.name)}</div>
                <div className={`text-sm ${tooSmall || tooFew ? 'text-bad' : 'text-soft'}`}>{x.minGuests ? `${x.minGuests >= x.capacity ? x.capacity : `${x.minGuests}–${x.capacity}`} ${t('forGuests')}` : `${t('upTo')} ${x.capacity}`}</div>
                {st?.description && l(st.description) && <div className="text-[13px] text-soft mt-1 leading-snug">{l(st.description)}</div>}
                {x.note && l(x.note) && <div className="text-[13px] text-ink mt-1 leading-snug">{l(x.note)}</div>}
              </div>
            </button>
          )
        })}
      </div>
      <div className="flex justify-end mt-4">
        <button className="btn btn-primary" disabled={busy || !flow.selection.setupStyleId} onClick={() => act({ type: 'continue' })}>{t('continue')} →</button>
      </div>
    </div>
  )
}

// ─────────────────────────────── F&B ───────────────────────────────

function Qty({ value, onChange, min = 0 }: { value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <div className="inline-flex items-center rounded-full border border-line bg-white">
      <button aria-label="−" className="h-8 w-8 rounded-full hover:bg-cream" onClick={() => onChange(Math.max(0, value - 1))}>−</button>
      <input
        className="w-12 text-center outline-none bg-transparent tabular-nums"
        inputMode="numeric"
        value={value || ''}
        placeholder="0"
        onChange={(e) => onChange(Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0))}
      />
      <button aria-label="+" className="h-8 w-8 rounded-full hover:bg-cream" onClick={() => onChange(value === 0 && min ? min : value + 1)}>+</button>
    </div>
  )
}

function MenuCard({ menu, cat, flow, act, catalog }: { menu: PresetMenu; cat: FnbCategory; flow: FlowState; act: Act; catalog: Catalog }) {
  const { t, l, locale } = useT()
  const sel = flow.selection.menus?.find((m) => m.menuId === menu.id)
  const byDish = cat.presentation === 'build_your_own' && menu.courses.some((c) => c.dishes.some((d) => d.price))
  const [dishes, setDishes] = useState<Record<string, Id>>(() => {
    const o: Record<string, Id> = {}
    for (const c of menu.courses) {
      const pick = c.dishes.find((d) => sel?.dishIds?.includes(d.id))
      if (pick) o[c.id] = pick.id
    }
    return o
  })
  const qty = sel?.qty ?? 0
  const inPkg = !!flow.selection.packageId && !!catalog.packages?.find((p) => p.id === flow.selection.packageId)?.menuIds.includes(menu.id)
  const unit = byDish
    ? menu.courses.reduce((s, c) => s + (c.dishes.find((d) => d.id === dishes[c.id])?.price ? gross(c.dishes.find((d) => d.id === dishes[c.id])!.price!) : 0), 0)
    : gross(menu.price)
  const update = (q: number, d = dishes) => act({ type: 'set_menu', menuId: menu.id, qty: q, dishIds: byDish ? Object.values(d) : undefined })
  return (
    <div className={`rounded-[14px] border bg-white p-4 ${qty ? 'border-line outline outline-[3px] outline-accent' : 'border-line'}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-medium">{l(menu.name)} {menu.promoLabel && <span className="chip ml-1">{l(menu.promoLabel)}</span>}</div>
          {l(menu.description) && <p className="text-sm text-soft mt-1 whitespace-pre-line line-clamp-4">{l(menu.description)}</p>}
          {menu.includes.length > 0 && (
            <p className="text-sm text-soft mt-1">{menu.includes.map((i) => `${i.qty}× ${l(catalog.fnbItems.find((x) => x.id === i.itemId)?.name)}`).join(', ')}</p>
          )}
        </div>
        <div className="text-right shrink-0">
          {inPkg ? <span className="chip !bg-ok-soft !text-ok">{t('inPackage')}</span> : (
            <>
              {unit > 0 && <div className="font-medium tabular-nums">{money(unit, catalog.tenant.currency, locale)}</div>}
              <div className="text-xs text-soft">{menu.pricing === 'per_person' ? t('perPerson') : t('perPack')}</div>
            </>
          )}
        </div>
      </div>
      {byDish && (
        <div className="mt-3 space-y-3">
          <div className="eyebrow text-soft">{t('dishPick')}</div>
          {menu.courses.map((c) => (
            <div key={c.id}>
              <div className="text-sm font-medium mb-1">{l(c.name)}</div>
              <div className="flex flex-wrap gap-2">
                {c.dishes.map((d) => {
                  const on = dishes[c.id] === d.id
                  return (
                    <button
                      key={d.id}
                      onClick={() => {
                        const next = { ...dishes, [c.id]: d.id }
                        setDishes(next)
                        if (qty) update(qty, next)
                      }}
                      className={`text-left text-sm rounded-[10px] border-2 px-3 py-2 max-w-full ${on ? 'border-ink bg-blush' : 'border-line hover:border-ink'}`}
                    >
                      {l(d.name)}
                      {d.dietary.length > 0 && <span className="ml-1 text-ok text-xs">{d.dietary.join(' · ')}</span>}
                      {d.price && <span className="ml-2 text-soft tabular-nums">{money(gross(d.price), catalog.tenant.currency, locale)}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center justify-between">
        <span className="text-sm text-soft">{menu.pricing === 'per_person' ? t('servings') : ''}{menu.minPeople ? ` · ${t('min')} ${menu.minPeople}` : ''}</span>
        {qty ? (
          <Qty value={qty} onChange={(n) => update(n)} />
        ) : (
          <button
            className="btn btn-ghost !py-1.5"
            onClick={() => update(menu.pricing === 'per_person' ? Math.max(flow.selection.guests, menu.minPeople ?? 0) : 1)}
          >
            {t('add')}
          </button>
        )}
      </div>
    </div>
  )
}


/** Upselling: what fits this event, with the price for the whole group and one tap to add. */
function Suggested({ catalog, flow, act, busy, list: all }: StepProps & { list: Suggestion[] }) {
  const { t, l, locale } = useT()
  // The venue's own recommendations are shown just below; don't suggest the same thing twice.
  const sel = selectionOf(flow)
  const venueRecs = new Set(
    suggestionsFor(catalog, { date: sel.date, startTime: sel.startTime, endTime: sel.endTime, guests: sel.guests, spaceId: sel.spaceId, eventTypeId: sel.eventTypeId, today: sel.today }, { extraIds: [], menuIds: [], packageId: sel.packageId }).flatMap((r) => [...r.extraIds, ...r.menuIds]),
  )
  const list = all.filter((x) => !venueRecs.has(x.id))
  if (!list.length) return null
  const info = (x: Suggestion) => {
    if (x.kind === 'menu') {
      const m = catalog.presetMenus.find((y) => y.id === x.id)!
      return { name: l(m.name), total: gross(m.price) * x.qty, qtyLabel: `${x.qty} × ${money(gross(m.price), catalog.tenant.currency, locale)}`, add: () => act({ type: 'set_menu', menuId: m.id, qty: x.qty }) }
    }
    if (x.kind === 'item') {
      const it = catalog.fnbItems.find((y) => y.id === x.id)!
      return { name: l(it.name), total: gross(it.price) * x.qty, qtyLabel: `${x.qty} × ${money(gross(it.price), catalog.tenant.currency, locale)}`, add: () => act({ type: 'set_item', itemId: it.id, qty: x.qty }) }
    }
    const e = catalog.extras.find((y) => y.id === x.id)!
    const p = e.options[0]?.price ?? e.price
    return { name: l(e.name), total: gross(p), qtyLabel: '', add: () => act({ type: 'set_extra', extraId: e.id, qty: 1 }) }
  }
  const rows = list.map((x) => ({ x, ...info(x) }))
  return (
    <section className="rounded-[14px] border-2 border-ink bg-white p-5 space-y-3 fade-in">
      <div className="flex items-center justify-between gap-3">
        <div className="font-display text-lg">{t('suggestedForYou')}</div>
        {rows.length > 1 && <button className="btn btn-ghost !min-h-[36px] !py-1 text-sm" disabled={busy} onClick={async () => { for (const r of rows) await r.add() }}>{t('addAll')}</button>}
      </div>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.x.id} className="py-3 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-medium">{r.name}</div>
              <div className="text-sm text-soft">{l(r.x.reason)}</div>
            </div>
            <div className="text-right shrink-0">
              <div className="tabular-nums font-medium">{money(r.total, catalog.tenant.currency, locale)}</div>
              {r.qtyLabel && <div className="text-xs text-soft tabular-nums">{r.qtyLabel}</div>}
            </div>
            <button className="btn !min-h-[40px] !py-1.5 bg-blush" disabled={busy} onClick={r.add}>+ {t('add')}</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function FnbPicker({ catalog, flow, act, busy }: StepProps) {
  const { t, l, locale } = useT()
  const cats = (flow.fnbCategoryIds ?? []).map((id) => catalog.fnbCategories.find((c) => c.id === id)!).filter(Boolean)
  const wanted = new Set(flow.brief?.fnbCategoryIds ?? [])
  const [open, setOpen] = useState<Set<Id>>(() => new Set(cats.filter((c) => wanted.has(c.id)).map((c) => c.id).concat(cats.length && !wanted.size ? [cats[0].id] : [])))
  const toggle = (id: Id) => setOpen((o) => (o.has(id) ? new Set([...o].filter((x) => x !== id)) : new Set([...o, id])))
  const countIn = (id: Id) =>
    (flow.selection.items ?? []).filter((i) => catalog.fnbItems.find((x) => x.id === i.itemId)?.categoryId === id).length +
    (flow.selection.menus ?? []).filter((m) => catalog.presetMenus.find((x) => x.id === m.menuId)?.categoryId === id).length
  const pkgs = packagesNow(catalog, flow)
  return (
    <div className="space-y-3 fade-in">
      <Suggested catalog={catalog} flow={flow} act={act} busy={busy} list={fnbSuggestions(catalog, flow)} />
      <Recommendations catalog={catalog} flow={flow} act={act} busy={busy} only="fnb" />
      {pkgs.length > 0 && <PackagePicker catalog={catalog} flow={flow} act={act} busy={busy} packages={pkgs} />}
      {cats.map((cat) => {
        const items = catalog.fnbItems.filter((i) => i.categoryId === cat.id)
        const menus = catalog.presetMenus.filter((m) => m.categoryId === cat.id)
        const n = countIn(cat.id)
        return (
          <section key={cat.id} className="card overflow-hidden">
            <button className="w-full flex items-center justify-between px-5 py-4 text-left" onClick={() => toggle(cat.id)}>
              <span className="flex items-center gap-3">
                <CatIcon value={cat.icon} size={22} />
                <span>
                  <span className="font-display text-lg">{l(cat.name)}</span>
                  {cat.minQtyPerItem ? <span className="ml-2 text-xs text-soft">{t('min')} {cat.minQtyPerItem} / {t('each')}</span> : null}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {n > 0 && <span className="chip chip-selected">{n}</span>}
                <span className={`transition ${open.has(cat.id) ? 'rotate-180' : ''}`}>⌄</span>
              </span>
            </button>
            {open.has(cat.id) && (
              <div className="px-5 pb-5 space-y-3">
                {cat.note && l(cat.note) && <p className="text-sm text-soft bg-paper rounded-[10px] p-3">{l(cat.note)}</p>}
                {menus.map((m) => <MenuCard key={m.id} menu={m} cat={cat} flow={flow} act={act} catalog={catalog} />)}
                {items.length > 0 && (
                  <ul className="divide-y divide-line">
                    {items.map((it) => {
                      const q = flow.selection.items?.find((x) => x.itemId === it.id)?.qty ?? 0
                      const below = q > 0 && cat.minQtyPerItem && q < cat.minQtyPerItem
                      return (
                        <li key={it.id} className="py-3 flex items-center gap-3">
                          {it.imageUrl && <img src={it.imageUrl} alt="" className="h-12 w-12 rounded-[10px] object-cover" loading="lazy" />}
                          <div className="flex-1 min-w-0">
                            <div className="text-[15px]">{l(it.name)}{it.serving && <span className="text-soft"> · {it.serving}</span>}</div>
                            {it.unit === 'pack' && l(it.description) && <div className="text-[13px] text-soft">{l(it.description)}</div>}
                            <div className="text-sm text-soft tabular-nums">
                              {money(gross(it.price), catalog.tenant.currency, locale)} / {it.unit === 'portion' ? (locale === 'bg' ? 'порция' : 'portion') : it.unit === 'pack' ? (locale === 'bg' ? `пакет${it.portionQty ? ` от ${it.portionQty}` : ''}` : `pack${it.portionQty ? ` of ${it.portionQty}` : ''}`) : t('each')}
                              {it.dietary.length > 0 && <span className="ml-2 text-ok">{it.dietary.join(' · ')}</span>}
                            </div>
                            {below && <div className="text-xs text-bad">{t('min')} {cat.minQtyPerItem}</div>}
                          </div>
                          <Qty value={q} min={cat.minQtyPerItem} onChange={(n) => act({ type: 'set_item', itemId: it.id, qty: n })} />
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )}
          </section>
        )
      })}
      <div className="flex justify-end">
        <button className="btn btn-primary" disabled={busy} onClick={() => act({ type: 'continue' })}>{t('continue')} →</button>
      </div>
    </div>
  )
}

/** What the venue recommends for this booking (Rules & memory → recommendations). */
export function Recommendations({ catalog, flow, act, busy, only }: StepProps & { only: 'fnb' | 'extras' }) {
  const { t, l, locale } = useT()
  const sel = selectionOf(flow)
  const ctx = { date: sel.date, startTime: sel.startTime, endTime: sel.endTime, guests: sel.guests, spaceId: sel.spaceId, eventTypeId: sel.eventTypeId, today: sel.today }
  const allowed = new Set(extrasFor(catalog, sel.spaceId).map((x) => x.id))
  const space = catalog.spaces.find((x) => x.id === sel.spaceId)
  const recs = suggestionsFor(catalog, ctx, { extraIds: (sel.extras ?? []).filter((e) => e.qty > 0).map((e) => e.extraId), menuIds: (sel.menus ?? []).map((m) => m.menuId), packageId: sel.packageId })
    .map((r) => ({
      rule: r.rule,
      items:
        only === 'extras'
          ? r.extraIds.filter((id) => allowed.has(id)).map((id) => { const x = catalog.extras.find((e) => e.id === id)!; return { key: id, name: l(x.name), price: money(gross(x.options[0]?.price ?? x.price), catalog.tenant.currency, locale), add: () => act({ type: 'set_extra', extraId: id, qty: 1 }) } })
          : [
              ...r.packageIds.filter((id) => packagesNow(catalog, flow).some((p) => p.id === id)).map((id) => { const p = catalog.packages.find((x) => x.id === id)!; return { key: id, name: l(p.name), price: money(gross(p.price), catalog.tenant.currency, locale), add: () => act({ type: 'set_package', packageId: id }) } }),
              ...r.menuIds.filter((id) => !space || servesCategory(space, catalog.presetMenus.find((m) => m.id === id)!.categoryId)).map((id) => { const m = catalog.presetMenus.find((x) => x.id === id)!; return { key: id, name: l(m.name), price: money(gross(m.price), catalog.tenant.currency, locale), add: () => act({ type: 'set_menu', menuId: id, qty: m.pricing === 'per_person' ? flow.selection.guests : 1 }) } }),
            ],
    }))
    .filter((r) => r.items.length)
  if (!recs.length) return null
  return (
    <section className="card p-5 space-y-3">
      <div className="font-display text-lg">{t('recommended')}</div>
      {recs.map(({ rule, items }) => (
        <div key={rule.id}>
          {l(rule.statement) && <p className="text-sm text-soft mb-2">{l(rule.statement)}</p>}
          <div className="flex flex-wrap gap-2">
            {items.map((it) => (
              <button key={it.key} className="pill !text-[14px]" disabled={busy} onClick={it.add}>+ {it.name} · {it.price}</button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

function PackagePicker({ catalog, flow, act, busy, packages }: StepProps & { packages: Package[] }) {
  const { t, l, locale } = useT()
  const chosen = flow.selection.packageId
  const parts = (p: Package) => [
    ...p.menuIds.map((id) => l(catalog.presetMenus.find((m) => m.id === id)?.name)),
    ...p.items.map((x) => `${x.qtyPerGuest}× ${l(catalog.fnbItems.find((i) => i.id === x.itemId)?.name)}`),
    ...p.extraIds.map((id) => l(catalog.extras.find((e) => e.id === id)?.name)),
  ].filter(Boolean)
  return (
    <section className="card p-5 space-y-3">
      <div>
        <div className="font-display text-lg">{t('packages')}</div>
        <p className="text-sm text-soft">{t('packagesHint')}</p>
      </div>
      {packages.map((p) => {
        const on = chosen === p.id
        return (
          <div key={p.id} className={`rounded-[14px] border border-line bg-white p-4 ${on ? 'outline outline-[3px] outline-accent' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-medium">{l(p.name)}</div>
                {l(p.description) && <p className="text-sm text-soft mt-1">{l(p.description)}</p>}
                <ul className="text-sm mt-2 space-y-0.5">
                  {p.includesSpaceRent && <li className="flex gap-2"><span className="text-ok">✓</span>{t('hallIncluded')}</li>}
                  {parts(p).map((x, i) => <li key={i} className="flex gap-2"><span className="text-ok">✓</span>{x}</li>)}
                </ul>
              </div>
              <div className="text-right shrink-0">
                <div className="font-medium tabular-nums">{money(gross(p.price), catalog.tenant.currency, locale)}</div>
                {(() => { const save = packageSaving(catalog, flow, p.id); return save > 0 ? <div className="chip chip-ok mt-1">{t('saves')} {money(save, catalog.tenant.currency, locale)}</div> : null })()}
                <div className="text-xs text-soft">{p.pricing === 'per_person' ? t('perPerson') : t('perPkg')}</div>
                {(p.minGuests || p.maxGuests) && <div className="text-xs text-mute mt-1">{p.maxGuests ? `${p.minGuests ?? 1}–${p.maxGuests}` : `${p.minGuests}+`} {t('forGuests')}</div>}
              </div>
            </div>
            <div className="mt-3 flex justify-end">
              {on ? (
                <button className="btn btn-ghost !py-1.5" disabled={busy} onClick={() => act({ type: 'set_package', packageId: null })}>{t('removePackage')}</button>
              ) : (
                <button className="btn btn-ghost !py-1.5" disabled={busy} onClick={() => act({ type: 'set_package', packageId: p.id })}>{t('choosePackage')}</button>
              )}
            </div>
          </div>
        )
      })}
    </section>
  )
}

// ─────────────────────────────── Extras ───────────────────────────────

export function ExtrasPicker({ catalog, flow, act, busy }: StepProps) {
  const { t, l, locale } = useT()
  const list = extrasFor(catalog, flow.selection.spaceId)
  const space = catalog.spaces.find((s) => s.id === flow.selection.spaceId)
  const pkg = flow.selection.packageId ? catalog.packages?.find((p) => p.id === flow.selection.packageId) : undefined
  const cats = catalog.serviceCategories ?? []
  const sx = selectionOf(flow)
  const requiredHere = new Map(requiredExtras(catalog, { date: sx.date, startTime: sx.startTime, endTime: sx.endTime, guests: sx.guests, spaceId: sx.spaceId, eventTypeId: sx.eventTypeId, today: sx.today }).map((r) => [r.extraId, r]))
  const groups: { name?: string; items: Extra[] }[] = [
    ...cats.map((c) => ({ name: l(c.name), items: list.filter((x) => x.categoryId === c.id) })),
    { name: cats.length ? t('otherServices') : undefined, items: list.filter((x) => !x.categoryId || !cats.some((c) => c.id === x.categoryId)) },
  ].filter((g) => g.items.length)
  const row = (x: Extra) => {
    const sel = flow.selection.extras?.find((e) => e.extraId === x.id)
    const free = !!space && x.complimentaryInSpaceIds.includes(space.id)
    const inPkg = !free && !!pkg?.extraIds.includes(x.id)
    const required = requiredHere.get(x.id)
    const price = sel?.optionId ? x.options.find((o) => o.id === sel.optionId)?.price ?? x.price : x.options[0]?.price ?? x.price
    return (
      <li key={x.id} className="px-5 py-4 flex items-center gap-3">
        {x.imageUrl && <img src={x.imageUrl} alt="" className="h-12 w-12 rounded-[10px] object-cover" loading="lazy" />}
        <div className="flex-1">
          <div className="text-[15px]">{l(x.name)}</div>
          {x.description && l(x.description) && <div className="text-sm text-soft">{l(x.description)}</div>}
          {required && <div className="text-sm text-warn">{t('requiredByVenue')}: {required.qty} × · {l(required.rule.statement)}</div>}
          <div className="text-sm text-soft">{free ? <span className="text-ok">{t('included')}</span> : inPkg ? <span className="text-ok">{t('inPackage')}</span> : money(gross(price), catalog.tenant.currency, locale)}</div>
          {x.options.length > 1 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {x.options.map((o) => (
                <button key={o.id} onClick={() => act({ type: 'set_extra', extraId: x.id, qty: sel?.qty || 1, optionId: o.id })} className={`pill !text-[14px] !py-1 !px-3 ${sel?.optionId === o.id ? 'pill-on' : ''}`} aria-pressed={sel?.optionId === o.id}>
                  {l(o.name)} · {money(gross(o.price), catalog.tenant.currency, locale)}
                </button>
              ))}
            </div>
          )}
        </div>
        {x.maxQty > 1 ? (
          <Qty value={sel?.qty ?? 0} onChange={(n) => act({ type: 'set_extra', extraId: x.id, qty: Math.min(n, x.maxQty), optionId: sel?.optionId })} />
        ) : (
          <button className={`btn !min-h-[40px] !py-1.5 ${sel ? 'bg-blush' : 'btn-ghost'}`} aria-pressed={!!sel} onClick={() => act({ type: 'set_extra', extraId: x.id, qty: sel ? 0 : 1 })}>
            {sel ? '✓' : t('add')}
          </button>
        )}
      </li>
    )
  }
  return (
    <div className="fade-in space-y-3">
      <Suggested catalog={catalog} flow={flow} act={act} busy={busy} list={extraSuggestions(catalog, flow)} />
      <Recommendations catalog={catalog} flow={flow} act={act} busy={busy} only="extras" />
      {groups.map((g, gi) => (
        <section key={gi} className="card overflow-hidden">
          {g.name && <div className="px-5 pt-4 font-display text-lg">{g.name}</div>}
          <ul className="divide-y divide-line">{g.items.map(row)}</ul>
        </section>
      ))}
      {space?.overtime && (
        <ul className="card">
          <li className="px-5 py-4 flex items-center gap-3">
            <div className="flex-1">
              <div className="text-[15px]">{t('overtime')}</div>
              <div className="text-sm text-soft">{money(gross(space.overtime.feePerHour), catalog.tenant.currency, locale)} / h · max {space.overtime.maxHours}</div>
            </div>
            <Qty value={flow.selection.overtimeHours ?? 0} onChange={(n) => act({ type: 'set_overtime', hours: n })} />
          </li>
        </ul>
      )}
      <div className="flex justify-end mt-1">
        <button className="btn btn-primary" disabled={busy} onClick={() => act({ type: 'continue' })}>{t('continue')} →</button>
      </div>
    </div>
  )
}

// ─────────────────────────────── Rooms ───────────────────────────────

export function RoomsPicker({ catalog, flow, act, busy }: StepProps) {
  const { t, l, locale } = useT()
  const rooms = flow.selection.rooms ?? []
  const nightsDefault = rooms[0]?.nights ?? flow.linkOptions?.nights ?? 1
  const [nights, setNights] = useState(nightsDefault)
  // Follow the saved number of nights (e.g. after the page reloads or the venue changes it).
  useEffect(() => {
    if (rooms[0]?.nights) setNights(rooms[0].nights)
  }, [rooms[0]?.nights])
  const checkIn = flow.selection.date
  const checkOut = checkIn ? new Date(Date.parse(`${checkIn}T12:00:00Z`) + nights * 86400000).toISOString().slice(0, 10) : ''
  const fmt = (d: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(locale === 'bg' ? 'bg-BG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '')
  const amenities = (r: (typeof catalog.roomTypes)[number]) => l(r.amenities).split(/\n|,|·|;/).map((x) => x.trim()).filter(Boolean)
  const get = (id: Id, occ: 'single' | 'double') => rooms.find((r) => r.roomTypeId === id && r.occupancy === occ)
  const setRoom = (id: Id, occ: 'single' | 'double', n: number, breakfast?: boolean) => {
    const rest = rooms.filter((r) => !(r.roomTypeId === id && r.occupancy === occ))
    const cur = get(id, occ)
    act({ type: 'set_rooms', rooms: n > 0 ? [...rest, { roomTypeId: id, occupancy: occ, rooms: n, nights, breakfast: breakfast ?? cur?.breakfast ?? false }] : rest })
  }
  const setAllNights = (n: number) => {
    setNights(n)
    act({ type: 'set_rooms', rooms: rooms.map((r) => ({ ...r, nights: Math.max(1, n) })) })
  }
  return (
    <div className="fade-in space-y-3">
      <div className="card px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <span>
          <span className="font-medium">{t('nights')}</span>
          {checkIn && <span className="block text-sm text-soft">{t('checkIn')} {fmt(checkIn)} · {t('checkOut')} {fmt(checkOut)}</span>}
        </span>
        <Qty value={nights} min={1} onChange={(n) => setAllNights(Math.max(1, n))} />
      </div>
      {catalog.roomTypes.map((r) => (
        <div key={r.id} className="card overflow-hidden sm:flex">
          {r.images[0] && <img src={r.images[0]} alt="" className="sm:w-44 aspect-[4/3] sm:aspect-auto object-cover" loading="lazy" />}
          <div className="p-4 flex-1 space-y-3">
            <div>
              <div className="font-display text-lg">{l(r.name)}</div>
              {amenities(r).length > 0 && (
                <ul className="flex flex-wrap gap-1.5 mt-2">{amenities(r).slice(0, 8).map((a) => <li key={a} className="chip !text-[12.5px]">{a}</li>)}</ul>
              )}
            </div>
            {(['single', 'double'] as const).filter((occ) => (occ === 'single' ? r.priceSingle : r.priceDouble)?.amount > 0).map((occ) => {
              const cur = get(r.id, occ)
              const p = occ === 'single' ? r.priceSingle : r.priceDouble
              const rack = occ === 'single' ? r.rackSingle : r.rackDouble
              return (
                <div key={occ} className="flex items-center gap-3">
                  <div className="flex-1 text-sm">
                    {t(occ)} · <span className="tabular-nums">{money(gross(p), catalog.tenant.currency, locale)}</span>
                    {rack && <span className="ml-1 text-mute line-through tabular-nums">{money(gross(rack), catalog.tenant.currency, locale)}</span>}
                    {r.breakfastPerPerson && cur && (
                      <label className="ml-3 inline-flex items-center gap-1 text-soft">
                        <input type="checkbox" checked={!!cur.breakfast} onChange={(e) => setRoom(r.id, occ, cur.rooms, e.target.checked)} /> {t('breakfast')}
                      </label>
                    )}
                  </div>
                  <Qty value={cur?.rooms ?? 0} onChange={(n) => setRoom(r.id, occ, n)} />
                </div>
              )
            })}
          </div>
        </div>
      ))}
      <div className="flex justify-end gap-2">
        {!rooms.length && <button className="btn btn-ghost" disabled={busy} onClick={() => act({ type: 'continue' })}>{t('noThanks')}</button>}
        {rooms.length > 0 && <button className="btn btn-primary" disabled={busy} onClick={() => act({ type: 'continue' })}>{t('continue')} →</button>}
      </div>
    </div>
  )
}

// ─────────────────────────────── Review ───────────────────────────────

export function ReviewCard({ issues, onSubmit, busy, preview, catalog, submitLabel, beforeButton }: { issues: { code?: string; ref?: string; message: string }[]; onSubmit: (note: string, invoicing?: Record<string, string>) => void; busy?: boolean; preview?: boolean; catalog?: Catalog; submitLabel?: string; beforeButton?: React.ReactNode }) {
  const { t, l } = useT()
  // Venue-rule messages in the client's language.
  issues = issues.map((i) => {
    const r = i.code?.startsWith('rule_') ? catalog?.rules?.find((x) => x.id === i.ref) : undefined
    return r ? { ...i, message: l(r.statement) || i.message } : i
  })
  const [note, setNote] = useState('')
  const [inv, setInv] = useState<Record<string, string>>({})
  const [showInv, setShowInv] = useState(false)
  const blocked = issues.length > 0
  const invField = (k: string, label: string, span = false) => (
    <input className={`field ${span ? 'col-span-2' : ''}`} placeholder={label} value={inv[k] ?? ''} onChange={(e) => setInv({ ...inv, [k]: e.target.value })} />
  )
  return (
    <div className="card p-5 space-y-4 fade-in">
      {blocked && (
        <div className="rounded-xl bg-warn-soft text-warn p-3 text-sm">
          <div className="font-medium mb-1">{t('fixFirst')}</div>
          <ul className="list-disc ml-5">{issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
        </div>
      )}
      <textarea className="field min-h-24" placeholder={t('noteForTeam')} value={note} onChange={(e) => setNote(e.target.value)} />
      {!showInv ? (
        <button className="text-sm text-accent-deep" onClick={() => setShowInv(true)}>+ {t('needInvoice')}</button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {invField('legalName', t('legalName'), true)}
          {invField('companyId', t('companyId'))}
          {invField('vatNumber', t('vatNumber'))}
          {invField('address', t('invoiceAddress'), true)}
          {invField('email', t('invoiceEmail'), true)}
        </div>
      )}
      {preview && <p className="text-xs text-soft">{t('preview')}</p>}
      {beforeButton}
      <div className="flex justify-end">
        <button className="btn btn-primary" disabled={busy || blocked} onClick={() => onSubmit(note, showInv ? inv : undefined)}>{submitLabel ?? t('submit')} →</button>
      </div>
    </div>
  )
}

export function useStepOrder() {
  return useMemo(() => ['brief', 'basics', 'space', 'setup', 'fnb', 'extras', 'rooms', 'review'] as const, [])
}
