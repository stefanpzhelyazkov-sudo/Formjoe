import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { Locale } from '@domain/types.ts'
import { fn } from '../lib/api'
import { LocaleCtx, useT } from '../lib/i18n'

interface OfferDoc {
  html: string
  version: number
  status: string
  offerStatus: 'sent' | 'viewed' | 'accepted' | 'changes_requested' | 'superseded' | 'expired'
  expiresAt?: string
  canRespond: boolean
  canEdit: boolean
  canRequestChange?: boolean
  response: { name?: string; note?: string; at?: string } | null
  locale?: Locale
  tenant: { name: string; slug: string }
}

/**
 * /:slug/o/:token — the offer itself: read, print or save as PDF, and answer it:
 * accept (with name), ask for changes in words, or reopen the request to change it yourself.
 */
export function OfferPage() {
  const { slug = '', token = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const [doc, setDoc] = useState<OfferDoc | null>(null)
  const [missing, setMissing] = useState(false)
  const lang = (params.get('lang') as Locale | null) ?? doc?.locale ?? 'en'

  const load = () =>
    fn<OfferDoc>('public', `offer/${token}?lang=${lang}`)
      .then(setDoc)
      .catch(() => setMissing(true))
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, lang])

  if (missing) return <div className="min-h-full grid place-items-center text-soft"><div className="text-center space-y-1"><p>No offer found for this link.</p><p>Няма оферта за този линк.</p></div></div>
  if (!doc) return <div className="min-h-full grid place-items-center text-soft">…</div>

  return (
    <LocaleCtx.Provider value={lang}>
      <OfferView doc={doc} slug={slug} token={token} lang={lang} onLang={(l) => setParams({ lang: l })} reload={load} />
    </LocaleCtx.Provider>
  )
}

function OfferView({ doc, slug, token, lang, onLang, reload }: { doc: OfferDoc; slug: string; token: string; lang: Locale; onLang: (l: Locale) => void; reload: () => void }) {
  const { t } = useT()
  const nav = useNavigate()
  const frame = useRef<HTMLIFrameElement>(null)
  const [mode, setMode] = useState<'none' | 'accept' | 'changes'>('none')
  const [name, setName] = useState('')
  const [agree, setAgree] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const respond = async (action: 'accept' | 'change' | 'edit') => {
    setBusy(true)
    setErr(null)
    try {
      const r = await fn<{ ok: boolean; url?: string }>('public', `offer/${token}/${action}`, { body: { name, note } })
      if (action === 'edit') return nav(`/${slug}/i/${token}`)
      void r
      setMode('none')
      reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const until = doc.expiresAt ? new Date(doc.expiresAt).toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null
  const banner =
    doc.status === 'confirmed' ? { tone: 'ok', text: t('offerConfirmed') }
    : doc.offerStatus === 'accepted' ? { tone: 'ok', text: t('offerAccepted') }
    : doc.offerStatus === 'changes_requested' ? { tone: 'info', text: t('changesSent') }
    : doc.offerStatus === 'expired' ? { tone: 'warn', text: t('offerExpired') }
    : doc.offerStatus === 'superseded' ? { tone: 'warn', text: t('offerSuperseded') }
    : null

  return (
    <div className="min-h-full bg-paper pb-12">
      <div className="no-print sticky top-0 z-10 bg-paper/90 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-3xl px-4 h-14 flex items-center justify-between">
          <span className="text-[15px]"><b className="font-bold">{doc.tenant.name}</b> <span className="text-soft">· v{doc.version}</span></span>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost !min-h-[36px] !py-1 !px-3" onClick={() => onLang(lang === 'bg' ? 'en' : 'bg')}>{lang === 'bg' ? 'EN' : 'БГ'}</button>
            <button className="btn btn-ghost !min-h-[36px] !py-1 !px-3" onClick={() => frame.current?.contentWindow?.print()}>{t('print')}</button>
          </div>
        </div>
      </div>

      <div className="no-print mx-auto max-w-3xl px-4 pt-5 space-y-3">
        {banner && (
          <div className={`rounded-[14px] px-4 py-3 text-[15px] ${banner.tone === 'ok' ? 'bg-volt text-ink border-2 border-ink font-semibold' : banner.tone === 'warn' ? 'bg-warn-soft text-warn' : 'bg-accent-soft text-ink'}`}>{banner.text}</div>
        )}
        {doc.canRespond && (
          <div className="card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-display text-[26px] leading-8">{t('offerTitle')}</div>
                {until && <div className="text-sm text-soft">{t('validUntil')} {until}</div>}
              </div>
              <div className="flex flex-wrap gap-2">
                {doc.canRequestChange !== false && <button className="btn btn-ghost" onClick={() => setMode(mode === 'changes' ? 'none' : 'changes')}>{lang === 'bg' ? 'Поискайте промяна' : 'Request a change'}</button>}
                <button className="btn btn-primary" onClick={() => setMode(mode === 'accept' ? 'none' : 'accept')}>{t('acceptOffer')}</button>
              </div>
            </div>
            {mode === 'accept' && (
              <div className="mt-4 space-y-3 border-t border-line pt-4">
                <input className="field" placeholder={t('acceptName')} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> {t('acceptTerms')}</label>
                <div className="flex justify-end"><button className="btn btn-primary" disabled={busy || !agree || name.trim().length < 3} onClick={() => respond('accept')}>{t('acceptOffer')}</button></div>
              </div>
            )}
            {mode === 'changes' && (
              <div className="mt-4 space-y-4 border-t border-line pt-4">
                <p className="text-sm text-soft">{lang === 'bg' ? 'Изпратената оферта не се променя директно. Екипът получава вашата заявка и я потвърждава с нова версия.' : "Your sent offer doesn't change directly. The team gets your request and confirms it with a new version."}</p>
                <div className="rounded-[14px] border border-line bg-white p-4">
                  <div className="font-semibold">{lang === 'bg' ? 'Променете избора си' : 'Adjust your choices'}</div>
                  <p className="text-sm text-soft mb-3">{lang === 'bg' ? 'Отворете офертата в конструктора, променете каквото искате и изпратете промените.' : 'Open your offer in the builder, change what you like, and send the changes.'}</p>
                  <button className="btn btn-primary" onClick={() => nav(`/${slug}/i/${token}?change=1`)}>{lang === 'bg' ? 'Отворете конструктора' : 'Open the builder'}</button>
                </div>
                <div className="rounded-[14px] border border-line bg-white p-4 space-y-3">
                  <div className="font-semibold">{lang === 'bg' ? 'Или ни напишете' : 'Or tell us in words'}</div>
                  <textarea className="field min-h-24" placeholder={t('changesPh')} value={note} onChange={(e) => setNote(e.target.value)} />
                  <div className="flex justify-end"><button className="btn btn-ghost" disabled={busy || note.trim().length < 3} onClick={() => respond('change')}>{t('sendChanges')}</button></div>
                </div>
              </div>
            )}
            {err && <p className="text-bad text-sm mt-3">{err}</p>}
          </div>
        )}
      </div>

      <iframe
        ref={frame}
        title="Offer"
        srcDoc={doc.html}
        className="paper block w-[calc(100%-2rem)] max-w-3xl mx-auto min-h-[calc(100vh-56px)] mt-5"
        sandbox="allow-same-origin allow-modals"
        onLoad={(e) => {
          const f = e.currentTarget
          f.style.height = `${(f.contentDocument?.documentElement.scrollHeight ?? 1200) + 20}px`
        }}
      />
    </div>
  )
}
