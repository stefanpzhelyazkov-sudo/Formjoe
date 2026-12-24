import { useEffect, useRef } from 'react'
import { COUNTRIES } from '../lib/countries'
import { CHAIN_SIZES, maySignUp, useWaitlist, VENUE_TYPES } from '../lib/launch'

/**
 * Until launch, every "Start free" button on the homepage opens this instead of the sign-up page.
 * The buttons stay ordinary links to /app/signup, which shows the same form without JavaScript here.
 */
export function Waitlist() {
  const box = useRef<HTMLDialogElement>(null)
  const { f, set, submit, status, error } = useWaitlist()
  useEffect(() => {
    if (maySignUp()) return
    const open = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href="/app/signup"]')
      if (!a || !box.current?.showModal || e.metaKey || e.ctrlKey) return
      e.preventDefault()
      box.current.showModal()
    }
    document.addEventListener('click', open)
    return () => document.removeEventListener('click', open)
  }, [])
  const close = () => box.current?.close()
  return (
    <dialog className="s-dlg" ref={box} aria-labelledby="wl-t" onClick={(e) => e.target === box.current && close()}>
      <div className="s-dlgin">
        <button className="s-x" type="button" aria-label="Close" onClick={close}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#111" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M4 4 L16 16 M16 4 L4 16" />
          </svg>
        </button>
        <span className="s-dlgav" aria-hidden>
          <svg width="26" height="26" viewBox="0 0 20 20">
            <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
            <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
          </svg>
        </span>
        {status === 'done' ? (
          <div role="status">
            <h2 id="wl-t">You’re on the list.</h2>
            <p>Thank you. We’ll be in touch as soon as we open.</p>
            <button className="s-btn s-az" type="button" onClick={close}>
              Back to the page
            </button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <h2 id="wl-t">Almost ready for guests</h2>
            <p>We’re still putting the finishing touches to FormJoe. Leave your details and we’ll get back to you once we launch.</p>
            <div className="s-two">
              <label>
                Your name
                <input type="text" name="name" autoComplete="name" required maxLength={120} value={f.name} onChange={set('name')} />
              </label>
              <label>
                Venue name
                <input
                  type="text"
                  name="venueName"
                  autoComplete="organization"
                  required
                  maxLength={120}
                  value={f.venueName}
                  onChange={set('venueName')}
                />
              </label>
            </div>
            <label>
              Email
              <input type="email" name="email" autoComplete="email" required maxLength={254} value={f.email} onChange={set('email')} />
            </label>
            <label>
              <span>
                Phone <i>if you’d like a call</i>
              </span>
              <input type="tel" name="phone" autoComplete="tel" maxLength={30} value={f.phone} onChange={set('phone')} />
            </label>
            <label>
              Type of venue
              <select name="venueType" required value={f.venueType} onChange={set('venueType')}>
                <option value="" disabled>
                  Choose one
                </option>
                {VENUE_TYPES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            {f.venueType === 'hotel_chain' && (
              <label className="s-more">
                How many hotels?
                <select name="chainSize" required value={f.chainSize} onChange={set('chainSize')}>
                  <option value="" disabled>
                    Choose one
                  </option>
                  {CHAIN_SIZES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="s-two s-wide">
              <label>
                Country
                <select name="country" required value={f.country} onChange={set('country')}>
                  <option value="" disabled>
                    Choose
                  </option>
                  {COUNTRIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                City
                <input
                  type="text"
                  name="city"
                  autoComplete="address-level2"
                  required
                  maxLength={120}
                  value={f.city}
                  onChange={set('city')}
                />
              </label>
            </div>
            <input
              className="s-hp"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden
              value={f.website}
              onChange={set('website')}
            />
            {error && (
              <p className="s-err" role="alert">
                {error}
              </p>
            )}
            <button className="s-btn s-az" type="submit" disabled={status === 'busy'}>
              {status === 'busy' ? 'Sending' : 'Let me know'}
            </button>
            <p className="s-fine">
              We’ll only use this to contact you about FormJoe. <a href="/privacy">Privacy Policy</a>
            </p>
          </form>
        )}
      </div>
    </dialog>
  )
}
