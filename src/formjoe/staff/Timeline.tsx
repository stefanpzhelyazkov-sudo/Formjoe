import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { table } from '../lib/supabase'
import { ago, fmtDate } from './Links'
import { useSession } from './session'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

const ICON: Record<string, string> = {
  note: '✎', call: '☎', email: '✉', task: '☐', status: '●', link_created: '⊕', link_sent: '✉', link_opened: '◉', link_revoked: '⊘',
  offer_sent: '€', offer_viewed: '◉', offer_accepted: '✓', changes_requested: '↺', submitted: '➤', system: '·',
}

/**
 * The client timeline: everything that happened (links opened, offers viewed, accepted…) plus
 * the team's notes, calls and tasks. Scoped to one inquiry or one contact.
 */
export function Timeline({ inquiryId, contactId, showInquiry = false }: { inquiryId?: string; contactId?: string; showInquiry?: boolean }) {
  const { tenant, session } = useSession()
  const user = session?.user
  const [items, setItems] = useState<Row[]>([])
  const [kind, setKind] = useState<'note' | 'call' | 'task'>('note')
  const [body, setBody] = useState('')
  const [due, setDue] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!tenant) return
    let q = table('activities').select('*').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(200)
    if (inquiryId) q = q.eq('inquiry_id', inquiryId)
    else if (contactId) q = q.eq('contact_id', contactId)
    const { data } = await q
    setItems(data ?? [])
  }, [tenant, inquiryId, contactId])
  useEffect(() => { load() }, [load])

  const add = async () => {
    if (!tenant || !body.trim()) return
    setErr(null)
    const { error } = await table('activities').insert({
      tenant_id: tenant.id, inquiry_id: inquiryId ?? null, contact_id: contactId ?? null, kind, body: body.trim(),
      due_at: kind === 'task' && due ? new Date(`${due}T09:00:00`).toISOString() : null,
      assigned_to: kind === 'task' ? user?.id ?? null : null, created_by: user?.id ?? null,
    })
    if (error) return setErr(error.message)
    setBody('')
    setDue('')
    await load()
  }
  const toggle = async (a: Row) => {
    await table('activities').update({ done_at: a.done_at ? null : new Date().toISOString() }).eq('id', a.id)
    await load()
  }

  const open = items.filter((a) => a.kind === 'task' && !a.done_at)
  const rest = items.filter((a) => !(a.kind === 'task' && !a.done_at))

  return (
    <div>
      <div className="flex gap-1 mb-2">
        {(['note', 'call', 'task'] as const).map((k) => (
          <button key={k} onClick={() => setKind(k)} className={`chip !text-xs !px-3 ${kind === k ? '!bg-ink !text-paper' : ''}`}>{k === 'note' ? 'Note' : k === 'call' ? 'Call' : 'Task'}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <input className="field !py-2 text-sm" placeholder={kind === 'task' ? 'e.g. Call back about the menu' : kind === 'call' ? 'What was discussed?' : 'Add a note for the team'} value={body} onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add() }} />
        {kind === 'task' && <input className="field !py-2 !w-40 text-sm" type="date" value={due} onChange={(e) => setDue(e.target.value)} />}
        <button className="btn btn-primary !py-2" disabled={!body.trim()} onClick={add}>Add</button>
      </div>
      {err && <p className="text-bad text-sm mt-2">{err}</p>}

      {open.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {open.map((a) => (
            <li key={a.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={false} onChange={() => toggle(a)} />
              <span className="flex-1">{a.body}{a.due_at && <span className={`ml-2 ${Date.parse(a.due_at) < Date.now() ? 'text-bad' : 'text-soft'}`}>due {fmtDate(a.due_at)}</span>}</span>
            </li>
          ))}
        </ul>
      )}

      <ol className="mt-4 space-y-3 border-l border-line pl-4">
        {rest.map((a) => (
          <li key={a.id} className="relative text-sm">
            <span className="absolute -left-[23px] top-0 h-4 w-4 grid place-items-center rounded-full bg-paper text-[10px] text-soft border border-line">{ICON[a.kind] ?? '·'}</span>
            <div className={a.kind === 'task' ? 'line-through text-soft' : ''}>{a.body || a.kind.replace('_', ' ')}</div>
            <div className="text-xs text-mute">
              {ago(a.created_at)}
              {showInquiry && a.inquiry_id && <> · <Link className="hover:underline" to={`/app/inquiries/${a.inquiry_id}`}>request</Link></>}
              {a.kind === 'task' && <button className="ml-2 text-accent-deep" onClick={() => toggle(a)}>reopen</button>}
            </div>
          </li>
        ))}
        {!items.length && <li className="text-sm text-soft">Nothing yet.</li>}
      </ol>
    </div>
  )
}
