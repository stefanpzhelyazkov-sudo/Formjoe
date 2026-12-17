import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { reduce, selectionOf, type FlowAction, type FlowState, type Step } from '@domain/flow.ts'
import { priceSelection, type OfferLine, type Totals } from '@domain/pricing.ts'
import type { Catalog, Locale, Localized } from '@domain/types.ts'
import { tx } from '@domain/i18n.ts'
import { fn } from '../lib/api'
import { LocaleCtx, useT } from '../lib/i18n'
import { money, dateLabel } from '../lib/format'
import { BasicsCard, BriefCard, ExtrasPicker, FnbPicker, ReviewCard, RoomsPicker, SetupPicker, SpaceCarousel } from './steps'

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
      {error === 'embed' ? 'This booking flow cannot be embedded on this site.' : error === 'notLive' ? 'This venue is not taking requests online yet.' : error ? 'This venue was not found.' : <Dots />}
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
  const [missing, setMissing] = useState(false)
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
      .catch(() => setMissing(true))
  }, [token, slug])

  // Embedded: tell the parent page our height.
  useEffect(() => {
    if (!embed) return
    const ro = new ResizeObserver(() => window.parent?.postMessage({ type: 'formjoe:height', height: document.documentElement.scrollHeight }, '*'))
    ro.observe(document.body)
    return () => ro.disconnect()
  }, [embed])

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [data?.messages.length, data?.flow.step])

  const send = useCallback(
    async (payload: { action?: FlowAction; message?: string }) => {
      if (!data) return
      setError(null)
      // Optimistic: run the same reducer + pricing locally so the UI responds instantly.
      if (payload.action) {
        const r = reduce(data.catalog, data.flow, payload.action)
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

  const submit = async (note: string) => {
    if (!data) return
    setBusy(true)
    try {
      const r = await fn<{ status: string; error?: { message: string } }>('public', `inquiry/${token}/submit`, { body: { note } })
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

  if (missing) return <Centered>{locale === 'bg' ? 'Този линк не е валиден.' : 'This link is not valid.'}</Centered>
  if (!data) return <Centered><Dots /></Centered>

  const { catalog, flow, quote } = data
  const lastWhy = [...data.messages].reverse().find((m) => m.ui?.step === 'space')?.ui?.why
  const step = flow.step
  const visible = data.messages.filter((m) => m.role === 'client' || m.role === 'assistant')
  const locked = ['submitted', 'confirmed', 'payment_pending', 'declined'].includes(data.status)

  return (
    <LocaleCtx.Provider value={locale}>
      <div className={`min-h-full ${embed ? '' : 'pb-28 lg:pb-10'}`}>
        <Header catalog={catalog} locale={locale} onLocale={switchLocale} preview={data.preview} />
        <main className="mx-auto max-w-6xl px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10">
          <section className="max-w-2xl w-full mx-auto lg:mx-0 pt-6 space-y-5">
            {catalog.tenant.branding.heroImageUrl && step === 'basics' && (
              <img src={catalog.tenant.branding.heroImageUrl} alt="" className="w-full aspect-[16/7] object-cover rounded-3xl fade-in" />
            )}
            {visible.map((m, i) => <Bubble key={i} msg={m} />)}
            {busy && <div className="text-soft pl-1"><Dots /></div>}
            {error && <div className="rounded-xl bg-bad-soft text-bad px-4 py-3 text-sm fade-in">{tx(error, locale)}</div>}

            {!locked && (
              <div className="pt-1">
                {step === 'basics' && <BasicsCard catalog={catalog} flow={flow} act={act} busy={busy} />}
                {step === 'brief' && <BriefCard busy={busy} onSend={(text) => send({ message: text })} />}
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
            <div ref={bottom} />
          </section>
          <aside className="hidden lg:block pt-6">
            <div className="sticky top-20">
              <Summary catalog={catalog} flow={flow} quote={quote} />
            </div>
          </aside>
        </main>
        {!embed && <MobileTotal catalog={catalog} flow={flow} quote={quote} />}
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
          {catalog.tenant.branding.logoUrl ? <img src={catalog.tenant.branding.logoUrl} alt={catalog.tenant.name} className="h-7" /> : <span className="font-display text-xl">{catalog.tenant.name}</span>}
          {preview && <span className="chip !bg-warn-soft !text-warn">{t('preview')}</span>}
        </div>
        <div className="flex rounded-full border border-line p-0.5 text-sm" role="group" aria-label="Language">
          {(['en', 'bg'] as const).filter((l) => catalog.tenant.locales.includes(l)).map((l) => (
            <button key={l} onClick={() => onLocale(l)} className={`px-3 py-1 rounded-full ${locale === l ? 'bg-ink text-paper' : 'text-soft'}`}>{l.toUpperCase()}</button>
          ))}
        </div>
      </div>
    </header>
  )
}

function Bubble({ msg }: { msg: Msg }) {
  if (msg.role === 'client')
    return (
      <div className="flex justify-end fade-in">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-ink text-paper px-4 py-2.5 text-[15px] whitespace-pre-wrap">{msg.content}</div>
      </div>
    )
  return <p className="font-display text-[21px] leading-snug text-ink fade-in max-w-[95%]">{msg.content}</p>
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
      className="flex items-center gap-2 rounded-full border border-line bg-white pl-4 pr-1.5 py-1.5"
    >
      <input className="flex-1 outline-none bg-transparent text-[15px] py-1" placeholder={t('composer')} value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn btn-primary !px-4 !py-1.5" disabled={busy || !v.trim()}>↑</button>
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
        <button key={s} onClick={() => act({ type: 'goto', step: s })} className={`chip hover:bg-sand ${flow.step === s ? '!bg-ink !text-paper' : ''}`}>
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
      <div className="text-xs uppercase tracking-[0.14em] text-mute">{t('yourEvent')}</div>
      <div className="font-display text-xl mt-1">{space ? l(space.name) : catalog.tenant.name}</div>
      {s.date && <div className="text-sm text-soft mt-1">{dateLabel(s.date, locale)} · {s.startTime}–{s.endTime} · {s.guests} {t('guests').toLowerCase()}</div>}
      <div className="mt-4 space-y-3 text-sm">
        {sections.map((sec) => {
          const ls = quote.lines.filter((x) => x.section === sec)
          if (!ls.length) return null
          return (
            <div key={sec}>
              <div className="text-xs text-mute mb-1">{t(`sections_${sec}` as const)}</div>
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
      <div className="border-t border-line mt-4 pt-3">
        {quote.totals.byVatRate.map((b) => (
          <div key={b.rate} className="flex justify-between text-xs text-soft"><span>{t('vat')} {b.rate}%</span><span className="tabular-nums">{money(b.vat, catalog.tenant.currency, locale)}</span></div>
        ))}
        <div className="flex justify-between items-baseline mt-2">
          <span className="text-sm">{t('total')}</span>
          <span className="font-display text-2xl tabular-nums">{money(quote.totals.gross, catalog.tenant.currency, locale)}</span>
        </div>
        <div className="text-[11px] text-mute mt-1">{t('estimate')}</div>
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
      <div className="text-3xl">✓</div>
      <div className="font-display text-2xl mt-2">{t('submitted')}</div>
      <a className="btn btn-primary mt-4" href={`/${slug}/o/${token}`}>{t('viewOffer')}</a>
    </div>
  )
}
