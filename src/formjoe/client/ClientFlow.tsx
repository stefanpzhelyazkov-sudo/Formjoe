import { JoeAvatar, PoweredBy } from '../ui/brand'
import { catalogAt, siteOfSpace } from '@domain/sites.ts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { availableSteps, linkGreeting, reduce, selectionOf, type FlowAction, type FlowState, type Step } from '@domain/flow.ts'
import { nudgeFor } from '@domain/upsell.ts'
import { depositFor, depositLine, policyFor, termsFor } from '@domain/rules.ts'
import { sanitizeHtml } from '@domain/richtext.ts'
import { diffLine, offerDiff } from '@domain/offer-diff.ts'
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
  /** First name of the person at the venue who handles this request. */
  handler?: string
  offerValidityDays?: number
  holdDays?: number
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
  // A sent offer is adjusted as a draft here and sent to the team as a change request.
  const changeMode = params.get('change') === '1'
  const original = useRef<OfferLine[] | null>(null)
  const [data, setData] = useState<Loaded | null>(null)
  const [missing, setMissing] = useState<false | 'missing' | 'expired' | 'inactive'>(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Localized | null>(null)
  const [locale, setLocale] = useState<Locale>('en')
  const [mode, setModeState] = useState<'build' | 'chat'>(() => (store.get(`formjoe:mode:${token}`) === 'chat' ? 'chat' : 'build'))
  const setMode = (m: 'build' | 'chat') => {
    setModeState(m)
    store.set(`formjoe:mode:${token}`, m)
  }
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
        const sent = ['submitted', 'payment_pending'].includes(d.status)
        if (changeMode && sent) {
          original.current = d.quote.lines
          d = { ...d, flow: { ...d.flow, step: 'review' } }
        }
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
      // In the chat, open on the current step; the builder already starts there at the top of the page.
      if (mode === 'chat' && data.flow.step !== 'brief' && data.messages.length > 2) setTimeout(() => active.current?.scrollIntoView({ block: 'start' }), 60)
      return
    }
    if (mode === 'chat') bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    else window.scrollTo({ top: 0, behavior: 'smooth' })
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
      // Adjusting a sent offer stays on this device until the client sends it as a change request.
      if (changeMode) return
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
    [token, changeMode],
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
  const adjusting = changeMode && !!original.current
  const locked = !adjusting && ['submitted', 'confirmed', 'payment_pending', 'declined'].includes(data.status)
  // Browse-first: the client builds the event in sections; Joe stays one line away. "Chat" shows the whole conversation.
  const build = (mode === 'build' || changeMode) && step !== 'brief'
  const greetingL = flow.linkOptions?.purpose?.length || flow.linkOptions?.invitedBy ? linkGreeting(catalog, flow) : undefined
  const greeting = greetingL ? tx(greetingL, locale) : undefined
  const lastJoe = [...visible].reverse().find((m) => m.role === 'assistant' && m.content !== greeting && (!greetingL || !Object.values(greetingL).includes(m.content)))
  const card = (
    <>
      {step === 'basics' && <BasicsCard catalog={catalog} flow={flow} act={act} busy={busy} />}
      {step === 'brief' && <BriefCard catalog={catalog} flow={flow} busy={busy} onSend={(text) => send({ message: text })} />}
      {step === 'space' && <SpaceCarousel catalog={catalog} flow={flow} act={act} busy={busy} why={lastWhy} />}
      {step === 'setup' && <SetupPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
      {step === 'fnb' && <FnbPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
      {step === 'extras' && <ExtrasPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
      {step === 'rooms' && <RoomsPicker catalog={catalog} flow={flow} act={act} busy={busy} />}
      {step === 'review' && !adjusting && <AnythingElse catalog={catalog} flow={flow} quote={quote} act={act} preview={data.preview} />}
      {step === 'review' && adjusting && <ChangeRequest catalog={catalog} flow={flow} quote={quote} before={original.current ?? []} slug={slug} token={token} />}
      {step === 'review' && !adjusting && <FinalReview catalog={catalog} flow={flow} quote={quote} validDays={data.offerValidityDays} holdDays={data.holdDays} busy={busy} preview={data.preview} onSubmit={submit} />}
    </>
  )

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
            {build ? (
              <>
                {adjusting && <div className="rounded-[14px] border-2 border-ink bg-accent-soft px-4 py-3 text-[15px] fade-in">{tx({ en: "You're changing the offer you sent. Adjust anything, then send it as a change request: the team confirms it with a new version.", bg: 'Променяте изпратената оферта. Коригирайте каквото искате и я изпратете като заявка за промяна: екипът я потвърждава с нова версия.' }, locale)}</div>}
                {greeting && !adjusting && <div className="rounded-[14px] border-2 border-ink bg-white px-4 py-3 text-[15px] fade-in">{greeting}</div>}
                <SectionTabs catalog={catalog} flow={flow} quote={quote} act={act} locked={locked} />
                {lastJoe && !adjusting && !locked && <Bubble msg={lastJoe} accent={catalog.tenant.branding.accentColor} venue={catalog.tenant.name} first compact />}
                {busy && <div className="text-soft pl-1"><Dots /></div>}
                {error && <div className="rounded-xl bg-bad-soft text-bad px-4 py-3 text-sm fade-in">{tx(error, locale)}</div>}
                {!locked && <div className="pt-1 scroll-mt-28" ref={active}>{card}</div>}
                {!locked && <JoeNudge catalog={catalog} flow={flow} act={act} busy={busy} token={token} />}
                {locked && <Submitted catalog={catalog} flow={flow} handler={data.handler} slug={slug} token={token} />}
                {!locked && !adjusting && step !== 'basics' && <TellJoe busy={busy} onSend={(m) => send({ message: m })} onChat={() => setMode('chat')} />}
              </>
            ) : (
              <>
                {step !== 'brief' && !locked && (
                  <button className="text-sm text-accent-deep underline" onClick={() => setMode('build')}>← {tx({ en: 'Back to choosing myself', bg: 'Обратно към избора' }, locale)}</button>
                )}
                {visible.map((m, i) => <Bubble key={i} msg={m} accent={catalog.tenant.branding.accentColor} venue={catalog.tenant.name} logo={catalog.tenant.branding.logoUrl} first={i === 0 || visible[i - 1].role !== 'assistant'} />)}
                {busy && <div className="text-soft pl-1"><Dots /></div>}
                {error && <div className="rounded-xl bg-bad-soft text-bad px-4 py-3 text-sm fade-in">{tx(error, locale)}</div>}
                {!locked && <div className="pt-1 scroll-mt-20" ref={active}>{card}</div>}
                {locked && <Submitted catalog={catalog} flow={flow} handler={data.handler} slug={slug} token={token} />}
                {!locked && !['basics', 'brief'].includes(step) && <Composer busy={busy} onSend={(m) => send({ message: m })} />}
                <StepNav flow={flow} act={act} locked={locked} />
              </>
            )}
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

function Bubble({ msg, accent, first, compact }: { msg: Msg; accent?: string; venue: string; logo?: string; first: boolean; compact?: boolean }) {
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
      <p className={`rounded-[14px] rounded-tl-[4px] border border-line bg-white font-display font-normal text-ink ${compact ? 'px-3.5 py-2 text-[15.5px] leading-[23px]' : 'px-4 py-3 text-[17px] leading-[26px]'}`}>{msg.content}</p>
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
  const Lines = ({ sec, plain }: { sec: string; plain?: boolean }) => (
    <>
      {lines(sec).map((x, i) => {
        const img = plain ? undefined : lineImage(catalog, x)
        return (
          <div key={i} className="flex items-center gap-2.5 py-1">
            {!plain && (img ? <img src={img} alt="" className="h-9 w-9 shrink-0 rounded-[8px] object-cover bg-voice-soft" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} /> : <span className="h-9 w-9 shrink-0 rounded-[8px] bg-voice-soft" aria-hidden />)}
            <span className="min-w-0 flex-1">
              <span className="block leading-snug">{l(x.label)}</span>
              {x.qty > 0 && !x.complimentary && <span className="block text-[12px] text-soft tabular-nums">{x.qty} × {money(x.qty ? Math.round(x.gross / x.qty) : x.gross, cur, locale)}</span>}
            </span>
            <span className="tabular-nums shrink-0">{x.complimentary ? t('included') : money(x.gross, cur, locale)}</span>
          </div>
        )
      })}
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
                <div className="pt-1"><Lines sec="space" plain /></div>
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

const SECTION_NAMES: Record<string, Localized> = {
  basics: { en: 'Details', bg: 'Детайли' },
  space: { en: 'Venue', bg: 'Зала' },
  fnb: { en: 'Food & drinks', bg: 'Храна и напитки' },
  extras: { en: 'Services', bg: 'Услуги' },
  rooms: { en: 'Accommodation', bg: 'Настаняване' },
  review: { en: 'Send', bg: 'Изпращане' },
}

/** The sections of the event, always in view: open any of them, see which ones have something in. */
function SectionTabs({ catalog, flow, quote, act, locked }: { catalog: Catalog; flow: FlowState; quote: Quote; act: (a: FlowAction) => void; locked: boolean }) {
  const { locale } = useT()
  const bar = useRef<HTMLElement>(null)
  // Keep the open section's tab in view on narrow screens.
  useEffect(() => {
    const el = bar.current?.querySelector('[aria-current="step"]') as HTMLElement | null
    if (el && bar.current) bar.current.scrollTo({ left: el.offsetLeft - 16, behavior: 'smooth' })
  }, [flow.step])
  if (locked || flow.step === 'brief') return null
  const avail = availableSteps(catalog, flow)
  const order = (['basics', 'space', 'fnb', 'extras', 'rooms', 'review'] as const).filter((s) => avail.includes(s) || (s === 'space' && avail.includes('setup')))
  const s = flow.selection
  const has = (sec: string) => quote.lines.some((x) => x.section === sec)
  const done: Record<string, boolean> = { basics: !!s.date && s.guests > 0, space: !!s.spaceId, fnb: has('fnb') || has('package'), extras: has('extras'), rooms: has('rooms'), review: false }
  const current = flow.step === 'setup' ? 'space' : flow.step
  const ready = done.basics || !order.includes('basics')
  return (
    <nav ref={bar} className="sticky top-14 z-[5] -mx-4 px-4 py-2 bg-paper/95 backdrop-blur overflow-x-auto" aria-label="Sections">
      <div className="flex gap-2 w-max">
        {order.map((st) => (
          <button
            key={st}
            disabled={!ready && st !== 'basics'}
            onClick={() => current !== st && act({ type: 'goto', step: st })}
            aria-current={current === st ? 'step' : undefined}
            className={`tab whitespace-nowrap disabled:opacity-40 ${current === st ? 'tab-on' : 'hover:border-ink'}`}
          >
            {done[st] && current !== st && <span aria-hidden className="mr-1">✓</span>}
            {tx(SECTION_NAMES[st], locale)}
          </button>
        ))}
      </div>
    </nav>
  )
}

/** Joe's one suggestion for this section: tap to add, or wave it away. */
function JoeNudge({ catalog, flow, act, busy, token }: { catalog: Catalog; flow: FlowState; act: (a: FlowAction) => void; busy: boolean; token: string }) {
  const { locale } = useT()
  const key = `formjoe:nudges:${token}`
  const [gone, setGone] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '[]')
    } catch {
      return []
    }
  })
  const n = nudgeFor(catalog, flow, flow.step)
  if (!n || gone.includes(n.key)) return null
  const dismiss = () => {
    const next = [...gone, n.key]
    setGone(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch { /* private mode */ }
  }
  const go = () => {
    const a = n.add
    if (a?.kind === 'menu') act({ type: 'set_menu', menuId: a.id, qty: a.qty })
    else if (a?.kind === 'item') act({ type: 'set_item', itemId: a.id, qty: a.qty })
    else if (a?.kind === 'extra') act({ type: 'set_extra', extraId: a.id, qty: a.qty })
    else if (n.goto) act({ type: 'goto', step: n.goto })
    dismiss()
  }
  return (
    <div className="flex items-start gap-3 rounded-[14px] border border-line bg-white px-4 py-3 fade-in">
      <span className="mt-0.5"><JoeAvatar color={catalog.tenant.branding.accentColor} /></span>
      <p className="flex-1 font-display text-[16px] leading-[24px]">{tx(n.text, locale)}</p>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
        <button className="btn !min-h-[38px] !py-1 bg-blush" disabled={busy} onClick={go}>{n.add ? '+ ' : ''}{tx(n.label, locale)}</button>
        <button className="text-xs text-soft underline" onClick={dismiss}>{tx({ en: 'No thanks', bg: 'Не, благодаря' }, locale)}</button>
      </div>
    </div>
  )
}

/** Joe, one line away: type a change in your own words, or open the whole conversation. */
function TellJoe({ onSend, onChat, busy }: { onSend: (m: string) => void; onChat: () => void; busy: boolean }) {
  const { locale } = useT()
  const [v, setV] = useState('')
  return (
    <div className="pt-2">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (v.trim()) {
            onSend(v.trim())
            setV('')
          }
        }}
        className="flex items-center gap-2 rounded-full border border-line bg-white pl-4 pr-1.5 py-1.5 focus-within:border-accent focus-within:ring-[3px] focus-within:ring-accent-soft"
      >
        <span className="text-soft text-sm shrink-0 hidden sm:inline">{tx({ en: 'Tell Joe', bg: 'Кажете на Joe' }, locale)}</span>
        <input className="flex-1 min-w-0 outline-none bg-transparent text-[15px] py-1" placeholder={tx({ en: 'e.g. make it 25 people, add a vegan option', bg: 'напр. направете го за 25 души, добавете веган опция' }, locale)} value={v} onChange={(e) => setV(e.target.value)} />
        <button className="btn btn-primary !rounded-full !min-h-[38px] !px-4 !py-1" disabled={busy || !v.trim()}>{tx({ en: 'Send', bg: 'Изпрати' }, locale)}</button>
      </form>
      <button className="mt-2 text-sm text-soft underline hover:text-ink" onClick={onChat}>{tx({ en: 'Prefer to talk it through? Open the chat with Joe', bg: 'Предпочитате разговор? Отворете чата с Joe' }, locale)}</button>
    </div>
  )
}

/** The last step: the whole offer, the terms and what happens when you send it. */
function FinalReview({ catalog, flow, quote, validDays, holdDays, busy, preview, onSubmit }: { catalog: Catalog; flow: FlowState; quote: Quote; validDays?: number; holdDays?: number; busy: boolean; preview: boolean; onSubmit: (note: string, invoicing?: Record<string, string>) => void }) {
  const { l, locale } = useT()
  const cur = catalog.tenant.currency
  const sel = flow.selection
  const ctx = { date: sel.date, startTime: sel.startTime, endTime: sel.endTime, guests: sel.guests, spaceId: sel.spaceId, eventTypeId: sel.eventTypeId }
  const policy = policyFor(catalog, sel.eventTypeId)
  const deposit = depositFor(catalog, ctx, quote.totals.gross)
  const extraTerms = termsFor(catalog, ctx)
  const body = policy ? sanitizeHtml(l(policy.body)) : ''
  const fmt = (c: number) => money(c, cur, locale)
  const sections = ['space', 'package', 'fnb', 'extras', 'rooms', 'fees']
  const venue = catalog.tenant.name
  const hold = holdDays ?? 7
  return (
    <div className="space-y-4 fade-in">
      <section className="card p-5">
        <h2 className="font-display text-2xl">{tx({ en: 'Your offer', bg: 'Вашата оферта' }, locale)}</h2>
        <p className="text-sm text-soft mt-1">{tx({ en: `Check everything before you send it to ${venue}.`, bg: `Прегледайте всичко, преди да го изпратите на ${venue}.` }, locale)}</p>
        <div className="mt-4 divide-y divide-line text-[15px]">
          {sections.flatMap((sec) => quote.lines.filter((x) => x.section === sec)).map((x, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3 py-2">
              <span className="min-w-0">
                {l(x.label)}
                <span className="block text-[13px] text-soft tabular-nums">{x.qty} × {fmt(x.qty ? Math.round(x.gross / x.qty) : x.gross)}</span>
              </span>
              <span className="tabular-nums shrink-0">{x.complimentary ? tx({ en: 'Included', bg: 'Включено' }, locale) : fmt(x.gross)}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-baseline justify-between border-t-2 border-ink pt-3">
          <span>{tx({ en: 'Total incl. VAT', bg: 'Общо с ДДС' }, locale)}</span>
          <span className="font-display text-[26px] tabular-nums">{fmt(quote.totals.gross)}</span>
        </div>
        {deposit && <p className="mt-3 rounded-[10px] bg-voice-soft px-3 py-2 text-sm">{depositLine(deposit, fmt, locale)}</p>}
        {validDays && <p className="mt-2 text-sm text-soft">{tx({ en: `Once sent, the offer is valid for ${validDays} days.`, bg: `След изпращане офертата е валидна ${validDays} дни.` }, locale)}</p>}
      </section>

      {(body || extraTerms.length > 0) && (
        <section className="card p-5">
          <h3 className="font-display text-xl mb-2">{tx({ en: 'Terms', bg: 'Условия' }, locale)}</h3>
          <div className="rt max-h-72 overflow-y-auto text-[14px] text-ink/90" dangerouslySetInnerHTML={{ __html: body + extraTerms.map((r) => `<p>${l(r.statement).replace(/</g, '&lt;')}</p>`).join('') }} />
        </section>
      )}

      <ReviewCard
        issues={quote.issues}
        busy={busy}
        preview={preview}
        catalog={catalog}
        onSubmit={onSubmit}
        submitLabel={tx({ en: `Send to the ${venue} team`, bg: `Изпратете на екипа на ${venue}` }, locale)}
        beforeButton={
          <div className="rounded-[12px] bg-voice-soft px-4 py-3 text-sm space-y-1">
            <p className="font-semibold">{tx({ en: 'What happens when you send it', bg: 'Какво става след изпращането' }, locale)}</p>
            <p>{tx({ en: `${venue}'s team receives your offer and gets back to you. We hold your date for ${hold} days. Nothing is booked or charged yet.`, bg: `Екипът на ${venue} получава офертата и се свързва с вас. Пазим датата ви ${hold} дни. Нищо не е резервирано или платено все още.` }, locale)}</p>
            <p className="text-soft">{tx({ en: 'After sending, changes go through the team: you can request one from your offer page.', bg: 'След изпращане промените минават през екипа: можете да поискате промяна от страницата на офертата.' }, locale)}</p>
          </div>
        }
      />
    </div>
  )
}

/** After sending: who has it, how long the date is held, when to expect an answer. */
function Submitted({ catalog, flow, handler, slug, token }: { catalog: Catalog; flow: FlowState; handler?: string; slug: string; token: string }) {
  const { locale } = useT()
  const venue = catalog.tenant.name
  const hold = catalog.tenant.dateHoldDays ?? 7
  const hours = catalog.tenant.responseHours ?? 24
  const until = new Date(Date.now() + hold * 86_400_000).toLocaleDateString(locale === 'bg' ? 'bg-BG' : 'en-GB', { day: 'numeric', month: 'long' })
  const when = hours <= 24 ? tx({ en: hours === 24 ? 'within a day' : `within ${hours} hours`, bg: hours === 24 ? 'до един ден' : `до ${hours} часа` }, locale) : tx({ en: `within ${Math.round(hours / 24)} days`, bg: `до ${Math.round(hours / 24)} дни` }, locale)
  const who = handler ? handler : tx({ en: `the ${venue} team`, bg: `екипа на ${venue}` }, locale)
  const date = flow.selection.date ? dateLabel(flow.selection.date, locale) : ''
  return (
    <div className="card p-6 fade-in">
      <div className="h-12 w-12 rounded-full bg-volt border-2 border-ink grid place-items-center text-2xl font-bold" aria-hidden>✓</div>
      <h2 className="font-display text-[28px] leading-9 mt-3">{tx({ en: `It's with ${who} now`, bg: `Офертата е при ${who}` }, locale)}</h2>
      <ul className="mt-3 space-y-2 text-[15px]">
        {date && <li>{tx({ en: `We're holding ${date} for you until ${until}.`, bg: `Пазим ${date} за вас до ${until}.` }, locale)}</li>}
        <li>{tx({ en: `You'll hear back ${when}.`, bg: `Ще получите отговор ${when}.` }, locale)}</li>
        <li className="text-soft">{tx({ en: 'A copy of the offer is on its way to your email.', bg: 'Копие на офертата е изпратено на имейла ви.' }, locale)}</li>
        <li className="text-soft">{tx({ en: 'Want something different? Request a change from your offer page; the team confirms it with a new version.', bg: 'Искате нещо различно? Поискайте промяна от страницата на офертата; екипът я потвърждава с нова версия.' }, locale)}</li>
      </ul>
      <a className="btn btn-primary mt-5" href={`/${slug}/o/${token}`}>{tx({ en: 'View your offer', bg: 'Вижте офертата' }, locale)}</a>
    </div>
  )
}

/** A small picture for an offer line, from the catalog item it came from. */
function lineImage(catalog: Catalog, x: OfferLine): string | undefined {
  if (x.section === 'fnb') return catalog.fnbItems.find((i) => i.id === x.ref)?.imageUrl ?? catalog.presetMenus.find((m) => m.id === x.ref)?.imageUrl
  if (x.section === 'extras') return catalog.extras.find((e) => e.id === x.ref || x.ref.startsWith(`${e.id}`))?.imageUrl
  if (x.section === 'rooms') return catalog.roomTypes.find((r) => x.ref.startsWith(r.id))?.images?.[0]
  if (x.section === 'package') return catalog.packages.find((p) => p.id === x.ref)?.imageUrl
  return undefined
}

/** Adjusting a sent offer: what changes, a note, and one button to send it to the team. */
function ChangeRequest({ catalog, flow, quote, before, slug, token }: { catalog: Catalog; flow: FlowState; quote: Quote; before: OfferLine[]; slug: string; token: string }) {
  const { l, locale } = useT()
  const nav = useNavigate()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const fmt = (c: number) => money(c, catalog.tenant.currency, locale)
  const rows = offerDiff(before, quote.lines)
  const was = before.reduce((s, x) => s + x.gross, 0)
  const send = async () => {
    setBusy(true)
    setErr(null)
    try {
      await fn('public', `offer/${token}/change`, { body: { note, selection: flow.selection } })
      nav(`/${slug}/o/${token}`)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="card p-5 space-y-4 fade-in">
      <h2 className="font-display text-2xl">{tx({ en: 'Your change request', bg: 'Вашата заявка за промяна' }, locale)}</h2>
      {rows.length ? (
        <ul className="space-y-1 text-[15px]">
          {rows.map((r, i) => <li key={i} className={r.kind === 'removed' ? 'text-bad' : r.kind === 'added' ? 'text-ok' : ''}>{diffLine(r, fmt, l)}</li>)}
        </ul>
      ) : (
        <p className="text-sm text-soft">{tx({ en: 'Nothing changed yet. Open a section above to adjust it, or just write what you need below.', bg: 'Още нищо не е променено. Отворете раздел отгоре или напишете от какво имате нужда.' }, locale)}</p>
      )}
      {rows.length > 0 && <p className="text-sm">{tx({ en: 'Total', bg: 'Общо' }, locale)}: {fmt(was)} → <b>{fmt(quote.totals.gross)}</b></p>}
      <textarea className="field min-h-20" placeholder={tx({ en: 'Anything to add for the team (optional)', bg: 'Нещо за екипа (по желание)' }, locale)} value={note} onChange={(e) => setNote(e.target.value)} />
      {err && <p className="text-bad text-sm">{err}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <a className="text-sm text-soft underline" href={`/${slug}/o/${token}`}>{tx({ en: 'Cancel, keep my offer as it is', bg: 'Отказ, офертата остава същата' }, locale)}</a>
        <button className="btn btn-primary" disabled={busy || (!rows.length && note.trim().length < 3)} onClick={send}>{tx({ en: 'Send change request', bg: 'Изпратете заявката' }, locale)} →</button>
      </div>
    </div>
  )
}
