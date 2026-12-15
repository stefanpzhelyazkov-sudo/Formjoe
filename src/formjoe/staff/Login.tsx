import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSession } from './session'

export function Login() {
  const { session } = useSession()
  const [params] = useSearchParams()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (session) return <Navigate to={params.get('next') || '/app'} replace />
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const res = mode === 'signin' ? await supabase.auth.signInWithPassword({ email, password }) : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/app` } })
    setBusy(false)
    if (res.error) setMsg(res.error.message)
    else if (mode === 'signup' && !res.data.session) setMsg('Check your email to confirm your account.')
  }
  const magic = async () => {
    if (!email) return setMsg('Enter your email first.')
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/app` } })
    setMsg(error ? error.message : 'Check your email for a sign-in link.')
  }
  return (
    <div className="min-h-full grid place-items-center p-6">
      <form onSubmit={submit} className="card p-8 w-full max-w-sm space-y-4">
        <div>
          <div className="font-display text-3xl">FormJoe</div>
          <p className="text-soft text-sm mt-1">{mode === 'signin' ? 'Sign in to your venue.' : 'Create your account.'}</p>
        </div>
        <input className="field" type="email" placeholder="you@venue.com" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <input className="field" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} />
        {msg && <p className="text-sm text-accent">{msg}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        <div className="flex justify-between text-sm text-soft">
          <button type="button" onClick={magic} className="hover:text-ink">Email me a link</button>
          <button type="button" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')} className="hover:text-ink">{mode === 'signin' ? 'Create account' : 'I have an account'}</button>
        </div>
      </form>
    </div>
  )
}
