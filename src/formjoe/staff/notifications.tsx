import { useEffect, useState } from 'react'
import { NOTICE_INFO, NOTICE_KINDS, noticeRule, recipientsFor, type NoticeKind, type NoticeRule } from '@domain/notices.ts'
import { supabase } from '../lib/supabase'
import { useCatalog, useSession } from './session'
import { useTeam } from './people'

const list = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)

/**
 * Settings → Notifications: who gets which team email, for this venue only.
 * Team members are picked from the team; anyone else (chef, reception) is an email address.
 */
export function NotificationsCard() {
  const { tenant } = useSession()
  const { tenantRow, reload } = useCatalog()
  const { team } = useTeam()
  const [rules, setRules] = useState<Record<NoticeKind, NoticeRule> | null>(null)
  const [extra, setExtra] = useState<Record<NoticeKind, string>>({} as Record<NoticeKind, string>)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!tenantRow) return
    const t = tenantRow as Record<string, unknown>
    const legacy = { notify: t.notify_emails as string[], kitchen: t.kitchen_emails as string[], ops: t.ops_emails as string[] }
    const r = Object.fromEntries(NOTICE_KINDS.map((k) => [k, noticeRule(t.notifications as never, k, legacy)])) as Record<NoticeKind, NoticeRule>
    setRules(r)
    setExtra(Object.fromEntries(NOTICE_KINDS.map((k) => [k, r[k].emails.join(', ')])) as Record<NoticeKind, string>)
  }, [tenantRow])
  if (!rules || !tenant) return null

  const members = (team?.members ?? []).map((m) => ({ userId: m.userId, email: m.email, name: m.name }))
  const patch = (k: NoticeKind, p: Partial<NoticeRule>) => { setRules({ ...rules, [k]: { ...rules[k], ...p } }); setState('idle') }
  const save = async () => {
    setState('saving')
    setErr(null)
    const value = Object.fromEntries(NOTICE_KINDS.map((k) => [k, { ...rules[k], emails: list(extra[k] ?? '') }]))
    const { error } = await supabase.from('tenants').update({ notifications: value }).eq('id', tenant.id)
    if (error) { setErr(error.message); setState('idle'); return }
    await reload()
    setState('saved')
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
        <div>
          <h2 className="font-display text-2xl">Notifications</h2>
          <p className="text-soft text-sm">Who on your team gets which email. Add anyone else, such as the chef or reception, by email address.</p>
        </div>
        <button className="btn btn-primary" disabled={state === 'saving'} onClick={save}>{state === 'saved' ? 'Saved ✓' : state === 'saving' ? 'Saving…' : 'Save notifications'}</button>
      </div>
      {err && <p className="text-bad text-sm mb-3">{err}</p>}
      <div className="space-y-3">
        {NOTICE_KINDS.map((k) => {
          const r = rules[k]
          const info = NOTICE_INFO[k]
          const preview = recipientsFor({ ...r, handler: false, emails: list(extra[k] ?? '') }, members)
          return (
            <div key={k} className={`card p-5 ${r.on ? '' : 'opacity-70'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-bold">{info.title}</div>
                  <div className="text-sm text-soft">{info.when}</div>
                </div>
                <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                  <input type="checkbox" checked={r.on} onChange={(e) => patch(k, { on: e.target.checked })} /> {r.on ? 'On' : 'Off'}
                </label>
              </div>
              {r.on && (
                <div className="mt-4 space-y-3 text-sm">
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {info.handler && (
                      <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={r.handler} onChange={(e) => patch(k, { handler: e.target.checked })} /> Whoever handles the request</label>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={r.everyone} onChange={(e) => patch(k, { everyone: e.target.checked })} /> Everyone on the team</label>
                  </div>
                  {!r.everyone && members.length > 0 && (
                    <div className="flex flex-wrap gap-2" role="group" aria-label={`${info.title}: team members`}>
                      {members.map((m) => {
                        const on = r.members.includes(m.userId)
                        return (
                          <button key={m.userId} type="button" aria-pressed={on} onClick={() => patch(k, { members: on ? r.members.filter((x) => x !== m.userId) : [...r.members, m.userId] })}
                            className={`chip !py-1.5 ${on ? 'chip-option' : ''}`}>{on ? '✓ ' : '+ '}{m.name}</button>
                        )
                      })}
                    </div>
                  )}
                  <label className="block">
                    <span className="block text-soft mb-1">Other addresses</span>
                    <input className="field" placeholder="chef@your-venue.com, reception@your-venue.com" value={extra[k] ?? ''} onChange={(e) => { setExtra({ ...extra, [k]: e.target.value }); setState('idle') }} />
                  </label>
                  <p className="text-soft">
                    {preview.length
                      ? <>Goes to: {preview.join(', ')}{info.handler && r.handler ? <> plus whoever handles the request</> : null}</>
                      : info.handler && r.handler ? 'Goes to whoever handles the request (the whole team while nobody does).' : <span className="text-warn">Nobody gets this yet.</span>}
                  </p>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
