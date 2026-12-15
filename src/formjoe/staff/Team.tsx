import { useCallback, useEffect, useState } from 'react'
import type { Enums } from '@/integrations/supabase/types'
import { supabase } from '../lib/supabase'
import { PageHead } from '../ui/fields'
import { useSession } from './session'

type MemberRole = Enums<'member_role'>

export function Team() {
  const { tenant } = useSession()
  const [members, setMembers] = useState<{ user_id: string; role: string }[]>([])
  const [invites, setInvites] = useState<{ id: string; email: string; role: string; token: string; accepted_at: string | null }[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MemberRole>('sales')
  const isOwner = tenant?.role === 'owner'
  const load = useCallback(async () => {
    if (!tenant) return
    const [{ data: m }, { data: i }] = await Promise.all([
      supabase.from('tenant_members').select('user_id, role').eq('tenant_id', tenant.id),
      supabase.from('tenant_invites').select('*').eq('tenant_id', tenant.id).is('accepted_at', null),
    ])
    setMembers(m ?? [])
    setInvites(i ?? [])
  }, [tenant])
  useEffect(() => { load() }, [load])
  const invite = async (e: React.FormEvent) => {
    e.preventDefault()
    const { data: u } = await supabase.auth.getUser()
    await supabase.from('tenant_invites').insert({ tenant_id: tenant!.id, email, role, invited_by: u.user?.id })
    setEmail('')
    load()
  }
  return (
    <div className="max-w-2xl">
      <PageHead title="Team" sub="One shared catalog. Sales see their own clients; owners and managers see everyone's." />
      <div className="card divide-y divide-line mb-6">
        {members.map((m) => (
          <div key={m.user_id} className="px-5 py-3 flex justify-between text-sm">
            <span className="font-mono text-soft">{m.user_id.slice(0, 8)}…</span>
            {isOwner ? (
              <select className="field !w-auto !py-1" value={m.role} onChange={async (e) => { await supabase.from('tenant_members').update({ role: e.target.value as MemberRole }).eq('tenant_id', tenant!.id).eq('user_id', m.user_id); load() }}>
                <option value="owner">Owner</option><option value="manager">Manager</option><option value="sales">Sales</option>
              </select>
            ) : <span className="capitalize">{m.role}</span>}
          </div>
        ))}
      </div>
      {tenant?.role !== 'sales' && (
        <>
          <form onSubmit={invite} className="card p-5 flex flex-wrap gap-2 items-end">
            <input className="field flex-1 min-w-48" type="email" placeholder="colleague@venue.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <select className="field !w-auto" value={role} onChange={(e) => setRole(e.target.value as MemberRole)}><option value="sales">Sales</option><option value="manager">Manager</option></select>
            <button className="btn btn-primary">Create invite</button>
          </form>
          {invites.length > 0 && (
            <div className="card divide-y divide-line mt-4 text-sm">
              {invites.map((i) => {
                const link = `${location.origin}/app/onboarding?invite=${i.token}`
                return (
                  <div key={i.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <span>{i.email} <span className="text-soft">· {i.role}</span></span>
                    <button className="btn btn-ghost !py-1" onClick={() => navigator.clipboard.writeText(link)}>Copy invite link</button>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
