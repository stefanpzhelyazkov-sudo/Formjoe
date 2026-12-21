import { JoeAvatar, PoweredBy } from '../ui/brand'
import { catalogAt, siteOfSpace } from '@domain/sites.ts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { availableSteps, reduce, selectionOf, type FlowAction, type FlowState, type Step } from '@domain/flow.ts'
import { durationHours, priceSelection, type OfferLine, type Totals } from '@domain/pricing.ts'
import { split } from '@domain/money.ts'
import type { Catalog, Locale, Localized } from '@domain/types.ts'
import { tx } from '@domain/i18n.ts'
import { fn } from '../lib/api'
import { LocaleCtx, useT } from '../lib/i18n'
import { money, dateLabel } from '../lib/format'
import { BasicsCard, BriefCard, BriefHero, ExtrasPicker, FnbPicker, ReviewCard, RoomsPicker, SetupPicker, SpaceCarousel } from './steps'

interface Msg {
  role: 'client' | 'assistant' | 'staff' | 'system'
  content: string
  ui?: { step: Step; why?: Record<string, string> } | null
}
interface Quote {
  lines: OfferLine[]
  totals: Totals
  issues: { code: string; ref?: string; message: string }[]
}
interface Loaded {
  catalog: Catalog
  flow: FlowState
  messages: Msg[]
  status: string
  preview: boolean
  quote: Quote
  link?: { note?: string; expiresAt?: string; accepted?: boolean }
}

const STORAGE = (slug: string) => `formjoe:${slug}:token`
const store = {
  get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } },
}

/** /:slug — start (or resume) a public inquiry, then hand over to the token route. */
export function PublicStart() {
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const embed = params.get('embed') === '1'
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        if (embed) {
          const v = await fn<{ embedOrigins: string[] }>('public', `venue/${slug}`)
          const ref = document.referrer ? new URL(document.referrer).origin : ''
          if (v.embedOrigins.length && ref && !v.embedOrigins.includes(ref)) return setError('embed')
        }
        const existing = !params.get('new') && store.get(STORAGE(slug))
        const lang = params.get('lang') ?? (navigator.language?.startsWith('bg') ? 'bg' : 'en')
        type Started = { token?: string; error?: { code: string } }
        const start: Started | null = existing
          ? null
          : await fn<Started>('public', `venue/${slug}/start`, { body: { locale: lang, embed } }).catch((e): Started => ({ error: { code: (e as { status?: number }).status === 403 ? 'not_live' : 'error' } }))
        if (start?.error) return setError(start.error.code === 'not_live' ? 'notLive' : 'notFound')
        const token = existing || start!.token!
        store.set(STORAGE(slug), token)
        if (!cancelled) nav(`/${slug}/i/${token}${embed ? '?embed=1' : ''}`, { replace: true })
      } catch {
        if (!cancelled) setError('notFound')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [slug, embed, nav, params])
  return (
    <Centered>
      {error ? (
        <div className="text-center space-y-1">
          <p>{error === 'embed' ? 'This booking flow cannot be embedded on this site.' : error === 'notLive' ? 'This venue is not taking requests online yet.' : 'This venue was not found.'}</p>
          <p>{error === 'embed' ? 'Този формуляр не може да бъде вграден тук.' : error === 'notLive' ? 'Това място все още не приема запитвания онлайн.' : 'Мястото не е намерено.'}</p>
        </div>
      ) : <Dots />}
    </Centered>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="min-h-full grid place-items-center p-8 text-soft">{children}</div>
}
function Dots() {
  return (
    <span className="inline-flex gap-1">
      {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 rounded-full bg-mute animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />)}
    </span>
  )
}

export function ClientFlow() {
  const { slug = '', token = '' } = useParams()
  const [params] = useSearchParams()
  const embed = params.get('embed') === '1'
  const [data, setData] = useState<Loaded | null>(null)
  const [missing, setMissing] = useState<false | 'missing' | 'expired' | 'inactive'>(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Localized | null>(null)
  const [locale, setLocale] = useState<Locale>('en')
  const bottom = useRef<HTMLDivElement>(null)
  const active = useRef<HTMLDivElement>(null)
  const seq = useRef(0)
  const latest = useRef<Loaded | null>(null)
  useEffect(() => {
    latest.current = data
  }, [data])

  useEffect(() => {
    fn<Loaded>('public', `inquiry/${token}`)
      .then((d) => {
        setData(d)
        setLocale(d.flow.locale)
        store.set(STORAGE(slug), token)
      })
      .catch((e) => {
        const code = (e as { data?: { error?: { code?: string } } }).data?.error?.code
        setMissing(code === 'link_expired' ? 'expired' : code?.startsWith('link_') ? 'inactive' : 'missing')
      })
  }, [token, slug])

  // Embedded: tell the parent page our height.
  useEffect(() => {
    if (!embed) return
    const ro = new ResizeObserver(() => window.parent?.postMessage({ type: 'formjoe:height', height: document.documentElement.scrollHeight }, '*'))
    ro.observe(document.body)
    return () => ro.disconnect()
  }, [embed])

  // Follow the conversation as it grows, but open the page at the top (the headline) on first load.
  const seen = useRef(false)
  useEffect(() => {
    if (!data) return
    if (!seen.current) {
      seen.current = true
      if (data.flow.step !== 'brief' && data.messages.length > 2) setTimeout(() => active.current?.scrollIntoView({ block: 'start' }), 60)
      return
    }
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [data?.messages.length, data?.flow.step])

  const send = useCallback(
    async (payload: { action?: FlowAction; message?: string }) => {
      // Always start from the newest state, so several quick taps build on each other.
      const data = latest.current
      if (!data) return
      setError(null)
      // Optimistic: run the same reducer + pricing locally so the UI responds instantly.
      if (payload.action) {
        const here = catalogAt(data.catalog, siteOfSpace(data.catalog, data.flow.selection.spaceId))
        const r = reduce(here, data.flow, payload.action)
        if (r.error) return setError(r.error)
        const q = priceSelection(data.catalog, selectionOf(r.state))
        const next = { ...data, flow: r.state, quote: { lines: q.lines, totals: q.totals, issues: q.issues } }
        latest.current = next
        setData(next)
      } else if (payload.message) {
        const next = { ...data, messages: [...data.messages, { role: 'client' as const, content: payload.message }] }
        latest.current = next
        setData(next)
      }
      const stepChanges = !!payload.message || ['set_basics', 'choose_space', 'continue', 'goto', 'choose_setup'].includes(payload.action?.type ?? '')
      if (stepChanges) setBusy(true)
      // Quick taps (e.g. + + + on rooms) send several requests; only the latest answer may set the state,
      // otherwise an older reply arriving late would undo the newer taps.
      const mine = ++seq.current
      try {
        const res = await fn<{ messages?: Msg[]; flow: FlowState; quote: Quote; status: string; error?: Localized }>('public', `inquiry/${token}/turn`, { body: payload })
        setData((d) => {
          if (!d) return d
          const base = payload.message ? d.messages.slice(0, -1) : d.messages
          const messages = [...base, ...(res.messages ?? [])]
          if (mine !== seq.current) return { ...d, messages }
          return { ...d, flow: res.flow, quote: res.quote, status: res.status, messages }
        })
        if (res.error) setError(res.error)
      } catch {
        setError({ en: 'Connection problem — please try again.', bg: 'Проблем с връзката — опитайте отново.' })
      } finally {
        setBusy(false)
      }
    },
    [token],
  )

  const act = useCallback((a: FlowAction) => send({ action: a }), [send])

  const submit = async (note: string, invoicing?: Record<string, string>) => {
    if (!data) return
    setBusy(true)
    try {
      const r = await fn<{ status: string; error?: { message: string } }>('public', `inquiry/${token}/submit`, { body: { note, invoicing } })
      if (r.error) throw new Error(r.error.message)
      const fresh = await fn<Loaded>('public', `inquiry/${token}`)
      setData(fresh)
    } catch (e) {
      setError({ en: (e as Error).message, bg: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const switchLocale = (l: Locale) => {
    setLocale(l)
    if (data) send({ action: { type: 'set_locale', locale: l } })
  }

  if (missing) {
    const bg = (navigator.language ?? '').startsWith('bg')
    const msg = missing === 'expired' ? (bg ? 'Този линк е изтекъл. Свържете се с мястото за нов.' : 'This link has expired. Please contact the venue for a new one.') : missing === 'inactive' ? (bg ? 'Този линк вече не е активен. Свържете се с мястото.' : 'This link is no longer active. Please contact the venue.') : bg ? 'Този линк не е валиден.' : 'This link is not valid.'
    return <Centered>{msg}</Centered>
  }
  if (!data) return <Centered><Dots /></Centered>

  const { flow, quote } = data
  // Prices and items as sold at the chosen hall's site.
  const catalog = catalogAt(data.catalog, siteOfSpace(data.catalog, flow.selection.spaceId))
  const lastWhy = [...data.messages].reverse().find((m) => m.ui?.step === 'space')?.ui?.why
  const step = flow.step
  // The opening greeting follows the language switch until the client has written anything.
  const visible = sameGreeting(
    data.messages.filter((m) => m.role === 'client' || m.role === 'assistant'),
    catalog.tenant.name,
    flow.contact?.firstName,
    locale,
  )
  const locked = ['submitted', 'confirmed', 'payment_pending', 'declined'].includes(data.status)

  return (
    <LocaleCtx.Provider value={locale}>
      <div className={`min-h-full ${embed ? '' : 'pb-28 lg:pb-10'}`}>
        <Header catalog={catalog} locale={locale} onLocale={switchLocale} preview={data.preview} />
        <main className={`mx-auto max-w-6xl px-4 ${step === 'brief' ? '' : 'lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10'}`}>
          <section className={`max-w-2xl w-full mx-auto ${step === 'brief' ? '' : 'lg:mx-0'} pt-6 space-y-5`}>
            {catalog.tenant.branding.heroImageUrl && step === 'brief' && !visible.some((m) => m.role === 'client') && (
              <img src={catalog.tenant.branding.heroImageUrl} alt="" className="w-full aspect-[16/7] object-cover rounded-3xl fade-in" />
            )}
            {step === 'brief' && !visible.some((m) => m.role === 'client') && <BriefHero catalog={catalog} />}
            {data.link?.note && (
              <div className="card p-4 bg-cream/60 fade-in">
                <div className="text-xs uppercase tracking-wide text-mute mb-1">{tx({ en: 'A message from', bg: 'Съобщение от' }, locale)} {catalog.tenant.name}</div>
                <p className="text-[15px] whitespace-pre-wrap">{data.link.note}</p>
              </div>
            )}
            {visible.map((m, i) => <Bubble key={i} msg={m} accent={catalog.tenant.branding.accentColor} venue={catalog.tenant.name} logo={catalog.tenant.branding.logoUrl} first={i === 0 || visible[i - 1].role !== 'assistant'} />)}
            {busy && <div className="text-soft pl-1"><Dots /></div>}
            {error && <div className="rounded-xl bg-bad-soft text-bad px-4 py-3 text-sm fade-in">{tx(error, locale)}</div>}

            {!locked && (
              <div className="pt-1 scroll-mt-20" ref={active}>
                {step === 'basics' && <BasicsCard catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'brief' && <BriefCard catalog={catalog} flow={flow} busy={busy} onSend={(text) => send({ message: text })} />}
                {step === 'space' && <SpaceCarousel catalog={catalog} flow={flow} act={act} busy={busy} why={lastWhy} />}
                {step === 'setup' && <SetupPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'fnb' && <FnbPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'extras' && <ExtrasPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'rooms' && <RoomsPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'review' && <AnythingElse catalog={catalog} flow={flow} quote={quote} act={act} preview={data.preview} />}
                {step === 'review' && <ReviewCard issues={quote.issues} busy={busy} preview={data.preview} onSubmit={submit} catalog={data.catalog} />}
              </div>
            )}
            {locked && <Submitted slug={slug} token={token} />}
            {!locked && !['basics', 'brief'].includes(step) && <Composer busy={busy} onSend={(m) => send({ message: m })} />}
            <StepNav flow={flow} act={act} locked={locked} />
            {!embed && <div className="pt-6 pb-2 text-center"><PoweredBy /></div>}
            <div ref={bottom} />
          </section>
          <aside className={step === 'brief' ? 'hidden' : 'hidden lg:block pt-6'}>
            <div className="sticky top-20">
              <Summary catalog={catalog} flow={flow} quote={quote} act={locked ? undefined : act} />
            </div>
          </aside>
        </main>
        {!embed && step !== 'brief' && <MobileTotal catalog={catalog} flow={flow} quote={quote} act={locked ? undefined : act} />}
      </div>
    </LocaleCtx.Provider>
  )
}

function Header({ catalog, locale, onLocale, preview }: { catalog: Catalog; locale: Locale; onLocale: (l: Locale) => void; preview: boolean }) {
  const { t } = useT()
  return (
    <header className="border-b border-line bg-paper/90 backdrop-blur sticky top-0 z-10">
      <div className="mx-auto max-w-6xl px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {catalog.tenant.branding.logoUrl ? <img src={catalog.tenant.branding.logoUrl} alt={catalog.tenant.name} className="h-7" /> : <span className="font-bold text-[17px]">{catalog.tenant.name}</span>}
          {preview && <span className="chip !bg-warn-soft !text-warn">{t('preview')}</span>}
        </div>
        <div className="flex items-center gap-1 text-sm font-semibold" role="group" aria-label="Language">
          {(['en', 'bg'] as const).filter((l) => catalog.tenant.locales.includes(l)).map((l, i) => (
            <span key={l} className="flex items-center gap-1">
              {i > 0 && <span className="text-line" aria-hidden>|</span>}
              <button onClick={() => onLocale(l)} aria-pressed={locale === l} className={`px-1.5 py-1 rounded ${locale === l ? 'text-ink underline underline-offset-4 decoration-2' : 'text-soft hover:text-ink'}`}>{l === 'bg' ? 'БГ' : 'EN'}</button>
            </span>
          ))}
        </div>
      </div>
    </header>
  )
}

function Bubble({ msg, accent, first }: { msg: Msg; accent?: string; venue: string; logo?: string; first: boolean }) {
  if (msg.role === 'client')
    return (
      <div className="flex justify-end fade-in">
        <div className="max-w-[min(85%,420px)] rounded-[14px] rounded-tr-[4px] bg-ink text-paper px-4 py-2.5 text-[15px] leading-[22px] whitespace-pre-wrap">{msg.content}</div>
      </div>
    )
  // Joe speaks in Literata on a white bubble; his avatar is the bubble mark on a jet tile.
  // A venue's own accent colour replaces azure in the mark.
  return (
    <div className="flex items-start gap-3 fade-in max-w-[95%]">
      <span className={first ? 'mt-0.5' : 'mt-0.5 invisible'}><JoeAvatar color={accent} /></span>
      <p className="rounded-[14px] rounded-tl-[4px] border border-line bg-white px-4 py-3 font-display font-normal text-[17px] leading-[26px] text-ink">{msg.content}</p>
    </div>
  )
}

function Composer({ onSend, busy }: { onSend: (m: string) => void; busy: boolean }) {
  const { t } = useT()
  const [v, setV] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (v.trim()) {
          onSend(v.trim())
          setV('')
        }
      }}
      className="flex items-center gap-2 rounded-full border border-line bg-white pl-5 pr-1.5 py-1.5 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent-soft"
    >
      <input className="flex-1 outline-none bg-transparent text-[15px] py-1" placeholder={t('composer')} value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn btn-primary !rounded-full !min-h-[40px] !px-5 !py-1.5" disabled={busy || !v.trim()} aria-label={t('send')}>{t('send')}</button>
    </form>
  )
}

const NAV: Step[] = ['basics', 'space', 'setup', 'fnb', 'extras', 'rooms', 'review']
function StepNav({ flow, act, locked }: { flow: FlowState; act: (a: FlowAction) => void; locked: boolean }) {
  const { locale } = useT()
  const names: Record<string, [string, string]> = {
    basics: ['Details', 'Детайли'], space: ['Venue', 'Зала'], setup: ['Setup', 'Подредба'], fnb: ['Food & drinks', 'Храна'], extras: ['Services', 'Услуги'], rooms: ['Accommodation', 'Настаняване'], review: ['Review', 'Преглед'],
  }
  if (locked || flow.step === 'basics' || flow.step === 'brief') return null
  return (
    <nav className="flex flex-wrap gap-2 pt-2" aria-label="Steps">
      {NAV.map((s) => (
        <button key={s} onClick={() => act({ type: 'goto', step: s })} className={`tab ${flow.step === s ? 'tab-on' : 'hover:border-ink'}`}>
          {names[s][locale === 'bg' ? 1 : 0]}
        </button>
      ))}
    </nav>
  )
}

/** The offer so far, grouped like the offer document, with a way back to each part. */
function Summary({ catalog, flow, quote, act }: { catalog: Catalog; flow: FlowState; quote: Quote; act?: (a: FlowAction) => void }) {
  const { t, l, locale } = useT()
  const s = flow.selection
  const avail = availableSteps(catalog, flow)
  const space = catalog.spaces.find((x) => x.id === s.spaceId)
  const setup = space?.setups.find((x) => x.setupStyleId === s.setupStyleId)
  const setupName = catalog.setupStyles.find((x) => x.id === s.setupStyleId)?.name
  const cur = catalog.tenant.currency
  const go = (step: Step) => act && avail.includes(step) && flow.step !== step ? () => act({ type: 'goto', step }) : undefined
  const Head = ({ label, step }: { label: string; step?: Step }) => {
    const onClick = step ? go(step) : undefined
    return (
      <div className="flex items-center justify-between mb-1">
        <span className="eyebrow !text-[11px] text-soft">{label}</span>
        {onClick && <button className="text-[13px] underline text-soft hover:text-ink" onClick={onClick}>{t('edit')}</button>}
      </div>
    )
  }
  const lines = (sec: string) => quote.lines.filter((x) => x.section === sec)
  const Lines = ({ sec }: { sec: string }) => (
    <>
      {lines(sec).map((x, i) => (
        <div key={i} className="flex justify-between gap-3 py-0.5">
          <span className="min-w-0">{x.qty > 1 ? `${x.qty}× ` : ''}{l(x.label)}</span>
          <span className="tabular-nums shrink-0">{x.complimentary ? t('included') : money(x.gross, cur, locale)}</span>
        </div>
      ))}
    </>
  )
  const Empty = ({ label, step }: { label: string; step: Step }) => {
    const onClick = go(step)
    return (
      <div className="flex items-center justify-between gap-3 py-0.5 text-soft">
        <span>{label}</span>
        {onClick && <button className="pill !text-[13px] !py-0.5 !px-3" onClick={onClick}>+ {t('addSome')}</button>}
      </div>
    )
  }
  const hourly = space?.pricing.mode === 'hourly' ? space.pricing.hourly : undefined
  const hours = s.startTime && s.endTime ? durationHours(s.startTime, s.endTime) : 0
  return (
    <div className="card p-5">
      <div className="eyebrow text-soft">{t('yourEvent')}</div>
      <div className="mt-3 space-y-4 text-sm">
        <div>
          <Head label={t('sections_details')} step="basics" />
          {s.date ? (
            <div>{dateLabel(s.date, locale)} · {s.startTime}–{s.endTime}<br />{s.guests} {t('guests').toLowerCase()}{setupName ? ` · ${l(setupName)}` : ''}</div>
          ) : <div className="text-soft">—</div>}
        </div>

        <div>
          <Head label={t('sections_space')} step="space" />
          {space ? (
            <div className="rounded-[10px] border border-line overflow-hidden">
              {space.images[0] && <img src={space.images[0]} alt="" className="w-full aspect-[16/9] object-cover" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none' }} />}
              <div className="p-3 space-y-1">
                <div className="font-display text-[18px] leading-tight">{l(space.name)}</div>
                <div className="text-soft text-[13px]">{[space.areaSqm ? `${space.areaSqm} m²` : '', setup && setupName ? `${l(setupName)} ${t('upTo')} ${setup.capacity}` : `${t('upTo')} ${space.capacity}`].filter(Boolean).join(' · ')}</div>
                {space.features.length > 0 && <div className="text-[13px] text-soft">{space.features.slice(0, 4).map((f) => l(f)).filter(Boolean).join(' · ')}</div>}
                {hourly && hours > 0 && hourly.amount > 0 && <div className="text-[13px]">{t('hireWorkedOut')}: {money(split(hourly).gross, cur, locale)} × {hours} h</div>}
                <div className="pt-1"><Lines sec="space" /></div>
              </div>
            </div>
          ) : <div className="text-soft">—</div>}
        </div>

        {lines('package').length > 0 && (
          <div>
            <Head label={t('sections_package')} step="fnb" />
            <Lines sec="package" />
          </div>
        )}

        {avail.includes('fnb') && (
          <div>
            <Head label={t('sections_fnb')} step={lines('fnb').length ? 'fnb' : undefined} />
            {lines('fnb').length ? <Lines sec="fnb" /> : <Empty label={t('notAddedFnb')} step="fnb" />}
          </div>
        )}
        {avail.includes('extras') && (
          <div>
            <Head label={t('sections_extras')} step={lines('extras').length ? 'extras' : undefined} />
            {lines('extras').length ? <Lines sec="extras" /> : <Empty label={t('notAddedExtras')} step="extras" />}
          </div>
        )}
        {avail.includes('rooms') && (
          <div>
            <Head label={t('sections_rooms')} step={lines('rooms').length ? 'rooms' : undefined} />
            {lines('rooms').length ? <Lines sec="rooms" /> : <Empty label={t('notAddedRooms')} step="rooms" />}
          </div>
        )}
        {lines('fees').length > 0 && (
          <div>
            <Head label={t('sections_fees')} />
            <Lines sec="fees" />
          </div>
        )}
      </div>
      <div className="border-t-2 border-ink mt-4 pt-3">
        {quote.totals.byVatRate.map((b) => (
          <div key={b.rate} className="flex justify-between text-xs text-soft"><span>{t('vat')} {b.rate}%</span><span className="tabular-nums">{money(b.vat, cur, locale)}</span></div>
        ))}
        <div className="flex justify-between items-baseline mt-2">
          <span className="text-sm">{t('total')}</span>
          <span className="font-display text-[26px] tabular-nums whitespace-nowrap">{money(quote.totals.gross, cur, locale)}</span>
        </div>
        <div className="text-[13px] text-soft mt-1">{t('estimate')}</div>
      </div>
    </div>
  )
}

/** Before sending: the parts the client hasn't used yet, one tap away. */
function AnythingElse({ catalog, flow, quote, act, preview }: { catalog: Catalog; flow: FlowState; quote: Quote; act: (a: FlowAction) => void; preview?: boolean }) {
  const { t } = useT()
  const avail = availableSteps(catalog, flow)
  const has = (sec: string) => quote.lines.some((x) => x.section === sec) || (sec === 'fnb' && quote.lines.some((x) => x.section === 'package'))
  const open = (['fnb', 'extras', 'rooms'] as const).filter((st) => avail.includes(st) && !has(st))
  const label: Record<string, string> = { fnb: t('sections_fnb'), extras: t('sections_extras'), rooms: t('sections_rooms') }
  const noFood = preview && !avail.includes('fnb')
  if (!open.length && !noFood) return null
  return (
    <div className="space-y-3 mb-3">
      {open.length > 0 && (
        <div className="rounded-[14px] border border-line bg-white p-4">
          <div className="font-display text-lg">{t('anythingElse')}</div>
          <p className="text-sm text-soft mb-3">{t('anythingElseHint')}</p>
          <div className="flex flex-wrap gap-2">{open.map((st) => <button key={st} className="pill" onClick={() => act({ type: 'goto', step: st })}>+ {label[st]}</button>)}</div>
        </div>
      )}
      {noFood && <p className="rounded-[10px] bg-warn-soft text-warn px-4 py-3 text-sm">{t('previewNoFnb')}</p>}
    </div>
  )
}

function MobileTotal({ catalog, flow, quote, act }: { catalog: Catalog; flow: FlowState; quote: Quote; act?: (a: FlowAction) => void }) {
  const { t, locale } = useT()
  const [open, setOpen] = useState(false)
  if (!quote.totals.gross && !flow.selection.spaceId) return null
  return (
    <>
      {open && <div className="lg:hidden fixed inset-0 z-20 bg-ink/40 no-print" onClick={() => setOpen(false)} aria-hidden />}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 no-print">
      {open && (
        <div className="max-h-[75vh] overflow-auto rounded-t-[20px] bg-paper px-3 pt-2 pb-3 shadow-2xl">
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-line" aria-hidden />
          <Summary catalog={catalog} flow={flow} quote={quote} act={act ? (a) => { setOpen(false); act(a) } : undefined} />
        </div>
      )}
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full bg-ink text-paper px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex justify-between items-center">
        <span className="text-sm">{t('total')} {open ? '⌄' : '⌃'}</span>
        <span className="font-display text-xl tabular-nums">{money(quote.totals.gross, catalog.tenant.currency, locale)}</span>
      </button>
      </div>
    </>
  )
}

function Submitted({ slug, token }: { slug: string; token: string }) {
  const { t } = useT()
  return (
    <div className="card p-6 text-center fade-in">
      <div className="mx-auto h-12 w-12 rounded-full bg-volt border-2 border-ink grid place-items-center text-2xl font-bold">✓</div>
      <div className="font-display text-2xl mt-2">{t('submitted')}</div>
      <a className="btn btn-primary mt-4" href={`/${slug}/o/${token}`}>{t('viewOffer')}</a>
    </div>
  )
}

/** The standard greeting in both languages (must match concierge STEP_COPY.brief). */
function greetings(venue: string, first?: string): Record<Locale, string> {
  const named = { en: `Hello ${first}. Tell me about the event in your own words: what kind of event, how many people, food and drinks, anything that matters to you.`, bg: `Здравейте, ${first}. Разкажете ми за събитието със свои думи: какво събитие, колко души, храна и напитки, всичко важно за вас.` }
  const welcome = { en: `Welcome to ${venue}. I'm the events assistant. What would you like to organise?`, bg: `Добре дошли в ${venue}. Аз съм асистентът за събития. Какво бихте искали да организирате?` }
  return first ? named : welcome
}

function sameGreeting(msgs: Msg[], venue: string, first: string | undefined, locale: Locale): Msg[] {
  if (msgs.some((m) => m.role === 'client') || msgs[0]?.role !== 'assistant') return msgs
  const g = greetings(venue, first)
  if (msgs[0].content !== g.en && msgs[0].content !== g.bg) return msgs
  return [{ ...msgs[0], content: g[locale] ?? g.en }, ...msgs.slice(1)]
}
