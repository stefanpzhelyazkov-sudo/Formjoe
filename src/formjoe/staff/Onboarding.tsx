import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSession } from './session'

export function Onboarding() {
  const { refreshTenants, setTenant } = useSession()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const invite = params.get('invite')
  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    const { data, error } = await supabase.rpc('create_tenant', { p_slug: slug, p_name: name })
    if (error) return setErr(error.message.includes('duplicate') ? 'That link name is taken.' : error.message)
    await refreshTenants()
    setTenant(data as string)
    nav('/app/setup')
  }
  const accept = async () => {
    if (!invite) return
    const { data, error } = await supabase.rpc('accept_invite', { p_token: invite })
    if (error) return setErr(error.message)
    await refreshTenants()
    setTenant(data as string)
    nav('/app')
  }
  return (
    <div className="max-w-lg">
      <h1 className="font-display text-3xl mb-2">Welcome to FormJoe</h1>
      {invite ? (
        <div className="card p-6 space-y-4">
          <p>You were invited to join a venue team.</p>
          <button className="btn btn-primary" onClick={accept}>Accept invitation</button>
          {err && <p className="text-bad text-sm">{err}</p>}
        </div>
      ) : (
        <form onSubmit={create} className="card p-6 space-y-4">
          <p className="text-soft">Set up your venue. Afterwards, the setup assistant builds your catalog from your existing menus and photos.</p>
          <label className="block">
            <span className="text-sm text-soft">Venue name</span>
            <input className="field mt-1" value={name} onChange={(e) => { setName(e.target.value); if (!slug || slug === toSlug(name)) setSlug(toSlug(e.target.value)) }} required />
          </label>
          <label className="block">
            <span className="text-sm text-soft">Public link</span>
            <div className="flex items-center gap-1 mt-1"><span className="text-soft text-sm">formjoe.com/</span><input className="field" value={slug} onChange={(e) => setSlug(toSlug(e.target.value))} required pattern="[a-z0-9][a-z0-9-]{1,48}" /></div>
          </label>
          {err && <p className="text-bad text-sm">{err}</p>}
          <button className="btn btn-primary">Create venue</button>
        </form>
      )}
    </div>
  )
}
const toSlug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)
