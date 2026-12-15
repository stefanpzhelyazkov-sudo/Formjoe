import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { fn } from '../lib/api'

/** /:slug/o/:token — the offer itself: view, print, save as PDF (the browser's print-to-PDF). */
export function OfferPage() {
  const { token = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const lang = params.get('lang') ?? ''
  const [doc, setDoc] = useState<{ html: string; version: number; tenant: { name: string } } | null>(null)
  const [missing, setMissing] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    fn<{ html: string; version: number; tenant: { name: string } }>('public', `offer/${token}${lang ? `?lang=${lang}` : ''}`)
      .then(setDoc)
      .catch(() => setMissing(true))
  }, [token, lang])

  if (missing) return <div className="min-h-full grid place-items-center text-soft">No offer found for this link.</div>
  if (!doc) return <div className="min-h-full grid place-items-center text-soft">…</div>

  return (
    <div className="min-h-full bg-cream">
      <div className="no-print sticky top-0 z-10 bg-paper/90 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-3xl px-4 h-14 flex items-center justify-between">
          <span className="font-display text-lg">{doc.tenant.name} · v{doc.version}</span>
          <div className="flex gap-2">
            <button className="btn btn-ghost !py-1.5" onClick={() => setParams({ lang: lang === 'bg' ? 'en' : 'bg' })}>{lang === 'bg' ? 'EN' : 'BG'}</button>
            <button className="btn btn-primary !py-1.5" onClick={() => frame.current?.contentWindow?.print()}>Print / PDF</button>
          </div>
        </div>
      </div>
      <iframe
        ref={frame}
        title="Offer"
        srcDoc={doc.html}
        className="block w-full max-w-3xl mx-auto bg-white min-h-[calc(100vh-56px)]"
        sandbox="allow-same-origin allow-modals"
        onLoad={(e) => {
          const f = e.currentTarget
          f.style.height = `${(f.contentDocument?.documentElement.scrollHeight ?? 1200) + 20}px`
        }}
      />
    </div>
  )
}
