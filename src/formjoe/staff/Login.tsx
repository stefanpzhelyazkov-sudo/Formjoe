import { useEffect, useState } from 'react'
import { Wordmark } from '../ui/brand'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { signInWithGoogle } from '../lib/oauth'
import { COUNTRIES } from '../lib/countries'
import { CHAIN_SIZES, maySignUp, useWaitlist, VENUE_TYPES } from '../lib/launch'
import { supabase } from '../lib/supabase'
import { Label } from '../ui/fields'
import { useSession } from './session'

type Mode = 'signin' | 'signup' | 'forgot'
export interface InviteInfo { valid: boolean; venue?: string; email?: string; role?: 'editor' | 'sales'; invitedBy?: string | null; expiresAt?: string }

function GoogleButton({ label, next }: { label: string; next?: string }) {
  const [err, setErr] = useState<string | null>(null)
  return (
    <div>
      <button
        type="button"
        className="btn btn-ghost w-full"
        onClick={async () => {
          setErr(null)
          try {
            // Come back to where they were going (e.g. their team invite), not just the home screen.
            await signInWithGoogle(`${location.origin}${next && next.startsWith('/app') ? next : '/app'}`)
          } catch (e) {
            setErr((e as Error).message)
          }
        }}
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.7 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>
        {label}
      </button>
      {err && <p className="text-xs text-bad mt-1">{err}</p>}
    </div>
  )
}

/** Shown in place of sign-up until launch (see lib/launch.ts). */
export function NotOpenYet({ onSignIn }: { onSignIn?: () => void }) {
  const { f, set, submit, status, error } = useWaitlist()
  return (
    <main className="min-h-screen grid place-items-center p-6">
      <form onSubmit={submit} className="w-full max-w-md space-y-4">
        <a href="/" aria-label="FormJoe, home"><Wordmark size={30} /></a>
        {status === 'done' ? (
          <div role="status">
            <h1 className="font-display text-3xl">You’re on the list.</h1>
            <p className="text-soft mt-1">Thank you. We’ll be in touch as soon as we open.</p>
          </div>
        ) : (
          <>
            <div>
              <h1 className="font-display text-3xl">Almost ready for guests</h1>
              <p className="text-soft mt-1">We’re still putting the finishing touches to FormJoe. Leave your details and we’ll get back to you once we launch.</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block"><Label>Your name</Label><input className="field" required maxLength={120} autoComplete="name" value={f.name} onChange={set('name')} /></label>
              <label className="block"><Label>Venue name</Label><input className="field" required maxLength={120} autoComplete="organization" value={f.venueName} onChange={set('venueName')} /></label>
            </div>
            <label className="block"><Label>Email</Label><input className="field" type="email" required maxLength={254} autoComplete="email" value={f.email} onChange={set('email')} /></label>
            <label className="block"><Label hint="if you’d like a call">Phone</Label><input className="field" type="tel" maxLength={30} autoComplete="tel" value={f.phone} onChange={set('phone')} /></label>
            <label className="block"><Label>Type of venue</Label><select className="field" required value={f.venueType} onChange={set('venueType')}><option value="" disabled>Choose one</option>{VENUE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            {f.venueType === 'hotel_chain' && <label className="block"><Label>How many hotels?</Label><select className="field" required value={f.chainSize} onChange={set('chainSize')}><option value="" disabled>Choose one</option>{CHAIN_SIZES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block"><Label>Country</Label><select className="field" required value={f.country} onChange={set('country')}><option value="" disabled>Choose one</option>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="block"><Label>City</Label><input className="field" required maxLength={120} autoComplete="address-level2" value={f.city} onChange={set('city')} /></label>
            </div>
            <input className="hidden" type="text" tabIndex={-1} autoComplete="off" aria-hidden value={f.website} onChange={set('website')} />
            {error && <p role="alert" className="text-sm rounded-xl px-3 py-2 bg-bad-soft text-bad">{error}</p>}
            <button className="btn btn-primary w-full" disabled={status === 'busy'}>{status === 'busy' ? '…' : 'Let me know'}</button>
            <p className="text-sm text-soft">We’ll only use this to contact you about FormJoe. <a className="underline" href="/privacy">Privacy Policy</a></p>
          </>
        )}
        {onSignIn && <button type="button" className="text-sm text-soft hover:text-ink" onClick={onSignIn}>I already have an account</button>}
      </form>
    </main>
  )
}

export function Login() {
  const { session } = useSession()
  const [params] = useSearchParams()
  const loc = useLocation()
  const [mode, setMode] = useState<Mode>(loc.pathname.endsWith('/signup') ? 'signup' : 'signin')
  const [f, setF] = useState({ fullName: '', company: '', email: '', phone: '', password: '', locale: 'en', terms: false })
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [open] = useState(() => maySignUp(loc.search))
  const next = params.get('next') || ''
  const inviteToken = /[?&]invite=([\w-]+)/.exec(next)?.[1] ?? null
  const [invite, setInvite] = useState<InviteInfo | null>(null)
  useEffect(() => {
    if (!inviteToken) return
    fetch(`/fn/public/invite/${inviteToken}`).then((r) => r.json()).then((d: InviteInfo) => {
      setInvite(d)
      if (d.valid && d.email) setF((x) => ({ ...x, email: x.email || d.email! }))
    }).catch(() => undefined)
  }, [inviteToken])
  if (session) return <Navigate to={next || '/app'} replace />
  if (mode === 'signup' && !open) return <NotOpenYet onSignIn={() => setMode('signin')} />
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMsg(null)
    if (mode === 'signup' && !f.terms) return setMsg({ kind: 'err', text: 'Please accept the terms to continue.' })
    setBusy(true)
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
        if (error) throw error
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: f.email,
          password: f.password,
          options: {
            emailRedirectTo: `${location.origin}${next.startsWith('/app') ? next : '/app'}`,
            data: { full_name: f.fullName.trim(), company_name: f.company.trim(), phone: f.phone.trim(), locale: f.locale, accepted_terms: true },
          },
        })
        if (error) throw error
        if (!data.session) setMsg({ kind: 'ok', text: invite?.valid ? `We sent a confirmation link to ${f.email}. Open it to join ${invite.venue}.` : `We sent a confirmation link to ${f.email}. Open it to continue setting up your venue.` })
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(f.email, { redirectTo: `${location.origin}/app/reset-password` })
        if (error) throw error
        setMsg({ kind: 'ok', text: 'If that email has an account, a reset link is on its way.' })
      }
    } catch (e) {
      setMsg({ kind: 'err', text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <aside className="hidden lg:flex flex-col justify-between bg-ink text-paper p-12">
        <Wordmark size={34} />
        <div className="space-y-5 max-w-md">
          <p className="font-display italic text-5xl leading-[1.05]">Tell Joe. Get the offer.</p>
          <p className="text-[18px] leading-7 text-paper/85">Your clients describe the event. FormJoe builds the offer.</p>
          <ul className="space-y-2 text-paper/80">
            <li>• A conversational booking flow on your own link or website</li>
            <li>• Instant, exact prices from your real catalog</li>
            <li>• Offers, kitchen sheets and ops checklists that never disagree</li>
          </ul>
        </div>
        <div className="text-paper/50 text-sm">© FormJoe</div>
      </aside>
      <main className="grid place-items-center p-6">
        <form onSubmit={submit} className="w-full max-w-md space-y-4">
          <div className="lg:hidden mb-2"><Wordmark size={30} /></div>
          <div>
            <h1 className="font-display text-3xl">{invite?.valid && mode !== 'forgot' ? `Join ${invite.venue}` : mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : 'Welcome back'}</h1>
            <p className="text-soft mt-1">
              {invite?.valid && mode !== 'forgot'
                ? `${invite.invitedBy ?? 'Your team'} invited you as ${invite.role === 'sales' ? 'Sales' : 'Editor'}. ${mode === 'signup' ? 'Create your account' : 'Sign in'} with ${invite.email}.`
                : mode === 'signup' ? 'Set up your venue in a few guided steps.' : mode === 'forgot' ? "We'll email you a reset link." : 'Sign in to your venue.'}
            </p>
            {invite?.valid && mode === 'signin' && <p className="text-sm text-soft mt-2">First time here? <button type="button" className="underline text-ink" onClick={() => setMode('signup')}>Create your account</button></p>}
            {invite && !invite.valid && <p className="text-sm rounded-xl px-3 py-2 mt-3 bg-warn-soft text-warn">This invite has expired or was already used. Ask your team for a new one.</p>}
          </div>

          {mode !== 'forgot' && (
            <>
              <GoogleButton next={next} label={mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'} />
              <div className="flex items-center gap-3 text-xs text-mute"><span className="h-px flex-1 bg-line" />or with email<span className="h-px flex-1 bg-line" /></div>
            </>
          )}

          {mode === 'signup' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="col-span-2"><Label>Full name</Label><input className="field" value={f.fullName} onChange={set('fullName')} autoComplete="name" required /></label>
              {!invite?.valid && <label className="col-span-2"><Label hint="the business that operates the venue">Company name</Label><input className="field" value={f.company} onChange={set('company')} autoComplete="organization" required /></label>}
              <label><Label>Phone</Label><input className="field" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="+359 …" /></label>
              <label><Label>Language</Label><select className="field" value={f.locale} onChange={set('locale')}><option value="en">English</option><option value="bg">Български</option></select></label>
            </div>
          )}
          <label className="block"><Label>{mode === 'signup' ? 'Work email' : 'Email'}</Label><input className="field" type="email" value={f.email} onChange={set('email')} required autoComplete="email" /></label>
          {mode !== 'forgot' && (
            <label className="block">
              <Label hint={mode === 'signup' ? 'at least 8 characters' : undefined}>Password</Label>
              <input className="field" type="password" value={f.password} onChange={set('password')} required minLength={8} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />
            </label>
          )}
          {mode === 'signup' && (
            <label className="flex items-start gap-2 text-sm text-soft">
              <input type="checkbox" className="mt-1" checked={f.terms} onChange={set('terms')} />
              <span>I agree to the <a className="underline" href="/terms" target="_blank" rel="noreferrer">Terms</a> and <a className="underline" href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span>
            </label>
          )}
          {msg && <p className={`text-sm rounded-xl px-3 py-2 ${msg.kind === 'ok' ? 'bg-ok-soft text-ok' : 'bg-bad-soft text-bad'}`}>{msg.text}</p>}
          <button className="btn btn-primary w-full" disabled={busy}>
            {busy ? '…' : mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : 'Sign in'}
          </button>
          <div className="flex justify-between text-sm text-soft">
            {mode === 'signin' ? (
              <>
                <button type="button" className="hover:text-ink" onClick={() => setMode('forgot')}>Forgot password?</button>
                <button type="button" className="hover:text-ink" onClick={() => setMode('signup')}>{open ? 'Create an account' : 'New here?'}</button>
              </>
            ) : (
              <button type="button" className="hover:text-ink" onClick={() => setMode('signin')}>I already have an account</button>
            )}
          </div>
        </form>
      </main>
    </div>
  )
}

export function ResetPassword() {
  const nav = useNavigate()
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <div className="min-h-screen grid place-items-center p-6">
      <form
        className="w-full max-w-sm space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          const { error } = await supabase.auth.updateUser({ password: pw })
          if (error) return setMsg(error.message)
          nav('/app')
        }}
      >
        <h1 className="font-display text-3xl">Choose a new password</h1>
        <input className="field" type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        {msg && <p className="text-sm text-bad">{msg}</p>}
        <button className="btn btn-primary w-full">Save password</button>
        <Link to="/app/login" className="block text-center text-sm text-soft">Back to sign in</Link>
      </form>
    </div>
  )
}
