import { useState } from 'react'
import { fn } from '../lib/api'
import { PageHead } from '../ui/fields'
import { useSession } from './session'
import { Avatar, useTeam } from './people'
import { ago } from './Links'
import { canEdit, LEVELS, levelOf } from './access'

type Level = 'editor' | 'sales'
const toRole = (l: Level) => (l === 'sales' ? 'sales' : 'manager')

export function Team() {
  const { tenant } = useSession()
  const { team, reload } = useTeam()
  const [email, setEmail] = useState('')
  const [level, setLevel] = useState<Level>('editor')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const myRole = team?.myRole ?? tenant?.role
  const mayInvite = canEdit(myRole)
  const link = (token: string) => `${location.origin}/app/onboarding?invite=${token}`
  const copy = (token: string) => navigator.clipboard?.writeText(link(token)).catch(() => undefined)

  const call = async <T,>(path: string, body: Record<string, unknown>, done?: (r: T) => string) => {
    if (!tenant) return
    setBusy(true)
    setMsg(null)
    try {
      const r = await fn<T>('staff', `team/${path}`, { body: { tenantId: tenant.id, ...body } })
      await reload()
      if (done) setMsg({ ok: true, text: done(r) })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  // Emailed when email is set up; otherwise the link is copied so it can go by WhatsApp or email.
  const sentText = (r: { email: string; token: string; emailed?: boolean }) => {
    if (r.emailed) return `Invite emailed to ${r.email}.`
    void copy(r.token)
    return `Invite ready for ${r.email}. The link is copied: send it to them by email or WhatsApp.`
  }
  const invite = async (e: React.FormEvent) => {
    e.preventDefault()
    await call<{ email: string; token: string; emailed?: boolean }>('invite', { email, role: toRole(level) }, (r) => { setEmail(''); return sentText(r) })
  }

  return (
    <div className="max-w-3xl">
      <PageHead title="Team" sub="Everyone sees every request and can take one over. Editors also change the setup. The account owner decides who is on the team and at which level." />

      <div className="card divide-y divide-line mb-6">
        {(team?.members ?? []).map((m) => (
          <div key={m.userId} className="px-5 py-4 flex flex-wrap items-center gap-3">
            <Avatar m={m} size={40} />
            <div className="flex-1 min-w-[180px]">
              <div className="font-bold">
                {m.name}
                {m.userId === team?.me && <span className="text-soft font-normal"> (you)</span>}
                {m.owner ? <span className="chip chip-option ml-2 !text-xs">Account owner</span> : <span className="chip ml-2 !text-xs">{LEVELS[levelOf(m.role)].label}</span>}
              </div>
              <div className="text-sm text-soft">{[m.email, m.joinedAt ? `joined ${new Date(m.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : '', m.lastActiveAt ? `active ${ago(m.lastActiveAt)}` : ''].filter(Boolean).join(' · ')}</div>
            </div>
            {team?.iAmOwner && m.userId !== team.me && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <select className="field !py-1.5 !w-auto text-sm" aria-label={`Access for ${m.name}`} disabled={busy} value={levelOf(m.role)} onChange={(e) => call('role', { userId: m.userId, role: toRole(e.target.value as Level) }, () => `${m.name} is now ${LEVELS[e.target.value as Level].label}.`)}>
                  <option value="editor">Editor</option>
                  <option value="sales">Sales</option>
                </select>
                <button className="underline text-soft hover:text-ink" disabled={busy} onClick={() => confirm(`Make ${m.name} the account owner? You stay on the team as an editor.`) && call('transfer', { userId: m.userId }, () => `${m.name} is now the account owner.`)}>Make account owner</button>
                <button className="underline text-bad" disabled={busy} onClick={() => confirm(`Remove ${m.name} from the team? Their requests become unassigned.`) && call('remove', { userId: m.userId }, () => `${m.name} was removed.`)}>Remove</button>
              </div>
            )}
          </div>
        ))}
        {!team && <div className="px-5 py-4 text-soft">Loading…</div>}
      </div>

      {mayInvite ? (
        <form onSubmit={invite} className="card p-5 space-y-4">
          <h2 className="font-display text-xl">Invite someone</h2>
          <label className="block">
            <span className="block text-sm text-soft mb-1">Their work email</span>
            <input className="field" type="email" placeholder="name@your-venue.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <fieldset>
            <legend className="text-sm text-soft mb-2">Access</legend>
            <div className="grid sm:grid-cols-2 gap-2">
              {(['editor', 'sales'] as const).map((l) => (
                <label key={l} className={`rounded-[12px] border-2 p-3 cursor-pointer ${level === l ? 'border-ink bg-blush' : 'border-line bg-white'}`}>
                  <span className="flex items-center gap-2 font-bold"><input type="radio" name="level" checked={level === l} onChange={() => setLevel(l)} />{LEVELS[l].label}</span>
                  <span className="block text-sm mt-1">{LEVELS[l].can}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-primary" disabled={busy}>Send invite</button>
            <span className="text-sm text-soft">They sign in with that email, with Google or a password. The invite works for 14 days.</span>
          </div>
        </form>
      ) : (
        <p className="card p-5 text-soft">To add someone to the team, ask the account owner or an editor.</p>
      )}
      {msg && <p role="status" className={`text-sm mt-3 ${msg.ok ? '' : 'text-bad'}`}>{msg.text}</p>}

      {(team?.invites.length ?? 0) > 0 && (
        <>
          <h2 className="font-display text-xl mt-8 mb-2">Waiting to join</h2>
          <div className="card divide-y divide-line text-sm">
            {team!.invites.map((i) => (
              <div key={i.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                <span>
                  <span className="font-medium">{i.email}</span> <span className="chip !text-xs ml-1">{LEVELS[levelOf(i.role)].label}</span>
                  <span className="text-soft"> · invited {ago(i.created_at)}{i.expires_at ? ` · valid until ${new Date(i.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}</span>
                </span>
                {mayInvite && (
                  <span className="flex flex-wrap items-center gap-3">
                    <button className="btn btn-ghost !min-h-[36px] !py-1" disabled={busy} onClick={() => call<{ email: string; token: string; emailed?: boolean }>('resend-invite', { inviteId: i.id }, sentText)}>Send again</button>
                    <button className="underline text-soft hover:text-ink" onClick={() => { void copy(i.token); setMsg({ ok: true, text: `Invite link for ${i.email} copied.` }) }}>Copy link</button>
                    <button className="underline text-soft hover:text-bad" disabled={busy} onClick={() => call('cancel-invite', { inviteId: i.id }, () => `Invite for ${i.email} cancelled.`)}>Cancel</button>
                  </span>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
