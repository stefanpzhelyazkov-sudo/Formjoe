/**
 * The sections of the FormJoe homepage, top to bottom. Each gets `v`, the values worked out in
 * Home.tsx (state, handlers, sample event). Styles: site.css. Every class there starts with `s-`
 * so nothing mixes with the app's own .btn, .chip or .tab.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { IMG } from './data'

type Props = { v: any }

export function Header({ v }: Props) {
  return (
    <header style={{ position: 'sticky', top: '0', zIndex: '30', background: '#EEF0F4' }}>
      <div
        className="s-wrap"
        style={{
          paddingTop: '14px',
          paddingBottom: '14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '24px',
        }}
      >
        <a href="#top" aria-label="FormJoe, home" style={{ textDecoration: 'none' }}>
          <span className="s-wm" style={{ fontSize: '31px', color: '#111111' }}>
            form<i>joe</i>
            <svg width="12" height="12" viewBox="0 0 20 20" aria-hidden style={{ margin: '0 0 3px 2px' }}>
              <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
              <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
            </svg>
          </span>
        </a>
        <nav className="s-navlinks" aria-label="Main" style={{ display: 'flex', gap: '32px', fontSize: '16px', fontWeight: '600' }}>
          <a href="#demo" style={{ textDecoration: 'none' }}>
            Try it
          </a>
          <a href="#platform" style={{ textDecoration: 'none' }}>
            How it works
          </a>
          <a href="#pricing" style={{ textDecoration: 'none' }}>
            Pricing
          </a>
          <a href="#questions" style={{ textDecoration: 'none' }}>
            FAQ
          </a>
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <a
            className="s-signin"
            href="/app/login"
            style={{ fontSize: '16px', fontWeight: '600', textDecoration: 'none', padding: '10px 8px' }}
          >
            Sign in
          </a>
          <a className="s-btn s-wh" href="/app/signup">
            Start free
          </a>
          <button className="s-burger" type="button" aria-label="Menu" aria-expanded={v.menuOpen} onClick={v.toggleMenu}>
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#111111"
              strokeWidth="1.75"
              strokeLinecap="round"
              aria-hidden
            >
              <path d={v.burgerPath} />
            </svg>
          </button>
        </div>
      </div>
      {v.menuOpen && (
        <>
          <nav
            aria-label="Menu"
            style={{ display: 'flex', flexDirection: 'column', padding: '4px 20px 20px', fontSize: '19px', fontWeight: '600' }}
          >
            <a href="#demo" onClick={v.toggleMenu} style={{ padding: '13px 0', textDecoration: 'none', borderBottom: '1px solid #D5D9E0' }}>
              Try it
            </a>
            <a
              href="#platform"
              onClick={v.toggleMenu}
              style={{ padding: '13px 0', textDecoration: 'none', borderBottom: '1px solid #D5D9E0' }}
            >
              How it works
            </a>
            <a
              href="#pricing"
              onClick={v.toggleMenu}
              style={{ padding: '13px 0', textDecoration: 'none', borderBottom: '1px solid #D5D9E0' }}
            >
              Pricing
            </a>
            <a
              href="#questions"
              onClick={v.toggleMenu}
              style={{ padding: '13px 0', textDecoration: 'none', borderBottom: '1px solid #D5D9E0' }}
            >
              FAQ
            </a>
            <a href="/app/login" style={{ padding: '13px 0', textDecoration: 'none' }}>
              Sign in
            </a>
          </nav>
        </>
      )}
    </header>
  )
}

export function Hero({ v }: Props) {
  return (
    <section style={{ position: 'relative', overflow: 'hidden', padding: 'clamp(36px, 4.6cqw, 64px) 0 clamp(64px, 8cqw, 112px)' }}>
      <div
        className="s-side"
        style={{ maxWidth: '1440px', margin: '0 auto', position: 'absolute', left: '0', right: '0', top: '0', height: '520px' }}
      >
        <div className="s-pic s-fl" aria-hidden style={{ left: '3%', top: '48px', width: '204px', height: '254px', rotate: '-6deg' }}>
          <img
            src={IMG('couple')}
            alt=""
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
            decoding="async"
          />
        </div>
        <div className="s-pic s-fl s-f2" aria-hidden style={{ left: '13%', top: '258px', width: '168px', height: '200px', rotate: '5deg' }}>
          <img
            src={IMG('starter')}
            alt=""
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
            decoding="async"
          />
        </div>
        <div className="s-pic s-fl s-f3" aria-hidden style={{ right: '3%', top: '40px', width: '204px', height: '254px', rotate: '6deg' }}>
          <img
            src={IMG('toast-tall')}
            alt=""
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
            decoding="async"
          />
        </div>
        <div
          className="s-pic s-fl s-f4"
          aria-hidden
          style={{ right: '13%', top: '262px', width: '168px', height: '200px', rotate: '-5deg' }}
        >
          <img
            src={IMG('grand-tall')}
            alt=""
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
            decoding="async"
          />
        </div>
      </div>
      <div className="s-wrap" style={{ position: 'relative' }}>
        <div className="s-hero">
          <h1
            className="s-up"
            style={{
              margin: '0',
              fontFamily: 'var(--s-serif)',
              fontWeight: '600',
              fontSize: 'clamp(46px, 6cqw, 84px)',
              lineHeight: '1',
              letterSpacing: '-0.035em',
              textWrap: 'balance',
            }}
          >
            Sell events without the 28 emails
          </h1>
          <p
            className="s-up"
            style={{
              margin: '22px 0 28px',
              maxWidth: '500px',
              fontSize: 'clamp(18px, 1.5cqw, 20px)',
              textWrap: 'pretty',
              animationDelay: '.1s',
            }}
          >
            Your clients see the halls, choose the menus, get the price and pay the deposit on one link. Joe answers everything in between.
          </p>
          <div
            className="s-up"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '12px',
              animationDelay: '.2s',
            }}
          >
            <a className="s-btn s-az" href="/app/signup" style={{ minHeight: '52px', padding: '0 26px', fontSize: '17px' }}>
              Start free for 30 days
            </a>
            <a className="s-btn s-wh" href="#demo" style={{ minHeight: '52px', padding: '0 22px', fontSize: '17px' }}>
              Try it as a client
            </a>
          </div>
        </div>
        <div className="s-strip" aria-hidden>
          <div className="s-pic" aria-hidden style={{ width: '104px', height: '132px', rotate: '-5deg' }}>
            <img
              src={IMG('couple')}
              alt=""
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
              decoding="async"
            />
          </div>
          <div className="s-pic" aria-hidden style={{ width: '104px', height: '132px', rotate: '4deg' }}>
            <img
              src={IMG('toast-tall')}
              alt=""
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
              decoding="async"
            />
          </div>
          <div className="s-pic" aria-hidden style={{ width: '104px', height: '132px', rotate: '-3deg' }}>
            <img
              src={IMG('starter')}
              alt=""
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
              decoding="async"
            />
          </div>
        </div>
        <div id="demo">
          <div className="s-demo" data-demo="" onPointerDown={v.takeOver}>
            <div className="s-dtop">
              <div className="s-dme">
                <span className="s-av">
                  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                    <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                    <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                  </svg>
                  <i></i>
                </span>
                <p>
                  <b>Joe</b>
                  <span>Lumen House</span>
                </p>
              </div>
              <div className="s-dtabs">
                <button
                  type="button"
                  className="s-dtab"
                  aria-current={v.d0.cur}
                  onClick={v.d0.go}
                  style={{ background: v.d0.bg, color: v.d0.fg }}
                >
                  Event
                </button>
                <button
                  type="button"
                  className="s-dtab"
                  aria-current={v.d1.cur}
                  onClick={v.d1.go}
                  style={{ background: v.d1.bg, color: v.d1.fg }}
                >
                  Hall
                </button>
                <button
                  type="button"
                  className="s-dtab"
                  aria-current={v.d2.cur}
                  onClick={v.d2.go}
                  style={{ background: v.d2.bg, color: v.d2.fg }}
                >
                  Menus
                </button>
                <button
                  type="button"
                  className="s-dtab"
                  aria-current={v.d3.cur}
                  onClick={v.d3.go}
                  style={{ background: v.d3.bg, color: v.d3.fg }}
                >
                  Extras
                </button>
                <button
                  type="button"
                  className="s-dtab"
                  aria-current={v.d4.cur}
                  onClick={v.d4.go}
                  style={{ background: v.d4.bg, color: v.d4.fg }}
                >
                  Offer
                </button>
              </div>
              <span className="s-sm s-dwho">{v.who}</span>
            </div>
            <div className="s-dbody">
              <div className="s-dmain">
                <p className="s-sro" aria-live="polite">
                  {v.dLive}
                </p>
                {v.is0 && (
                  <>
                    <div className="s-talk s-long">
                      <p className="s-bb s-me">{v.dSaid}</p>
                      <div className="s-jr">
                        <span className="s-av">
                          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                            <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                            <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                          </svg>
                        </span>
                        <div className="s-bb s-jo">
                          <span className="s-dots" aria-hidden>
                            <i></i>
                            <i></i>
                            <i></i>
                          </span>
                          <p>{v.dJoe}</p>
                        </div>
                      </div>
                      <div className="s-jr s-two">
                        <span className="s-av"></span>
                        <div className="s-bb s-jo">
                          <p>{v.dAsk}</p>
                        </div>
                      </div>
                    </div>
                    <div className="s-att">
                      <div className="s-grid4 s-pop s-g3">
                        {v.evCards.map((c: any, i: number) => (
                          <button
                            key={i}
                            className="s-tile"
                            type="button"
                            aria-pressed={c.on}
                            onClick={c.pick}
                            style={{ borderColor: c.line }}
                          >
                            <img
                              src={c.img}
                              alt=""
                              style={{ display: 'block', width: '100%', height: '150px', objectFit: 'cover' }}
                              decoding="async"
                            />
                            <span className="s-tc" style={{ background: c.bg }}>
                              <b>{c.name}</b>
                              <span>{c.sub}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                {v.is1 && (
                  <>
                    <div className="s-talk">
                      <p className="s-bb s-me">{v.dSaid}</p>
                      <div className="s-jr">
                        <span className="s-av">
                          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                            <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                            <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                          </svg>
                        </span>
                        <div className="s-bb s-jo">
                          <span className="s-dots" aria-hidden>
                            <i></i>
                            <i></i>
                            <i></i>
                          </span>
                          <p>{v.dJoe}</p>
                        </div>
                      </div>
                    </div>
                    <div className="s-att">
                      <div className="s-grid4 s-pop s-g3">
                        {v.hallCards.map((c: any, i: number) => (
                          <button
                            key={i}
                            className="s-tile"
                            type="button"
                            aria-pressed={c.on}
                            onClick={c.pick}
                            style={{ borderColor: c.line }}
                          >
                            <img
                              src={c.img}
                              alt=""
                              style={{ display: 'block', width: '100%', height: '250px', objectFit: 'cover' }}
                              decoding="async"
                            />
                            <span className="s-tc" style={{ background: c.bg }}>
                              <b>{c.name}</b>
                              <span>{c.sub}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                {v.is2 && (
                  <>
                    <div className="s-talk">
                      <p className="s-bb s-me">{v.dSaid}</p>
                      <div className="s-jr">
                        <span className="s-av">
                          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                            <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                            <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                          </svg>
                        </span>
                        <div className="s-bb s-jo">
                          <span className="s-dots" aria-hidden>
                            <i></i>
                            <i></i>
                            <i></i>
                          </span>
                          <p>{v.dJoe}</p>
                        </div>
                      </div>
                    </div>
                    <div className="s-att">
                      <div className="s-grid4 s-pop">
                        {v.foodCards.map((c: any, i: number) => (
                          <button
                            key={i}
                            className="s-tile"
                            type="button"
                            aria-pressed={c.on}
                            onClick={c.pick}
                            style={{ borderColor: c.line }}
                          >
                            <img
                              src={c.img}
                              alt=""
                              style={{ display: 'block', width: '100%', height: '220px', objectFit: 'cover' }}
                              decoding="async"
                            />
                            <span className="s-tc" style={{ background: c.bg }}>
                              <b>{c.name}</b>
                              <span>{c.sub}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                {v.is3 && (
                  <>
                    <div className="s-talk">
                      <p className="s-bb s-me">{v.dSaid}</p>
                      <div className="s-jr">
                        <span className="s-av">
                          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                            <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                            <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                          </svg>
                        </span>
                        <div className="s-bb s-jo">
                          <span className="s-dots" aria-hidden>
                            <i></i>
                            <i></i>
                            <i></i>
                          </span>
                          <p>{v.dJoe}</p>
                        </div>
                      </div>
                    </div>
                    <div className="s-att">
                      <div className="s-grid4 s-pop">
                        {v.exCards.map((c: any, i: number) => (
                          <button
                            key={i}
                            className="s-tile"
                            type="button"
                            aria-pressed={c.on}
                            onClick={c.pick}
                            style={{ borderColor: c.line }}
                          >
                            <img
                              src={c.img}
                              alt=""
                              style={{ display: 'block', width: '100%', height: '220px', objectFit: 'cover' }}
                              decoding="async"
                            />
                            <span className="s-tc" style={{ background: c.bg }}>
                              <b>{c.name}</b>
                              <span>{c.sub}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
                {v.is4 && (
                  <>
                    <div className="s-talk">
                      <p className="s-bb s-me">{v.dSaid}</p>
                      <div className="s-jr">
                        <span className="s-av">
                          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                            <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                            <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                          </svg>
                        </span>
                        <div className="s-bb s-jo">
                          <span className="s-dots" aria-hidden>
                            <i></i>
                            <i></i>
                            <i></i>
                          </span>
                          <p>{v.dJoe}</p>
                        </div>
                      </div>
                    </div>
                    <div className="s-att">
                      <div className="s-pay s-pop">
                        <img
                          src={v.hallImg}
                          alt=""
                          style={{
                            display: 'block',
                            width: '100%',
                            height: '100%',
                            minHeight: '160px',
                            maxHeight: '330px',
                            objectFit: 'cover',
                          }}
                          decoding="async"
                        />
                        <div style={{ padding: '26px' }}>
                          <p className="s-cap">Approved by Maria at Lumen House</p>
                          <p className="s-ttl" style={{ fontSize: '30px' }}>
                            {v.evTitle}, 12 June
                          </p>
                          <div className="s-ln">
                            <span>Total incl. VAT</span>
                            <b>{v.dTotal}</b>
                          </div>
                          <div className="s-ln">
                            <span>Deposit today, 50%</span>
                            <b>{v.dDep}</b>
                          </div>
                          <p className="s-cap" style={{ margin: '10px 0 0' }}>
                            Accepting also accepts the venue’s terms.
                          </p>
                        </div>
                      </div>
                    </div>
                  </>
                )}
                {v.is5 && (
                  <>
                    <div className="s-talk">
                      <p className="s-bb s-me">{v.dSaid}</p>
                      <div className="s-jr">
                        <span className="s-av">
                          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                            <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                            <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                          </svg>
                        </span>
                        <div className="s-bb s-jo">
                          <span className="s-dots" aria-hidden>
                            <i></i>
                            <i></i>
                            <i></i>
                          </span>
                          <p>{v.dJoe}</p>
                        </div>
                      </div>
                    </div>
                    <div className="s-att">
                      <div className="s-done s-pop">
                        <span className="s-okay">
                          <svg
                            width="34"
                            height="34"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="#111111"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden
                          >
                            <path d="M5 12.5 L10 17.5 L19 7" />
                          </svg>
                        </span>
                        <p className="s-ttl" style={{ margin: '0', fontSize: '36px' }}>
                          12 June is locked
                        </p>
                        <p style={{ margin: '0', maxWidth: '420px' }}>
                          Deposit received. The kitchen and the floor have their sheets, and nobody wrote an email.
                        </p>
                      </div>
                    </div>
                  </>
                )}
                {v.is0 && (
                  <>
                    <div className="s-comp">
                      <p>
                        <span>Your reply</span>
                        <b>
                          <span className="s-typed">{v.dReply}</span>
                        </b>
                      </p>
                      <button className="s-btn s-az" type="button" onClick={v.dNext}>
                        {v.nextLabel}
                      </button>
                    </div>
                  </>
                )}
                {v.is1 && (
                  <>
                    <div className="s-comp">
                      <p>
                        <span>Your reply</span>
                        <b>
                          <span className="s-typed">{v.dReply}</span>
                        </b>
                      </p>
                      <button className="s-btn s-az" type="button" onClick={v.dNext}>
                        {v.nextLabel}
                      </button>
                    </div>
                  </>
                )}
                {v.is2 && (
                  <>
                    <div className="s-comp">
                      <p>
                        <span>Your reply</span>
                        <b>
                          <span className="s-typed">{v.dReply}</span>
                        </b>
                      </p>
                      <button className="s-btn s-az" type="button" onClick={v.dNext}>
                        {v.nextLabel}
                      </button>
                    </div>
                  </>
                )}
                {v.is3 && (
                  <>
                    <div className="s-comp">
                      <p>
                        <span>Your reply</span>
                        <b>
                          <span className="s-typed">{v.dReply}</span>
                        </b>
                      </p>
                      <button className="s-btn s-az" type="button" onClick={v.dNext}>
                        {v.nextLabel}
                      </button>
                    </div>
                  </>
                )}
                {v.is4 && (
                  <>
                    <div className="s-comp">
                      <p>
                        <span>Your reply</span>
                        <b>
                          <span className="s-typed">{v.dReply}</span>
                        </b>
                      </p>
                      <button className="s-btn s-az" type="button" onClick={v.dNext}>
                        {v.nextLabel}
                      </button>
                    </div>
                  </>
                )}
                {v.is5 && (
                  <>
                    <div style={{ marginTop: 'auto', textAlign: 'center' }}>
                      <button className="s-btn s-wh" type="button" onClick={v.dNext} style={{ minHeight: '52px', padding: '0 26px' }}>
                        Plan another
                      </button>
                    </div>
                  </>
                )}
              </div>
              <div className="s-drail">
                <p className="s-cap">
                  {v.evTitle}, {v.dg} guests
                </p>
                <div className="s-rlines">
                  {v.dLines.map((l: any, i: number) => (
                    <div key={i} className="s-ln s-pop">
                      <span>{l.label}</span>
                      <b>{l.amount}</b>
                    </div>
                  ))}
                </div>
                <div className="s-sum">
                  <span>Total incl. VAT</span>
                  <b className={v.dCl}>{v.dTotal}</b>
                </div>
                <div className="s-meter">
                  <p
                    style={{
                      margin: '0',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      gap: '10px',
                      lineHeight: '1.25',
                    }}
                  >
                    <b>Emails you didn’t write</b>
                    <b style={{ fontFamily: 'var(--s-serif)', fontSize: '34px', lineHeight: '1' }}>{v.saved}</b>
                  </p>
                  <div className="s-ticks" aria-hidden>
                    <i style={{ background: v.k0 }}></i>
                    <i style={{ background: v.k1 }}></i>
                    <i style={{ background: v.k2 }}></i>
                    <i style={{ background: v.k3 }}></i>
                    <i style={{ background: v.k4 }}></i>
                    <i style={{ background: v.k5 }}></i>
                    <i style={{ background: v.k6 }}></i>
                    <i style={{ background: v.k7 }}></i>
                    <i style={{ background: v.k8 }}></i>
                    <i style={{ background: v.k9 }}></i>
                    <i style={{ background: v.k10 }}></i>
                    <i style={{ background: v.k11 }}></i>
                    <i style={{ background: v.k12 }}></i>
                    <i style={{ background: v.k13 }}></i>
                    <i style={{ background: v.k14 }}></i>
                    <i style={{ background: v.k15 }}></i>
                    <i style={{ background: v.k16 }}></i>
                    <i style={{ background: v.k17 }}></i>
                    <i style={{ background: v.k18 }}></i>
                    <i style={{ background: v.k19 }}></i>
                    <i style={{ background: v.k20 }}></i>
                    <i style={{ background: v.k21 }}></i>
                    <i style={{ background: v.k22 }}></i>
                    <i style={{ background: v.k23 }}></i>
                    <i style={{ background: v.k24 }}></i>
                    <i style={{ background: v.k25 }}></i>
                    <i style={{ background: v.k26 }}></i>
                    <i style={{ background: v.k27 }}></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export function Questions({ v }: Props) {
  return (
    <section aria-label="Questions Joe answers" style={{ overflow: 'hidden', padding: '0 0 clamp(64px, 8cqw, 112px)' }}>
      <div className="s-mq">
        <div className="s-mqi">
          <span className="s-q">How much for 80 people on a Friday?</span>
          <span className="s-q">Is the terrace free in June?</span>
          <span className="s-q">Can half of us have the vegetarian menu?</span>
          <span className="s-q">Do you have a projector?</span>
          <span className="s-q">Could we stay until two?</span>
          <span className="s-q">What if it rains?</span>
          <span className="s-q">Is there a room for the band?</span>
          <span className="s-q">How big is the deposit?</span>
        </div>
        <div className="s-mqi" aria-hidden>
          <span className="s-q">How much for 80 people on a Friday?</span>
          <span className="s-q">Is the terrace free in June?</span>
          <span className="s-q">Can half of us have the vegetarian menu?</span>
          <span className="s-q">Do you have a projector?</span>
          <span className="s-q">Could we stay until two?</span>
          <span className="s-q">What if it rains?</span>
          <span className="s-q">Is there a room for the band?</span>
          <span className="s-q">How big is the deposit?</span>
        </div>
      </div>
    </section>
  )
}

export function TwoWays({ v }: Props) {
  return (
    <section id="film" style={{ background: '#111111', color: '#FFFFFF', overflow: 'hidden' }}>
      <div className="s-wrap" data-mail="" style={{ paddingTop: 'clamp(72px, 8cqw, 112px)', paddingBottom: 'clamp(72px, 8cqw, 112px)' }}>
        <div className="s-mhead">
          <h2 className="s-h2" style={{ flex: '1 1 520px', maxWidth: '800px' }}>
            The same event, booked two ways
          </h2>
          <button className="s-btn s-wh" type="button" onClick={v.replay} style={{ minHeight: '50px', color: '#111111' }}>
            Play it again
          </button>
        </div>
        <div className="s-race" data-race="">
          <div className="s-lane" style={{ background: '#EEF0F4', color: '#111111' }}>
            <div className="s-lhead">
              <b className="s-mcount">{v.mc}</b>
              <p>
                <b>emails</b>
                <span>the usual way</span>
              </p>
            </div>
            <div className="s-thread" aria-label="Emails between a client and a venue">
              {v.thread.map((e: any, i: number) => (
                <div key={i} className="s-mail s-pop" style={{ alignSelf: e.side, background: e.bg }}>
                  <span>{e.who}</span>
                  <b>{e.t}</b>
                </div>
              ))}
            </div>
            <p className="s-lfoot" style={{ background: '#FFFFFF' }}>
              {v.leftNote}
            </p>
          </div>
          <div className="s-lane" style={{ background: '#2F6BFF', color: '#FFFFFF' }}>
            <div className="s-lhead">
              <b className="s-mcount">1</b>
              <p>
                <b>link</b>
                <span>with Joe</span>
              </p>
            </div>
            <div className="s-linkui" data-link="">
              <p className="s-addr">formjoe.com/lumen-house</p>
              <div className="s-crow">
                <p className="s-cap">Hall</p>
                <div className="s-copts">
                  <div className="s-copt" data-c="ch0" style={{ borderColor: v.ch0.line, background: v.ch0.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('boardroom')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Boardroom</b>
                      <span>35 guests</span>
                    </p>
                  </div>
                  <div className="s-copt" data-c="ch1" style={{ borderColor: v.ch1.line, background: v.ch1.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('vivaldi')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Vivaldi Hall</b>
                      <span>{v.hallSub}</span>
                    </p>
                  </div>
                  <div className="s-copt" data-c="ch2" style={{ borderColor: v.ch2.line, background: v.ch2.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('grand')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Grand Hall</b>
                      <span>300 guests</span>
                    </p>
                  </div>
                </div>
                {v.ddHall && (
                  <>
                    <div className="s-dd">
                      <p className="s-cap">How should we set it up?</p>
                      <div className="s-opt" data-c="l0" style={{ borderColor: v.l0.line, background: v.l0.bg }}>
                        <b>Round tables</b>
                        <span>up to 96</span>
                      </div>
                      <div className="s-opt" data-c="l1" style={{ borderColor: v.l1.line, background: v.l1.bg }}>
                        <b>Long tables</b>
                        <span>up to 110</span>
                      </div>
                      <div className="s-opt" data-c="l2" style={{ borderColor: v.l2.line, background: v.l2.bg }}>
                        <b>Standing</b>
                        <span>up to 120</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
              <div className="s-crow">
                <p className="s-cap">Menu</p>
                <div className="s-copts">
                  <div className="s-copt" data-c="cm0" style={{ borderColor: v.cm0.line, background: v.cm0.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('drinks')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Drinks</b>
                      <span>€18 a guest</span>
                    </p>
                  </div>
                  <div className="s-copt" data-c="cm1" style={{ borderColor: v.cm1.line, background: v.cm1.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('dish')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Dinner</b>
                      <span>{v.menuSub}</span>
                    </p>
                  </div>
                  <div className="s-copt" data-c="cm2" style={{ borderColor: v.cm2.line, background: v.cm2.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('pastry')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Coffee</b>
                      <span>€9 a guest</span>
                    </p>
                  </div>
                </div>
                {v.ddMenu && (
                  <>
                    <div className="s-dd">
                      <p className="s-cap">Which dinner?</p>
                      <div className="s-opt" data-c="q0" style={{ borderColor: v.q0.line, background: v.q0.bg }}>
                        <b>Set menu</b>
                        <span>three courses</span>
                      </div>
                      <div className="s-opt" data-c="q1" style={{ borderColor: v.q1.line, background: v.q1.bg }}>
                        <b>Build your own</b>
                        <span>choose each course</span>
                      </div>
                    </div>
                  </>
                )}
                {v.ddBuild && (
                  <>
                    <div className="s-dd">
                      <p className="s-cap">Build your own, €48 a guest</p>
                      <div className="s-crs">
                        <span>Starter</span>
                        <div className="s-opt" data-c="b0" style={{ borderColor: v.b0.line, background: v.b0.bg }}>
                          <b>Burrata</b>
                        </div>
                        <div className="s-opt">
                          <b>Tartare</b>
                        </div>
                      </div>
                      <div className="s-crs">
                        <span>Main</span>
                        <div className="s-opt" data-c="b1" style={{ borderColor: v.b1.line, background: v.b1.bg }}>
                          <b>Sea bass</b>
                        </div>
                        <div className="s-opt">
                          <b>Lamb</b>
                        </div>
                      </div>
                      <div className="s-crs">
                        <span>Dessert</span>
                        <div className="s-opt" data-c="b2" style={{ borderColor: v.b2.line, background: v.b2.bg }}>
                          <b>Tiramisu</b>
                        </div>
                        <div className="s-opt">
                          <b>Pavlova</b>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
              <div className="s-crow">
                <p className="s-cap">Extras</p>
                <div className="s-copts">
                  <div className="s-copt" data-c="cx0" style={{ borderColor: v.cx0.line, background: v.cx0.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('music')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Live duo</b>
                      <span>€450</span>
                    </p>
                  </div>
                  <div className="s-copt" data-c="cx1" style={{ borderColor: v.cx1.line, background: v.cx1.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('flowers')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Flowers</b>
                      <span>€280</span>
                    </p>
                  </div>
                  <div className="s-copt" data-c="cx2" style={{ borderColor: v.cx2.line, background: v.cx2.bg }}>
                    <div className="s-cimg">
                      <img
                        src={IMG('lights')}
                        alt=""
                        loading="lazy"
                        style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
                      />
                    </div>
                    <p>
                      <b>Lights</b>
                      <span>€150</span>
                    </p>
                  </div>
                </div>
              </div>
              <div className="s-cpay">
                <p style={{ margin: '0' }}>
                  <span className="s-sm">Total, 64 guests</span>
                  <b className={v.cCls} style={{ fontFamily: 'var(--s-serif)', fontSize: '28px', lineHeight: '1.1', borderRadius: '4px' }}>
                    {v.cTotal}
                  </b>
                </p>
                <span className="s-btn" data-c="pay" style={{ background: v.cPayBg, color: v.cPayFg }}>
                  {v.cPay}
                </span>
              </div>
              <svg className="s-cur" data-cur="" width="34" height="34" viewBox="0 0 24 24" aria-hidden>
                <path
                  d="M5 2.5 L19.5 12 L12.6 13.2 L16.4 20.6 L13.4 22 L9.8 14.6 L5 19 Z"
                  fill="#111111"
                  stroke="#FFFFFF"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <p className="s-lfoot" style={{ background: v.rBg, color: '#111111' }}>
              {v.rightNote}
            </p>
          </div>
        </div>
        <p style={{ margin: '32px 0 0', maxWidth: '680px', fontSize: '18px', color: '#D5D9E0' }}>
          At Kitchen59, the Sofia hotel where Joe was born, it took 28 emails on average before an event was locked.
        </p>
      </div>
    </section>
  )
}

export function Events({ v }: Props) {
  return (
    <section className="s-wheel" aria-label="Events Joe can plan" style={{ background: '#111111', color: '#FFFFFF' }}>
      {v.shots.map((p: any, i: number) => (
        <img
          loading="lazy"
          key={i}
          className="s-shot"
          src={p.src}
          alt=""
          style={{ opacity: p.o, transform: `scale(${p.z})` }}
          decoding="async"
        />
      ))}
      <div className="s-shade"></div>
      <div className="s-wrap s-wtext">
        <span className="s-wy">Your</span>
        <div className="s-wl">
          {v.words.map((x: any, i: number) => (
            <span key={i} className="s-ww" style={{ transform: `translateY(${x.y})`, opacity: x.o }}>
              {x.t}
            </span>
          ))}
        </div>
      </div>
      <div className="s-wrap s-wc">
        <div className={`s-wcard ${v.wCls}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
            <p className="s-ttl" style={{ margin: '0', fontSize: '32px' }}>
              {v.w.hall}
            </p>
            <span className="s-chip" style={{ background: v.w.chipBg }}>
              {v.w.chip}
            </span>
          </div>
          <p style={{ margin: '6px 0 16px', fontSize: '17px', color: '#4A4F5C' }}>
            {v.w.g} guests, {v.w.when}
          </p>
          {v.w.lines.map((l: any, i: number) => (
            <div key={i} className="s-ln">
              <span>{l.label}</span>
              <b>{l.amount}</b>
            </div>
          ))}
          <div className="s-sum" style={{ paddingBottom: '0' }}>
            <span>Total incl. VAT</span>
            <b>{v.w.total}</b>
          </div>
        </div>
      </div>
    </section>
  )
}

export function BothSides({ v }: Props) {
  return (
    <section className="s-wrap" style={{ paddingTop: 'clamp(72px, 9cqw, 128px)', paddingBottom: 'clamp(72px, 9cqw, 128px)' }}>
      <h2 className="s-h2 s-c">Good for both sides of the desk</h2>
      <p className="s-c s-lead">They decide for themselves. You stop typing the same answers.</p>
      <div className="s-duo">
        <div className="s-pane" style={{ background: '#FFC2D1' }}>
          <h3 className="s-h3">For the people booking</h3>
          <p>They look around, choose and change their mind at midnight, without waiting for a reply.</p>
          <div className="s-stage">
            <div className="s-ui" style={{ left: '0', top: '0', width: '370px' }}>
              <p className="s-cap">Their words</p>
              <p style={{ margin: '8px 0 14px', fontSize: '18px', lineHeight: '1.4' }}>
                Team day for 28, somewhere with daylight, coffee all day and a screen.
              </p>
              <span className="s-tag">28 guests</span> <span className="s-tag">Daylight</span> <span className="s-tag">Screen</span>
            </div>
            <div className="s-ui s-lift" style={{ left: '176px', top: '172px', width: '350px' }}>
              <p className="s-cap" style={{ marginBottom: '8px' }}>
                Joe’s choice
              </p>
              <div style={{ borderRadius: '10px', overflow: 'hidden' }}>
                <img
                  src={IMG('boardroom')}
                  alt=""
                  loading="lazy"
                  style={{ display: 'block', width: '100%', objectFit: 'cover', height: '150px' }}
                />
              </div>
              <div className="s-ln" style={{ border: '0' }}>
                <span>The Meeting Room, in rows</span>
                <b>€300</b>
              </div>
              <div className="s-ln">
                <span>Coffee and a screen</span>
                <b>€372</b>
              </div>
              <div className="s-sum">
                <span>Total</span>
                <b>€672</b>
              </div>
            </div>
          </div>
        </div>
        <div className="s-pane" style={{ background: '#111111', color: '#FFFFFF' }}>
          <h3 className="s-h3">For the people selling</h3>
          <p>Every enquiry arrives complete, priced and with the deposit on its way.</p>
          <div className="s-stage" style={{ color: '#111111' }}>
            <div className="s-ui" style={{ left: '0', top: '0', width: '390px' }}>
              <p className="s-cap" style={{ marginBottom: '6px' }}>
                This morning
              </p>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 0',
                  borderTop: '1px solid #E3E6EC',
                }}
              >
                <span style={{ lineHeight: '1.3' }}>
                  <b>Elena and Victor</b>
                  <span className="s-sm">Wedding dinner, 64</span>
                </span>
                <b>€5,654</b>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 0',
                  borderTop: '1px solid #E3E6EC',
                }}
              >
                <span style={{ lineHeight: '1.3' }}>
                  <b>Orbit Labs</b>
                  <span className="s-sm">Workshop, 18</span>
                </span>
                <b>€528</b>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 0',
                  borderTop: '1px solid #E3E6EC',
                }}
              >
                <span style={{ lineHeight: '1.3' }}>
                  <b>Harbour Bank</b>
                  <span className="s-sm">Conference, 140</span>
                </span>
                <b>€5,460</b>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 0',
                  borderTop: '1px solid #E3E6EC',
                }}
              >
                <span style={{ lineHeight: '1.3' }}>
                  <b>Nina K.</b>
                  <span className="s-sm">Birthday, 40</span>
                </span>
                <b>€2,120</b>
              </div>
            </div>
            <div className="s-ui s-lift" style={{ left: '200px', top: '236px', width: '320px' }}>
              <p className="s-ttl" style={{ margin: '0 0 4px' }}>
                Elena and Victor
              </p>
              <p className="s-cap" style={{ marginBottom: '14px' }}>
                12 June, date held for 7 days
              </p>
              <span className="s-chip" style={{ display: 'inline-block', background: '#DCEE45' }}>
                Deposit received
              </span>
              <p className="s-joe" style={{ marginTop: '14px', fontSize: '17px' }}>
                They added flowers last night. Nothing for you to do.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export function Platform({ v }: Props) {
  return (
    <section id="platform" style={{ position: 'relative', background: '#FFFFFF' }}>
      <div className="s-wrap" style={{ paddingTop: 'clamp(72px, 9cqw, 128px)' }}>
        <h2 className="s-h2" style={{ maxWidth: '820px' }}>
          Every question they email you, answered before they ask
        </h2>
      </div>
      <div className="s-wrap s-steps" style={{ paddingTop: '24px' }}>
        <div className="s-step" data-g="0" id="g0">
          <div className="s-say">
            <div className="s-fade">
              <p className="s-no">01</p>
              <h3 className="s-h3">“Can I see the halls?”</h3>
              <p style={{ margin: '12px 0 20px', maxWidth: '380px' }}>
                They see every space with real photos, sizes and setups. Move the guest count and Joe shows what is too small, too big or
                just right.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className="s-tag">Photos</span>
                <span className="s-tag">Capacities</span>
                <span className="s-tag">Free dates</span>
              </div>
            </div>
          </div>
          <div className="s-screen" data-s="" style={{ background: '#FFC2D1' }}>
            <div
              className="s-ui s-st"
              style={{
                left: '6%',
                right: '6%',
                top: '7%',
                bottom: '7%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <label htmlFor="gs" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <b style={{ fontSize: '18px' }}>How many of you?</b>
                  <b style={{ fontFamily: 'var(--s-serif)', fontSize: '34px', lineHeight: '1' }}>{v.gs}</b>
                </label>
                <input
                  id="gs"
                  type="range"
                  min="10"
                  max="250"
                  value={v.gs}
                  onChange={v.setGs}
                  style={{ width: '100%', height: '36px', margin: '4px 0 8px', accentColor: '#111111' }}
                />
              </div>
              <div
                className="s-st s-hr"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '16px',
                  padding: '12px 0 0',
                  borderTop: '1px solid #E3E6EC',
                  animationDelay: '150ms',
                }}
              >
                <div style={{ flex: 'none', width: '34%', maxWidth: '160px', borderRadius: '10px', overflow: 'hidden' }}>
                  <img
                    src={IMG('boardroom')}
                    alt="The Meeting Room"
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', aspectRatio: '3 / 2' }}
                  />
                </div>
                <span style={{ flex: '1', minWidth: '0', lineHeight: '1.35' }}>
                  <b>The Meeting Room</b>
                  <span className="s-sm">Rows or a boardroom, up to 35</span>
                </span>
                <span className="s-chip" style={{ background: v.vboardroom.bg }}>
                  {v.vboardroom.t}
                </span>
              </div>
              <div
                className="s-st s-hr"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '16px',
                  padding: '12px 0 0',
                  borderTop: '1px solid #E3E6EC',
                  animationDelay: '300ms',
                }}
              >
                <div style={{ flex: 'none', width: '34%', maxWidth: '160px', borderRadius: '10px', overflow: 'hidden' }}>
                  <img
                    src={IMG('vivaldi')}
                    alt="Vivaldi Hall"
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', aspectRatio: '3 / 2' }}
                  />
                </div>
                <span style={{ flex: '1', minWidth: '0', lineHeight: '1.35' }}>
                  <b>Vivaldi Hall</b>
                  <span className="s-sm">Dinner or standing, up to 120</span>
                </span>
                <span className="s-chip" style={{ background: v.vvivaldi.bg }}>
                  {v.vvivaldi.t}
                </span>
              </div>
              <div
                className="s-st s-hr"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '16px',
                  padding: '12px 0 0',
                  borderTop: '1px solid #E3E6EC',
                  animationDelay: '450ms',
                }}
              >
                <div style={{ flex: 'none', width: '34%', maxWidth: '160px', borderRadius: '10px', overflow: 'hidden' }}>
                  <img
                    src={IMG('grand')}
                    alt="The Grand Hall"
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', aspectRatio: '3 / 2' }}
                  />
                </div>
                <span style={{ flex: '1', minWidth: '0', lineHeight: '1.35' }}>
                  <b>The Grand Hall</b>
                  <span className="s-sm">Galas and conferences, up to 300</span>
                </span>
                <span className="s-chip" style={{ background: v.vgrand.bg }}>
                  {v.vgrand.t}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="s-step" data-g="0">
          <div className="s-say">
            <div className="s-fade">
              <p className="s-no">02</p>
              <h3 className="s-h3">“Can you send the menus?”</h3>
              <p style={{ margin: '12px 0 20px', maxWidth: '380px' }}>
                Catering, cocktails, coffee breaks: everything you serve is in front of them, with a picture and a price. They choose, and
                the total follows.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className="s-tag">Set menus</span>
                <span className="s-tag">Drinks</span>
                <span className="s-tag">Dietary needs</span>
              </div>
            </div>
          </div>
          <div className="s-screen" data-s="" style={{ background: '#DCEE45' }}>
            <div
              className="s-ui s-st"
              style={{
                left: '6%',
                right: '6%',
                top: '6%',
                bottom: '6%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <p className="s-joe" style={{ margin: '0 0 14px' }}>
                Here is everything we serve. Tap what you like.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
                <button
                  className="s-tile s-st"
                  type="button"
                  aria-pressed={v.m0.on}
                  onClick={v.m0.pick}
                  style={{ animationDelay: '150ms', borderColor: v.m0.line }}
                >
                  <img
                    src={IMG('drinks')}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100px' }}
                  />
                  <span className="s-tc" style={{ background: v.m0.bg }}>
                    <b>Welcome drinks</b>
                    <span>€18 a guest</span>
                  </span>
                </button>
                <button
                  className="s-tile s-st"
                  type="button"
                  aria-pressed={v.m1.on}
                  onClick={v.m1.pick}
                  style={{ animationDelay: '250ms', borderColor: v.m1.line }}
                >
                  <img
                    src={IMG('starter')}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100px' }}
                  />
                  <span className="s-tc" style={{ background: v.m1.bg }}>
                    <b>Chef’s starter</b>
                    <span>€12 a guest</span>
                  </span>
                </button>
                <button
                  className="s-tile s-st"
                  type="button"
                  aria-pressed={v.m2.on}
                  onClick={v.m2.pick}
                  style={{ animationDelay: '350ms', borderColor: v.m2.line }}
                >
                  <img
                    src={IMG('dish')}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100px' }}
                  />
                  <span className="s-tc" style={{ background: v.m2.bg }}>
                    <b>Three-course dinner</b>
                    <span>€48 a guest</span>
                  </span>
                </button>
                <button
                  className="s-tile s-st"
                  type="button"
                  aria-pressed={v.m3.on}
                  onClick={v.m3.pick}
                  style={{ animationDelay: '450ms', borderColor: v.m3.line }}
                >
                  <img
                    src={IMG('pastry')}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100px' }}
                  />
                  <span className="s-tc" style={{ background: v.m3.bg }}>
                    <b>Coffee and pastries</b>
                    <span>€9 a guest</span>
                  </span>
                </button>
              </div>
              <div style={{ marginTop: '14px' }}>
                <div className="s-ln">
                  <span>Vegetarian 8, gluten free 2</span>
                  <b>Same price</b>
                </div>
                <div className="s-sum" style={{ paddingBottom: '0' }}>
                  <span>Food and drinks, 64 guests</span>
                  <b className={v.mCls}>{v.mTotal}</b>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="s-step" data-g="0">
          <div className="s-say">
            <div className="s-fade">
              <p className="s-no">03</p>
              <h3 className="s-h3">“Do you have a DJ? And flowers?”</h3>
              <p style={{ margin: '12px 0 20px', maxWidth: '380px' }}>
                Every extra you offer is one tap away. Nobody has to ask what it costs, because the price is already there.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className="s-tag">Services</span>
                <span className="s-tag">Hotel rooms</span>
                <span className="s-tag">Live total</span>
              </div>
            </div>
          </div>
          <div className="s-screen" data-s="" style={{ background: '#DDE1E9' }}>
            <div className="s-ui s-st" style={{ left: '5%', top: '6%', width: '56%' }}>
              <label
                className="s-st"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '10px 0',
                  borderTop: '1px solid #E3E6EC',
                  cursor: 'pointer',
                  animationDelay: '150ms',
                }}
              >
                <span style={{ flex: 'none', width: '84px', borderRadius: '10px', overflow: 'hidden' }}>
                  <img
                    src={IMG('music')}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', height: '60px' }}
                  />
                </span>
                <span style={{ flex: '1', lineHeight: '1.3' }}>
                  <b>Live duo or DJ</b>
                  <span className="s-sm">€450</span>
                </span>
                <input
                  type="checkbox"
                  checked={v.x0.on}
                  onChange={v.x0.pick}
                  style={{ flex: 'none', width: '24px', height: '24px', margin: '0', accentColor: '#111111' }}
                />
              </label>
              <label
                className="s-st"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '10px 0',
                  borderTop: '1px solid #E3E6EC',
                  cursor: 'pointer',
                  animationDelay: '250ms',
                }}
              >
                <span style={{ flex: 'none', width: '84px', borderRadius: '10px', overflow: 'hidden' }}>
                  <img
                    src={IMG('flowers')}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', height: '60px' }}
                  />
                </span>
                <span style={{ flex: '1', lineHeight: '1.3' }}>
                  <b>Flower arrangements</b>
                  <span className="s-sm">€280</span>
                </span>
                <input
                  type="checkbox"
                  checked={v.x1.on}
                  onChange={v.x1.pick}
                  style={{ flex: 'none', width: '24px', height: '24px', margin: '0', accentColor: '#111111' }}
                />
              </label>
              <label
                className="s-st"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '10px 0',
                  borderTop: '1px solid #E3E6EC',
                  cursor: 'pointer',
                  animationDelay: '350ms',
                }}
              >
                <span style={{ flex: 'none', width: '84px', borderRadius: '10px', overflow: 'hidden' }}>
                  <img
                    src={IMG('lights')}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', height: '60px' }}
                  />
                </span>
                <span style={{ flex: '1', lineHeight: '1.3' }}>
                  <b>Fairy lights</b>
                  <span className="s-sm">€150</span>
                </span>
                <input
                  type="checkbox"
                  checked={v.x2.on}
                  onChange={v.x2.pick}
                  style={{ flex: 'none', width: '24px', height: '24px', margin: '0', accentColor: '#111111' }}
                />
              </label>
              <label
                className="s-st"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '10px 0',
                  borderTop: '1px solid #E3E6EC',
                  cursor: 'pointer',
                  animationDelay: '450ms',
                }}
              >
                <span style={{ flex: 'none', width: '84px', borderRadius: '10px', overflow: 'hidden' }}>
                  <img
                    src={IMG('screen')}
                    alt=""
                    loading="lazy"
                    style={{ display: 'block', width: '100%', objectFit: 'cover', height: '60px' }}
                  />
                </span>
                <span style={{ flex: '1', lineHeight: '1.3' }}>
                  <b>Screen and microphones</b>
                  <span className="s-sm">€120</span>
                </span>
                <input
                  type="checkbox"
                  checked={v.x3.on}
                  onChange={v.x3.pick}
                  style={{ flex: 'none', width: '24px', height: '24px', margin: '0', accentColor: '#111111' }}
                />
              </label>
            </div>
            <div className="s-ui s-paper s-st" style={{ right: '5%', bottom: '6%', width: '47%', animationDelay: '600ms' }}>
              <p className="s-cap">Your evening, 64 guests</p>
              <div className="s-ln" style={{ border: '0' }}>
                <span>Vivaldi Hall</span>
                <b>€700</b>
              </div>
              <div className="s-ln">
                <span>Food and drinks</span>
                <b>€4,224</b>
              </div>
              <div className="s-ln">
                <span>Extras</span>
                <b className={v.xCls}>{v.xSum}</b>
              </div>
              <div className="s-sum">
                <span>Total incl. VAT</span>
                <b className={v.xCls}>{v.xTotal}</b>
              </div>
            </div>
          </div>
        </div>
        <div className="s-step" data-g="1" id="g1">
          <div className="s-say">
            <div className="s-fade">
              <p className="s-no">04</p>
              <h3 className="s-h3">“How do we pay the deposit?”</h3>
              <p style={{ margin: '12px 0 20px', maxWidth: '380px' }}>
                They accept the offer and your terms, then pay the deposit from a link. You see the money and the event is locked.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className="s-tag">Payment link</span>
                <span className="s-tag">Deposits</span>
                <span className="s-tag">Terms accepted</span>
              </div>
            </div>
          </div>
          <div className="s-screen" data-s="" style={{ background: '#2F6BFF' }}>
            <div className="s-ui s-paper s-st" style={{ left: '6%', top: '7%', width: '56%' }}>
              <p className="s-cap" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Lumen House</span>
                <span>Offer, version 1</span>
              </p>
              <p className="s-ttl">Elena and Victor, 12 June</p>
              <div className="s-ln s-st" style={{ animationDelay: '200ms' }}>
                <span>Vivaldi Hall, dinner and drinks</span>
                <b>€4,924</b>
              </div>
              <div className="s-ln s-st" style={{ animationDelay: '320ms' }}>
                <span>Live duo, flowers</span>
                <b>€730</b>
              </div>
              <div className="s-sum">
                <span>Total incl. VAT</span>
                <b>€5,654</b>
              </div>
              <p className="s-cap s-st" style={{ animationDelay: '500ms' }}>
                Accepted by Elena, with your terms
              </p>
            </div>
            <div className="s-ui s-st" style={{ right: '6%', bottom: '7%', width: '58%', animationDelay: '700ms' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <p className="s-ttl" style={{ margin: '0' }}>
                  Deposit, 50%
                </p>
                <span className="s-chip" style={{ background: v.pyBg, borderStyle: v.pyLine }}>
                  {v.pyChip}
                </span>
              </div>
              <p style={{ margin: '8px 0 16px', fontFamily: 'var(--s-serif)', fontWeight: '600', fontSize: '40px', lineHeight: '1' }}>
                €2,827
              </p>
              <button className="s-btn s-wh" type="button" onClick={v.payIt} style={{ width: '100%' }}>
                {v.pyLabel}
              </button>
              <p className="s-cap" style={{ marginTop: '12px' }}>
                {v.pyNote}
              </p>
            </div>
          </div>
        </div>
        <div className="s-step" data-g="1">
          <div className="s-say">
            <div className="s-fade">
              <p className="s-no">05</p>
              <h3 className="s-h3">“We’re 70 now, sorry”</h3>
              <p style={{ margin: '12px 0 20px', maxWidth: '380px' }}>
                They change it themselves and you see exactly what moves. One tap approves it, so there is only ever one latest offer.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className="s-tag">Clear differences</span>
                <span className="s-tag">Versions</span>
                <span className="s-tag">Your approval</span>
              </div>
            </div>
          </div>
          <div className="s-screen" data-s="" style={{ background: '#FFC2D1' }}>
            <div
              className="s-st"
              style={{
                position: 'absolute',
                left: '6%',
                top: '8%',
                width: '58%',
                padding: '16px 20px',
                borderRadius: '14px 14px 14px 4px',
                background: '#111111',
                color: '#FFFFFF',
                fontSize: '18px',
                lineHeight: '1.45',
              }}
            >
              Good news, six more are coming. Can we still make it work?
            </div>
            <div className="s-ui s-st" style={{ right: '6%', bottom: '8%', width: '68%', animationDelay: '600ms' }}>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '14px',
                }}
              >
                <p className="s-ttl" style={{ margin: '0' }}>
                  Change request
                </p>
                <span className="s-chip" style={{ background: v.chBg, borderStyle: v.chLine }}>
                  {v.chip}
                </span>
              </div>
              <div className="s-ln s-st" style={{ animationDelay: '900ms' }}>
                <span>Guests</span>
                <span style={{ whiteSpace: 'nowrap' }}>
                  <s>64</s>
                  <b style={{ marginLeft: '10px' }}>70</b>
                </span>
              </div>
              <div className="s-ln s-st" style={{ animationDelay: '1050ms' }}>
                <span>Welcome drinks</span>
                <span style={{ whiteSpace: 'nowrap' }}>
                  <s>€1,152</s>
                  <b style={{ marginLeft: '10px' }}>€1,260</b>
                </span>
              </div>
              <div className="s-ln s-st" style={{ animationDelay: '1200ms' }}>
                <span>Three-course dinner</span>
                <span style={{ whiteSpace: 'nowrap' }}>
                  <s>€3,072</s>
                  <b style={{ marginLeft: '10px' }}>€3,360</b>
                </span>
              </div>
              <div className="s-sum">
                <span>New total</span>
                <b>€6,050</b>
              </div>
              <button className="s-btn s-wh" type="button" onClick={v.approve} style={{ width: '100%', marginTop: '14px' }}>
                {v.apLabel}
              </button>
            </div>
          </div>
        </div>
        <div className="s-step" data-g="2" id="g2">
          <div className="s-say">
            <div className="s-fade">
              <p className="s-no">06</p>
              <h3 className="s-h3">“What did they order again?”</h3>
              <p style={{ margin: '12px 0 20px', maxWidth: '380px' }}>
                The kitchen sheet and the floor checklist come from the confirmed offer. Change the headcount and the whole house has the
                new number.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className="s-tag">Kitchen sheet</span>
                <span className="s-tag">Ops checklist</span>
                <span className="s-tag">Dietary counts</span>
              </div>
            </div>
          </div>
          <div className="s-screen" data-s="" style={{ background: '#111111' }}>
            <div className="s-bgi">
              <img
                src={IMG('dish')}
                alt=""
                loading="lazy"
                style={{ display: 'block', width: '100%', objectFit: 'cover', height: '100%' }}
              />
            </div>
            <div className="s-ui s-paper s-st" style={{ left: '6%', top: '7%', width: '52%' }}>
              <p className="s-cap">For the kitchen</p>
              <p className="s-ttl">Dinner, {v.kg} guests</p>
              <div className="s-ln s-st" style={{ animationDelay: '250ms' }}>
                <span>Standard</span>
                <b>{v.kStd}</b>
              </div>
              <div className="s-ln s-st" style={{ animationDelay: '400ms' }}>
                <span>Vegetarian</span>
                <b>8</b>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  paddingTop: '14px',
                  borderTop: '2px solid #111111',
                }}
              >
                <b>Guests</b>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button className="s-sq" type="button" aria-label="Fewer guests" onClick={v.kLess}>
                    −
                  </button>
                  <b
                    className={v.kCls}
                    style={{ fontFamily: 'var(--s-serif)', fontSize: '24px', minWidth: '40px', textAlign: 'center', borderRadius: '4px' }}
                  >
                    {v.kg}
                  </b>
                  <button className="s-sq" type="button" aria-label="More guests" onClick={v.kMore}>
                    +
                  </button>
                </span>
              </div>
            </div>
            <div className="s-ui s-st" style={{ right: '6%', bottom: '7%', width: '66%', animationDelay: '700ms' }}>
              <p className="s-cap">For the floor</p>
              <div
                className="s-st"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '12px 0',
                  borderTop: '1px solid #E3E6EC',
                  animationDelay: '900ms',
                }}
              >
                <b style={{ width: '48px' }}>16:00</b>
                <span style={{ flex: '1', lineHeight: '1.3' }}>
                  Round tables of eight
                  <span className="s-sm">
                    {v.kTables} tables, {v.kg} chairs
                  </span>
                </span>
                <span className="s-chip" style={{ background: '#DCEE45' }}>
                  Done
                </span>
              </div>
              <div
                className="s-st"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '12px 0',
                  borderTop: '1px solid #E3E6EC',
                  animationDelay: '1050ms',
                }}
              >
                <b style={{ width: '48px' }}>18:30</b>
                <span style={{ flex: '1', lineHeight: '1.3' }}>
                  Welcome drinks<span className="s-sm">{v.kg} glasses, the foyer</span>
                </span>
                <span className="s-chip" style={{ background: '#FFC2D1' }}>
                  Next
                </span>
              </div>
              <div
                className="s-st"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '12px 0',
                  borderTop: '1px solid #E3E6EC',
                  animationDelay: '1200ms',
                }}
              >
                <b style={{ width: '48px' }}>19:30</b>
                <span style={{ flex: '1', lineHeight: '1.3' }}>
                  Dinner service<span className="s-sm">{v.kStd} standard, 8 vegetarian</span>
                </span>
                <span className="s-chip" style={{ background: '#FFFFFF' }}>
                  Later
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="s-step" data-g="2">
          <div className="s-say">
            <div className="s-fade">
              <p className="s-no">07</p>
              <h3 className="s-h3">And your rules are kept</h3>
              <p style={{ margin: '12px 0 20px', maxWidth: '380px' }}>
                Minimum numbers, notice periods, closed dates. You write them once, and Joe explains them to the client so you don’t have
                to.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className="s-tag">Minimum spend</span>
                <span className="s-tag">Deadlines</span>
                <span className="s-tag">Closed dates</span>
              </div>
            </div>
          </div>
          <div className="s-screen" data-s="" style={{ background: '#DCEE45' }}>
            <svg
              className="s-wires"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden
              style={{ position: 'absolute', inset: '0', width: '100%', height: '100%' }}
            >
              <path className="s-wire" d="M50 24 V42" />
              <path className="s-wire" d="M50 57 V68 H27 V76" />
              <path className="s-wire" d="M50 57 V68 H73 V76" />
            </svg>
            <div className="s-ui s-st" style={{ left: '22%', top: '8%', width: '56%', animationDelay: '0ms', padding: '16px 18px' }}>
              <b style={{ display: 'block' }}>A new request</b>
              <span className="s-sm" style={{ fontSize: '15px' }}>
                Saturday 12 June, Grand Hall, 64 guests
              </span>
            </div>
            <div
              className="s-ui s-st"
              style={{ left: '18%', top: '41%', width: '64%', background: '#FFFFFF', animationDelay: '500ms', padding: '16px 18px' }}
            >
              <b style={{ display: 'block' }}>Your rule</b>
              <span className="s-sm" style={{ fontSize: '15px' }}>
                On Saturdays the Grand Hall needs 80 guests or more
              </span>
            </div>
            <div
              className="s-ui s-st"
              style={{ left: '5%', bottom: '7%', width: '43%', padding: '16px 18px', animationDelay: '1300ms', background: '#FFC2D1' }}
            >
              <b style={{ display: 'block' }}>Fewer than 80</b>
              <span style={{ fontSize: '15px', lineHeight: '1.4' }}>Joe says why, and offers Vivaldi Hall</span>
            </div>
            <div className="s-ui s-st" style={{ right: '5%', bottom: '7%', width: '43%', padding: '16px 18px', animationDelay: '1500ms' }}>
              <b style={{ display: 'block' }}>80 or more</b>
              <span style={{ fontSize: '15px', lineHeight: '1.4' }}>The Grand Hall stays on the offer</span>
            </div>
          </div>
        </div>
      </div>
      <div className="s-tabs">
        <div className="s-wrap" style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
          <b className="s-tl">The platform</b>
          <a href="#g0" className={`s-tb ${v.t0}`}>
            Choose
          </a>
          <a href="#g1" className={`s-tb ${v.t1}`}>
            Agree
          </a>
          <a href="#g2" className={`s-tb ${v.t2}`}>
            Run
          </a>
        </div>
      </div>
    </section>
  )
}

export function JoeAndTeam({ v }: Props) {
  return (
    <section className="s-wrap" style={{ paddingTop: 'clamp(72px, 9cqw, 128px)', paddingBottom: 'clamp(72px, 9cqw, 128px)' }}>
      <h2 className="s-h2 s-c">Joe does the desk. You do the hosting.</h2>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))',
          gap: '24px 40px',
          marginTop: '52px',
        }}
      >
        <div>
          <div className="s-big" data-s="" style={{ background: '#2F6BFF' }}>
            <div className="s-chatty" aria-hidden>
              <svg viewBox="0 0 20 20" width="190" height="190">
                <circle cx="11" cy="8.5" r="7" fill="#FFFFFF" />
                <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#FFFFFF" />
                <circle className="s-td s-k" cx="7.9" cy="8.5" r="1" fill="#111111" />
                <circle className="s-td s-k" cx="11" cy="8.5" r="1" fill="#111111" />
                <circle className="s-td s-k" cx="14.1" cy="8.5" r="1" fill="#111111" />
              </svg>
            </div>
          </div>
          <h3 className="s-h3" style={{ margin: '24px 0 14px' }}>
            Joe
          </h3>
          <ul style={{ margin: '0', padding: '0', listStyle: 'none' }}>
            <li style={{ display: 'flex', gap: '12px', padding: '13px 0', borderTop: '1px solid #D5D9E0' }}>
              <span aria-hidden style={{ flex: 'none', marginTop: '3px' }}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden>
                  <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                  <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                </svg>
              </span>
              Answers at any hour, in English and Bulgarian
            </li>
            <li style={{ display: 'flex', gap: '12px', padding: '13px 0', borderTop: '1px solid #D5D9E0' }}>
              <span aria-hidden style={{ flex: 'none', marginTop: '3px' }}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden>
                  <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                  <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                </svg>
              </span>
              Shows the halls, menus and extras that fit
            </li>
            <li style={{ display: 'flex', gap: '12px', padding: '13px 0', borderTop: '1px solid #D5D9E0' }}>
              <span aria-hidden style={{ flex: 'none', marginTop: '3px' }}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden>
                  <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                  <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                </svg>
              </span>
              Prices every choice from your catalog
            </li>
            <li style={{ display: 'flex', gap: '12px', padding: '13px 0', borderTop: '1px solid #D5D9E0' }}>
              <span aria-hidden style={{ flex: 'none', marginTop: '3px' }}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden>
                  <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                  <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                </svg>
              </span>
              Sends the offer, the payment link and the kitchen sheet
            </li>
          </ul>
        </div>
        <div>
          <div className="s-big" style={{ background: '#FFC2D1' }}>
            <svg className="s-bell" viewBox="0 0 240 200" width="300" height="250" aria-hidden>
              <g fill="none" stroke="#111111" strokeWidth="5" strokeLinecap="round">
                <path className="s-ring" d="M58 62 Q42 80 40 104" />
                <path className="s-ring" d="M182 62 Q198 80 200 104" />
                <path className="s-ring s-r2" d="M38 44 Q14 72 12 106" />
                <path className="s-ring s-r2" d="M202 44 Q226 72 228 106" />
              </g>
              <g className="s-dome">
                <rect className="s-knob" x="110" y="52" width="20" height="26" rx="5" fill="#111111" />
                <path d="M56 138 A64 64 0 0 1 184 138 Z" fill="#FFFFFF" />
                <path d="M78 122 A46 46 0 0 1 104 86" fill="none" stroke="#FFC2D1" strokeWidth="8" strokeLinecap="round" />
              </g>
              <rect x="42" y="144" width="156" height="18" rx="9" fill="#111111" />
            </svg>
          </div>
          <h3 className="s-h3" style={{ margin: '24px 0 14px' }}>
            Your people
          </h3>
          <ul style={{ margin: '0', padding: '0', listStyle: 'none' }}>
            <li style={{ display: 'flex', gap: '12px', padding: '13px 0', borderTop: '1px solid #D5D9E0' }}>
              <span aria-hidden style={{ flex: 'none', marginTop: '3px' }}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden>
                  <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                  <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                </svg>
              </span>
              Approve what Joe learns and what he sends
            </li>
            <li style={{ display: 'flex', gap: '12px', padding: '13px 0', borderTop: '1px solid #D5D9E0' }}>
              <span aria-hidden style={{ flex: 'none', marginTop: '3px' }}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden>
                  <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                  <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                </svg>
              </span>
              Confirm the event and take the deposit
            </li>
            <li style={{ display: 'flex', gap: '12px', padding: '13px 0', borderTop: '1px solid #D5D9E0' }}>
              <span aria-hidden style={{ flex: 'none', marginTop: '3px' }}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden>
                  <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                  <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                </svg>
              </span>
              Pick up any conversation, whenever they like
            </li>
            <li style={{ display: 'flex', gap: '12px', padding: '13px 0', borderTop: '1px solid #D5D9E0' }}>
              <span aria-hidden style={{ flex: 'none', marginTop: '3px' }}>
                <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden>
                  <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
                  <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
                </svg>
              </span>
              Look after the guests in the room
            </li>
          </ul>
        </div>
      </div>
    </section>
  )
}

export function Numbers({ v }: Props) {
  return (
    <section style={{ borderTop: '1px solid #D5D9E0' }}>
      <div
        className="s-wrap"
        style={{
          paddingTop: 'clamp(64px, 8cqw, 112px)',
          paddingBottom: 'clamp(64px, 8cqw, 112px)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '40px 80px',
        }}
      >
        <h2 className="s-h2" style={{ flex: '1 1 320px' }}>
          Small numbers we’re proud of
        </h2>
        <div data-count="" style={{ flex: '999 1 520px', minWidth: '0' }}>
          <div className="s-num">
            <span>Hours a day that Joe picks up</span>
            <b>{v.n0}</b>
          </div>
          <div className="s-num">
            <span>Emails saved on an average event</span>
            <b>{v.n1}</b>
          </div>
          <div className="s-num">
            <span>Confusion about which offer is the latest</span>
            <b>{v.n2}</b>
          </div>
          <div className="s-num">
            <span>Documents from one confirmed offer</span>
            <b>{v.n3}</b>
          </div>
          <div className="s-num">
            <span>Changes to a sent offer approved by your team</span>
            <b>{v.n4}%</b>
          </div>
          <p
            style={{
              margin: '40px 0 0',
              fontFamily: 'var(--s-serif)',
              fontSize: 'clamp(24px, 2.3cqw, 32px)',
              lineHeight: '1.35',
              textWrap: 'pretty',
            }}
          >
            We were the ones writing those emails.{' '}
            <span
              style={{
                background: '#FFC2D1',
                borderRadius: '6px',
                padding: '0 .14em',
                boxDecorationBreak: 'clone',
                WebkitBoxDecorationBreak: 'clone',
              }}
            >
              So we built Joe.
            </span>
          </p>
        </div>
      </div>
    </section>
  )
}

export function Pricing({ v }: Props) {
  return (
    <section id="pricing" style={{ background: '#FFFFFF', borderTop: '1px solid #D5D9E0', borderBottom: '1px solid #D5D9E0' }}>
      <div style={{ boxSizing: 'border-box', maxWidth: '1296px', margin: '0 auto', padding: 'clamp(68px, 7.6cqw, 108px) 20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '28px 56px' }}>
          <div style={{ flex: '1 1 420px', maxWidth: '680px' }}>
            <h2
              style={{
                margin: '0',
                fontFamily: 'var(--s-serif)',
                fontWeight: '600',
                fontSize: 'clamp(36px, 4.4cqw, 60px)',
                lineHeight: '1.06',
                letterSpacing: '-0.02em',
              }}
            >
              A flat price per venue
            </h2>
            <p style={{ margin: '20px 0 0', fontSize: '18px', textWrap: 'pretty' }}>
              Try everything free for 30 days. We take no commission on your events.
            </p>
          </div>
          <div role="group" aria-label="Billing period" style={{ display: 'inline-flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              className="s-btn"
              type="button"
              aria-pressed={v.monthly}
              onClick={v.setMonthly}
              style={{
                minHeight: '44px',
                padding: '0 18px',
                border: '2px solid #111111',
                borderRadius: '999px',
                background: v.mBg,
                fontSize: '16px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              Monthly
            </button>
            <button
              className="s-btn"
              type="button"
              aria-pressed={v.yearly}
              onClick={v.setYearly}
              style={{
                minHeight: '44px',
                padding: '0 18px',
                border: '2px solid #111111',
                borderRadius: '999px',
                background: v.yBg,
                fontSize: '16px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              Yearly, two months free
            </button>
          </div>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
            gap: '24px',
            marginTop: '48px',
          }}
        >
          <div
            style={{
              boxSizing: 'border-box',
              padding: '32px 28px',
              border: '1px solid #D5D9E0',
              borderRadius: '20px',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <h3 style={{ margin: '0', fontFamily: 'var(--s-serif)', fontWeight: '600', fontSize: '28px', lineHeight: '1.2' }}>Starter</h3>
            <p style={{ margin: '6px 0 22px', color: '#4A4F5C' }}>For one venue with a small events team.</p>
            <p style={{ margin: '0', display: 'flex', alignItems: 'baseline', gap: '10px' }}>
              <span
                style={{
                  fontFamily: 'var(--s-serif)',
                  fontWeight: '600',
                  fontSize: '60px',
                  lineHeight: '1',
                  letterSpacing: '-0.02em',
                  fontVariantNumeric: 'lining-nums',
                }}
              >
                {v.pStarter}
              </span>
              <span style={{ fontSize: '15px', color: '#4A4F5C' }}>a month, plus VAT</span>
            </p>
            <ul style={{ margin: '24px 0 28px', padding: '0', listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <li>One location</li>
              <li>Three team members</li>
              <li>Joe on your link and your website</li>
              <li>Unlimited enquiries and offers</li>
            </ul>
            <a
              className="s-btn s-gh"
              href="/app/signup"
              style={{
                marginTop: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '50px',
                border: '2px solid #111111',
                borderRadius: '10px',
                background: '#FFFFFF',
                fontWeight: '700',
                textDecoration: 'none',
              }}
            >
              Start free
            </a>
          </div>
          <div
            style={{
              boxSizing: 'border-box',
              padding: '31px 27px',
              border: '2px solid #111111',
              borderRadius: '20px',
              background: '#EEF0F4',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <h3 style={{ margin: '0', fontFamily: 'var(--s-serif)', fontWeight: '600', fontSize: '28px', lineHeight: '1.2' }}>Pro</h3>
            <p style={{ margin: '6px 0 22px', color: '#4A4F5C' }}>For hotels that sell events every week.</p>
            <p style={{ margin: '0', display: 'flex', alignItems: 'baseline', gap: '10px' }}>
              <span
                style={{
                  fontFamily: 'var(--s-serif)',
                  fontWeight: '600',
                  fontSize: '60px',
                  lineHeight: '1',
                  letterSpacing: '-0.02em',
                  fontVariantNumeric: 'lining-nums',
                }}
              >
                {v.pPro}
              </span>
              <span style={{ fontSize: '15px', color: '#4A4F5C' }}>a month, plus VAT</span>
            </p>
            <ul style={{ margin: '24px 0 28px', padding: '0', listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <li>
                <b>Everything in Starter</b>
              </li>
              <li>Several locations, each with its own prices</li>
              <li>The whole team</li>
              <li>API and MCP access</li>
            </ul>
            <a
              className="s-btn s-az"
              href="/app/signup"
              style={{
                marginTop: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '50px',
                border: '2px solid #111111',
                borderRadius: '10px',
                background: '#2F6BFF',
                color: '#FFFFFF',
                fontWeight: '700',
                textDecoration: 'none',
              }}
            >
              Start free for 30 days
            </a>
          </div>
          <div
            style={{
              boxSizing: 'border-box',
              padding: '32px 28px',
              border: '1px solid #D5D9E0',
              borderRadius: '20px',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <h3 style={{ margin: '0', fontFamily: 'var(--s-serif)', fontWeight: '600', fontSize: '28px', lineHeight: '1.2' }}>
              Enterprise
            </h3>
            <p style={{ margin: '6px 0 22px', color: '#4A4F5C' }}>For hotel groups and venue portfolios.</p>
            <p
              style={{
                margin: '0',
                minHeight: '60px',
                display: 'flex',
                alignItems: 'center',
                fontFamily: 'var(--s-serif)',
                fontWeight: '600',
                fontSize: '38px',
                lineHeight: '1',
              }}
            >
              Let’s talk
            </p>
            <ul style={{ margin: '24px 0 28px', padding: '0', listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <li>
                <b>Everything in Pro</b>
              </li>
              <li>Several venues</li>
              <li>One invoice for the group</li>
              <li>Terms that fit your procurement</li>
            </ul>
            <a
              className="s-btn s-gh"
              href="mailto:hello@formjoe.com"
              style={{
                marginTop: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '50px',
                border: '2px solid #111111',
                borderRadius: '10px',
                background: '#FFFFFF',
                fontWeight: '700',
                textDecoration: 'none',
              }}
            >
              Write to us
            </a>
          </div>
        </div>
        <div
          style={{
            marginTop: '56px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(270px, 100%), 1fr))',
            gap: '26px 40px',
          }}
        >
          <h3 style={{ margin: '0', fontFamily: 'var(--s-serif)', fontWeight: '600', fontSize: '28px', lineHeight: '1.2' }}>
            In every plan
          </h3>
          <p style={{ margin: '0' }}>
            <b style={{ display: 'block' }}>Clients and pipeline</b>Every enquiry, note, task and offer, by stage and value.
          </p>
          <p style={{ margin: '0' }}>
            <b style={{ display: 'block' }}>Payment links</b>Deposits paid from the offer, and your rules applied to every one.
          </p>
          <p style={{ margin: '0' }}>
            <b style={{ display: 'block' }}>Fees and price periods</b>Service fees, overtime and seasonal hall prices.
          </p>
          <p style={{ margin: '0' }}>
            <b style={{ display: 'block' }}>Hotel rooms</b>Guests who stay the night go on the same offer.
          </p>
          <p style={{ margin: '0' }}>
            <b style={{ display: 'block' }}>Packages</b>One price per person for hall, food and services.
          </p>
          <p style={{ margin: '0' }}>
            <b style={{ display: 'block' }}>English and Bulgarian</b>Clients switch language whenever they like.
          </p>
          <p style={{ margin: '0' }}>
            <b style={{ display: 'block' }}>PDF offers</b>Versioned, in your brand, with VAT worked out.
          </p>
        </div>
      </div>
    </section>
  )
}

export function Faq({ v }: Props) {
  return (
    <section
      id="questions"
      style={{
        boxSizing: 'border-box',
        maxWidth: '1296px',
        margin: '0 auto',
        padding: 'clamp(68px, 7.6cqw, 108px) 20px',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '36px 80px',
      }}
    >
      <h2
        style={{
          margin: '0',
          flex: '1 1 280px',
          fontFamily: 'var(--s-serif)',
          fontWeight: '600',
          fontSize: 'clamp(36px, 4.4cqw, 60px)',
          lineHeight: '1.06',
          letterSpacing: '-0.02em',
        }}
      >
        Good questions
      </h2>
      <div style={{ flex: '999 1 540px', minWidth: '0', borderBottom: '1px solid #D5D9E0' }}>
        <details className="s-faq" open style={{ borderTop: '2px solid #111111' }}>
          <summary
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '20px',
              padding: '20px 0',
              fontSize: '20px',
              fontWeight: '700',
              lineHeight: '1.35',
            }}
          >
            Can Joe get a price wrong?
            <span
              className="s-plus"
              aria-hidden
              style={{ flex: 'none', fontSize: '28px', fontWeight: '400', lineHeight: '1', transition: 'transform .2s' }}
            >
              +
            </span>
          </summary>
          <p style={{ margin: '0', padding: '0 48px 24px 0', textWrap: 'pretty' }}>
            Joe doesn’t do the maths. He works out what your client needs, and a separate pricing engine calculates every line from your
            catalog, with your VAT, fees and rules.
          </p>
        </details>
        <details className="s-faq" style={{ borderTop: '1px solid #D5D9E0' }}>
          <summary
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '20px',
              padding: '20px 0',
              fontSize: '20px',
              fontWeight: '700',
              lineHeight: '1.35',
            }}
          >
            Is anything booked without me?
            <span
              className="s-plus"
              aria-hidden
              style={{ flex: 'none', fontSize: '28px', fontWeight: '400', lineHeight: '1', transition: 'transform .2s' }}
            >
              +
            </span>
          </summary>
          <p style={{ margin: '0', padding: '0 48px 24px 0', textWrap: 'pretty' }}>
            No. The client sends the offer to your team and you hold the date for as many days as you choose. The event is confirmed when
            you confirm it.
          </p>
        </details>
        <details className="s-faq" style={{ borderTop: '1px solid #D5D9E0' }}>
          <summary
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '20px',
              padding: '20px 0',
              fontSize: '20px',
              fontWeight: '700',
              lineHeight: '1.35',
            }}
          >
            What do I need to get started?
            <span
              className="s-plus"
              aria-hidden
              style={{ flex: 'none', fontSize: '28px', fontWeight: '400', lineHeight: '1', transition: 'transform .2s' }}
            >
              +
            </span>
          </summary>
          <p style={{ margin: '0', padding: '0 48px 24px 0', textWrap: 'pretty' }}>
            Your website address, your menus and a few photos of the halls. Setup is eight guided steps that save as you go, and you can
            test the result as a client before you publish.
          </p>
        </details>
        <details className="s-faq" style={{ borderTop: '1px solid #D5D9E0' }}>
          <summary
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '20px',
              padding: '20px 0',
              fontSize: '20px',
              fontWeight: '700',
              lineHeight: '1.35',
            }}
          >
            Will my clients see FormJoe or us?
            <span
              className="s-plus"
              aria-hidden
              style={{ flex: 'none', fontSize: '28px', fontWeight: '400', lineHeight: '1', transition: 'transform .2s' }}
            >
              +
            </span>
          </summary>
          <p style={{ margin: '0', padding: '0 48px 24px 0', textWrap: 'pretty' }}>
            You. Your name, logo and colour lead every page and every offer. A small “Powered by formjoe.” sits at the bottom.
          </p>
        </details>
        <details className="s-faq" style={{ borderTop: '1px solid #D5D9E0' }}>
          <summary
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '20px',
              padding: '20px 0',
              fontSize: '20px',
              fontWeight: '700',
              lineHeight: '1.35',
            }}
          >
            What if a client would rather not chat?
            <span
              className="s-plus"
              aria-hidden
              style={{ flex: 'none', fontSize: '28px', fontWeight: '400', lineHeight: '1', transition: 'transform .2s' }}
            >
              +
            </span>
          </summary>
          <p style={{ margin: '0', padding: '0 48px 24px 0', textWrap: 'pretty' }}>
            They browse and tap instead. After one sentence about the event they can open the halls, food and services themselves, with Joe
            one line away.
          </p>
        </details>
        <details className="s-faq" style={{ borderTop: '1px solid #D5D9E0' }}>
          <summary
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '20px',
              padding: '20px 0',
              fontSize: '20px',
              fontWeight: '700',
              lineHeight: '1.35',
            }}
          >
            What happens after the 30 days?
            <span
              className="s-plus"
              aria-hidden
              style={{ flex: 'none', fontSize: '28px', fontWeight: '400', lineHeight: '1', transition: 'transform .2s' }}
            >
              +
            </span>
          </summary>
          <p style={{ margin: '0', padding: '0 48px 24px 0', textWrap: 'pretty' }}>
            You choose a plan and carry on where you were. We never ask for a card up front, so nothing is charged by surprise.
          </p>
        </details>
      </div>
    </section>
  )
}

export function LastCall({ v }: Props) {
  return (
    <section style={{ background: '#2F6BFF', color: '#FFFFFF', overflow: 'hidden' }}>
      <div className="s-wrap s-last">
        <div style={{ position: 'relative', zIndex: '1' }}>
          <h2
            style={{
              margin: '0',
              fontFamily: 'var(--s-serif)',
              fontWeight: '600',
              fontSize: 'clamp(48px, 6.6cqw, 92px)',
              lineHeight: '1',
              letterSpacing: '-0.03em',
            }}
          >
            Say hello
            <br />
            to Joe.
          </h2>
          <p style={{ margin: '22px 0 30px', maxWidth: '400px', fontSize: '19px', fontWeight: '600' }}>
            Set up your venue, test it as a client, and send your first link. Free for 30 days.
          </p>
          <a className="s-btn s-wh" href="/app/signup" style={{ minHeight: '56px', padding: '0 28px', fontSize: '18px', color: '#111111' }}>
            Start free
          </a>
        </div>
        <div className="s-fan">
          <div className="s-pic s-a" aria-hidden style={{ rotate: '-11deg' }}>
            <img
              loading="lazy"
              src={IMG('starter')}
              alt=""
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
              decoding="async"
            />
          </div>
          <div className="s-pic s-b" aria-hidden style={{ rotate: '9deg' }}>
            <img
              loading="lazy"
              src={IMG('toast-tall')}
              alt=""
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
              decoding="async"
            />
          </div>
          <div className="s-pic s-c" aria-hidden style={{ rotate: '-2deg' }}>
            <img
              loading="lazy"
              src={IMG('couple')}
              alt=""
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
              decoding="async"
            />
          </div>
        </div>
      </div>
    </section>
  )
}

export function Footer({ v }: Props) {
  return (
    <footer style={{ background: '#111111', color: '#D5D9E0' }}>
      <div
        className="s-wrap"
        style={{
          paddingTop: '56px',
          paddingBottom: '48px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: '40px 64px',
          fontSize: '16px',
        }}
      >
        <div>
          <span className="s-wm" style={{ fontSize: '32px', color: '#FFFFFF' }}>
            form<i>joe</i>
            <svg width="12" height="12" viewBox="0 0 20 20" aria-hidden style={{ margin: '0 0 3px 2px' }}>
              <circle cx="11" cy="8.5" r="7" fill="#2F6BFF" />
              <path d="M6 13 L3.5 19 L10.5 15 Z" fill="#2F6BFF" />
            </svg>
          </span>
          <p style={{ margin: '14px 0 0', maxWidth: '260px' }}>The maître d’ in a link.</p>
          <p style={{ margin: '28px 0 0', fontSize: '14px' }}>© {v.year} FormJoe, Sofia</p>
        </div>
        <div className="s-fcols">
          <nav aria-label="Product">
            <b>Product</b>
            <a href="#demo">Try it</a>
            <a href="#platform">How it works</a>
            <a href="#pricing">Pricing</a>
            <a href="#questions">FAQ</a>
          </nav>
          <nav aria-label="Account">
            <b>Account</b>
            <a href="/app/signup">Start free</a>
            <a href="/app/login">Sign in</a>
            <a href="mailto:hello@formjoe.com">hello@formjoe.com</a>
          </nav>
          <nav aria-label="Legal">
            <b>Legal</b>
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
          </nav>
        </div>
      </div>
    </footer>
  )
}
