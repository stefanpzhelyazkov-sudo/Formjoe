import { useState } from 'react'
import { Wordmark } from '../ui/brand'
import { PRIVACY, PRIVACY_DATE } from './privacy'

/** Terms and Privacy. The Privacy text lives in privacy.ts; the Terms text must still come from the business. */
export function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const [lang, setLang] = useState<'en' | 'bg'>(() => (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('bg') ? 'bg' : 'en'))
  return (
    <div className="max-w-2xl mx-auto px-6 py-10 sm:py-16 space-y-4">
      <a href="/" aria-label="FormJoe, home" className="inline-block mb-4"><Wordmark size={30} /></a>
      {kind === 'terms' ? (
        <>
          <h1 className="font-display text-4xl">Terms of Service</h1>
          <p className="text-soft">These terms govern the use of FormJoe by venues and their clients. The full text is being finalised.</p>
          <p className="text-soft">Questions: <a className="underline" href="mailto:hello@formjoe.com">hello@formjoe.com</a></p>
        </>
      ) : (
        <article lang={lang}>
          <div className="flex gap-2 mb-6" role="group" aria-label="Language">
            {(['en', 'bg'] as const).map((l) => (
              <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={`rounded-full border-2 border-ink px-4 min-h-[44px] text-sm font-semibold ${lang === l ? 'bg-ink text-white' : 'bg-white'}`}>
                {l === 'en' ? 'English' : 'Български'}
              </button>
            ))}
          </div>
          <h1 className="font-display text-4xl">{lang === 'en' ? 'Privacy Policy' : 'Политика за поверителност'}</h1>
          <p className="text-soft mt-2">{lang === 'en' ? 'Last updated' : 'Последна промяна'}: {PRIVACY_DATE[lang]}</p>
          {PRIVACY[lang].map((s) => (
            <section key={s.title} className="mt-9 space-y-3 leading-7">
              <h2 className="font-display text-2xl">{s.title}</h2>
              {s.body.map((b, i) =>
                Array.isArray(b) ? (
                  <ul key={i} className="list-disc pl-5 space-y-2">{b.map((x) => <li key={x}>{x}</li>)}</ul>
                ) : (
                  <p key={i}>{b}</p>
                ),
              )}
            </section>
          ))}
        </article>
      )}
    </div>
  )
}
