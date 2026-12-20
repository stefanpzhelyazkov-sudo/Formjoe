import { useState } from 'react'
import { fn } from '../lib/api'
import { PageHead } from '../ui/fields'
import { useSession } from './session'
import { Avatar, useTeam } from './people'
import { ago } from './Links'

export function Team() {
  const { tenant } = useSession()
  const { team, reload } = useTeam()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const link = (token: string) => `${location.origin}/app/onboarding?invite=${token}`
  const call = async (path: string, body: Record<string, unknown>, done?: string) => {
    if (!tenant) return
    setBusy(true)
    setMsg(null)
    try {
      await fn('staff', `team/${path}`, { body: { tenantId: tenant.id, ...body } })
      await reload()
      if (done) setMsg(done)
    } catch (e) {
      setMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const invite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!tenant) return
    setBusy(true)
    setMsg(null)
    try {
      const r = await fn<{ token: string }>('staff', 'team/invite', { body: { tenantId: tenant.id, email } })
      await navigator.clipboard?.writeText(link(r.token)).catch(() => undefined)
      setMsg(`Invite created for ${email}. The invite link is copied: send it to them.`)
      setEmail('')
      await reload()
    } catch (err) {
      setMsg((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHead title="Team" sub="Everyone on the team sees and does everything: requests, clients, links, catalog and setup. Anyone can take over a request. The account owner also handles billing and who is on the team." />
      <div className="card divide-y divide-line mb-6">
        {(team?.members ?? []).map((m) => (
          <div key={m.userId} className="px-5 py-4 flex flex-wrap items-center gap-3">
            <Avatar m={m} size={40} />
            <div className="flex-1 min-w-[180px]">
              <div className="font-bold">
                {m.name}
                {m.userId === team?.me && <span className="text-soft font-normal"> (you)</span>}
                {m.owner && <span className="chip chip-option ml-2 !text-xs">Account owner</span>}
              </div>
              <div className="text-sm text-soft">{[m.email, m.joinedAt ? `joined ${new Date(m.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : '', m.lastActiveAt ? `active ${ago(m.lastActiveAt)}` : ''].filter(Boolean).join(' · ')}</div>
            </div>
            {team?.iAmOwner && m.userId !== team.me && (
              <div className="flex gap-3 text-sm">
                <button className="underline text-soft hover:text-ink" disabled={busy} onClick={() => confirm(`Make ${m.name} the account owner? You stay on the team with full access.`) && call('transfer', { userId: m.userId }, `${m.name} is now the account owner.`)}>Make account owner</button>
                <button className="underline text-bad" disabled={busy} onClick={() => confirm(`Remove ${m.name} from the team? Their requests become unassigned.`) && call('remove', { userId: m.userId }, `${m.name} was removed.`)}>Remove</button>
              </div>
            )}
          </div>
        ))}
        {!team && <div className="px-5 py-4 text-soft">Loading…</div>}
      </div>

      <form onSubmit={invite} className="card p-5 flex flex-wrap gap-2 items-end">
        <label className="flex-1 min-w-48">
          <span className="block text-sm text-soft mb-1">Invite a colleague</span>
          <input className="field" type="email" placeholder="colleague@your-venue.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <button className="btn btn-primary" disabled={busy}>Create invite</button>
      </form>
      {msg && <p className="text-sm mt-3">{msg}</p>}

      {(team?.invites.length ?? 0) > 0 && (
        <>
          <h2 className="font-display text-xl mt-8 mb-2">Waiting to join</h2>
          <div className="card divide-y divide-line text-sm">
            {team!.invites.map((i) => (
              <div key={i.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                <span><span className="font-medium">{i.email}</span> <span className="text-soft">· invited {ago(i.created_at)}</span></span>
                <span className="flex gap-3">
                  <button className="btn btn-ghost !min-h-[36px] !py-1" onClick={() => { navigator.clipboard?.writeText(link(i.token)); setMsg(`Invite link for ${i.email} copied.`) }}>Copy invite link</button>
                  <button className="text-sm underline text-soft hover:text-bad" disabled={busy} onClick={() => call('cancel-invite', { inviteId: i.id }, `Invite for ${i.email} cancelled.`)}>Cancel</button>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
