import { JoeAvatar, PoweredBy } from '../ui/brand'
import { catalogAt, siteOfSpace } from '@domain/sites.ts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { reduce, selectionOf, type FlowAction, type FlowState, type Step } from '@domain/flow.ts'
import { priceSelection, type OfferLine, type Totals } from '@domain/pricing.ts'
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
      return
    }
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [data?.messages.length, data?.flow.step])

  const send = useCallback(
    async (payload: { action?: FlowAction; message?: string }) => {
      if (!data) return
      setError(null)
      // Optimistic: run the same reducer + pricing locally so the UI responds instantly.
      if (payload.action) {
        const here = catalogAt(data.catalog, siteOfSpace(data.catalog, data.flow.selection.spaceId))
        const r = reduce(here, data.flow, payload.action)
        if (r.error) return setError(r.error)
        const q = priceSelection(data.catalog, selectionOf(r.state))
        setData({ ...data, flow: r.state, quote: { lines: q.lines, totals: q.totals, issues: q.issues } })
      } else if (payload.message) {
        setData({ ...data, messages: [...data.messages, { role: 'client', content: payload.message }] })
      }
      const stepChanges = !!payload.message || ['set_basics', 'choose_space', 'continue', 'goto', 'choose_setup'].includes(payload.action?.type ?? '')
      if (stepChanges) setBusy(true)
      try {
        const res = await fn<{ messages?: Msg[]; flow: FlowState; quote: Quote; status: string; error?: Localized }>('public', `inquiry/${token}/turn`, { body: payload })
        setData((d) => {
          if (!d) return d
          const base = payload.message ? d.messages.slice(0, -1) : d.messages
          return { ...d, flow: res.flow, quote: res.quote, status: res.status, messages: [...base, ...(res.messages ?? [])] }
        })
        if (res.error) setError(res.error)
      } catch {
        setError({ en: 'Connection problem — please try again.', bg: 'Проблем с връзката — опитайте отново.' })
      } finally {
        setBusy(false)
      }
    },
    [data, token],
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
              <div className="pt-1">
                {step === 'basics' && <BasicsCard catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'brief' && <BriefCard catalog={catalog} flow={flow} busy={busy} onSend={(text) => send({ message: text })} />}
                {step === 'space' && <SpaceCarousel catalog={catalog} flow={flow} act={act} busy={busy} why={lastWhy} />}
                {step === 'setup' && <SetupPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'fnb' && <FnbPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'extras' && <ExtrasPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'rooms' && <RoomsPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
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
              <Summary catalog={catalog} flow={flow} quote={quote} />
            </div>
          </aside>
        </main>
        {!embed && step !== 'brief' && <MobileTotal catalog={catalog} flow={flow} quote={quote} />}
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
  // Joe speaks in Playfair italic on a white bubble; his avatar is the bubble mark on a jet tile.
  // A venue's own accent colour replaces azure in the mark.
  return (
    <div className="flex items-start gap-3 fade-in max-w-[95%]">
      <span className={first ? 'mt-0.5' : 'mt-0.5 invisible'}><JoeAvatar color={accent} /></span>
      <p className="rounded-[14px] rounded-tl-[4px] border border-line bg-white px-4 py-3 font-display italic font-normal text-[19px] leading-[27px] text-ink">{msg.content}</p>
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
    basics: ['Details', 'Детайли'], space: ['Space', 'Зала'], setup: ['Setup', 'Подредба'], fnb: ['Food & drinks', 'Храна'], extras: ['Extras', 'Екстри'], rooms: ['Rooms', 'Стаи'], review: ['Review', 'Преглед'],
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

function Summary({ catalog, flow, quote }: { catalog: Catalog; flow: FlowState; quote: Quote }) {
  const { t, l, locale } = useT()
  const s = flow.selection
  const sections = useMemo(() => ['package', 'space', 'fnb', 'extras', 'rooms', 'fees'] as const, [])
  const space = catalog.spaces.find((x) => x.id === s.spaceId)
  return (
    <div className="card p-5">
      <div className="eyebrow text-soft">{t('yourEvent')}</div>
      <div className="font-display text-[22px] mt-1">{space ? l(space.name) : catalog.tenant.name}</div>
      {s.date && <div className="text-sm text-soft mt-1">{dateLabel(s.date, locale)} · {s.startTime}–{s.endTime} · {s.guests} {t('guests').toLowerCase()}</div>}
      <div className="mt-4 space-y-3 text-sm">
        {sections.map((sec) => {
          const ls = quote.lines.filter((x) => x.section === sec)
          if (!ls.length) return null
          return (
            <div key={sec}>
              <div className="eyebrow !text-[11px] text-soft mb-1">{t(`sections_${sec}` as const)}</div>
              {ls.map((x, i) => (
                <div key={i} className="flex justify-between gap-3 py-0.5">
                  <span className="truncate">{x.qty > 1 ? `${x.qty}× ` : ''}{l(x.label)}</span>
                  <span className="tabular-nums shrink-0">{x.complimentary ? t('included') : money(x.gross, catalog.tenant.currency, locale)}</span>
                </div>
              ))}
            </div>
          )
        })}
      </div>
      <div className="border-t-2 border-ink mt-4 pt-3">
        {quote.totals.byVatRate.map((b) => (
          <div key={b.rate} className="flex justify-between text-xs text-soft"><span>{t('vat')} {b.rate}%</span><span className="tabular-nums">{money(b.vat, catalog.tenant.currency, locale)}</span></div>
        ))}
        <div className="flex justify-between items-baseline mt-2">
          <span className="text-sm">{t('total')}</span>
          <span className="font-display text-[26px] tabular-nums whitespace-nowrap">{money(quote.totals.gross, catalog.tenant.currency, locale)}</span>
        </div>
        <div className="text-[13px] text-soft mt-1">{t('estimate')}</div>
      </div>
    </div>
  )
}

function MobileTotal({ catalog, flow, quote }: { catalog: Catalog; flow: FlowState; quote: Quote }) {
  const { t, locale } = useT()
  const [open, setOpen] = useState(false)
  if (!quote.totals.gross) return null
  return (
    <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 no-print">
      {open && <div className="max-h-[70vh] overflow-auto px-3 pb-2"><Summary catalog={catalog} flow={flow} quote={quote} /></div>}
      <button onClick={() => setOpen(!open)} className="w-full bg-ink text-paper px-5 py-4 flex justify-between items-center">
        <span className="text-sm">{t('total')} {open ? '⌄' : '⌃'}</span>
        <span className="font-display text-xl tabular-nums">{money(quote.totals.gross, catalog.tenant.currency, locale)}</span>
      </button>
    </div>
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
  return first
    ? {
        en: `Hello ${first}. Tell me about the event in your own words: what kind of event, how many people, food and drinks, anything that matters to you.`,
        bg: `Здравейте, ${first}. Разкажете ми за събитието със свои думи: какво събитие, колко души, храна и напитки, всичко важно за вас.`,
      }
    : {
        en: `Welcome to ${venue}. I'm the events assistant. What would you like to organise?`,
        bg: `Добре дошли в ${venue}. Аз съм асистентът за събития. Какво бихте искали да организирате?`,
      }
}

function sameGreeting(msgs: Msg[], venue: string, first: string | undefined, locale: Locale): Msg[] {
  if (msgs.some((m) => m.role === 'client') || msgs[0]?.role !== 'assistant') return msgs
  const g = greetings(venue, first)
  if (msgs[0].content !== g.en && msgs[0].content !== g.bg) return msgs
  return [{ ...msgs[0], content: g[locale] ?? g.en }, ...msgs.slice(1)]
}
