import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { setupProgress, type AppliedOp, type CatalogPatch } from '@domain/catalog-patch.ts'
import { fn } from '../lib/api'
import { supabase } from '../lib/supabase'
import { PageHead } from '../ui/fields'
import { JoeAvatar } from '../ui/brand'
import { Review } from './proposal'
import { forgetImported, rememberImported } from './imported'
import { UPLOAD_ACCEPT, UploadChips, useUploads } from './uploads'
import { useCatalog, useSession } from './session'

export interface Attachment { kind: 'image' | 'pdf' | 'url' | 'text'; value: string; name?: string }
export interface Msg {
  id?: number
  role: 'user' | 'assistant'
  content: string
  patch?: CatalogPatch | null
  patch_status?: 'proposed' | 'applied' | 'dismissed' | null
  preview?: { applied: AppliedOp[]; errors: { index: number; message: string }[] } | null
  attachments?: { kind: string; name: string }[]
}

const CHECKS: [keyof ReturnType<typeof setupProgress>['checks'], string, string][] = [
  ['spaces', 'Spaces', 'Halls with setups, capacities and photos'],
  ['fnb', 'Food and drinks', 'Menus, bites, drinks, packages'],
  ['extras', 'Extras', 'Equipment and services'],
  ['rooms', 'Hotel accommodation', 'Group room rates'],
  ['eventTypes', 'Event types', 'Conference, wedding, party…'],
  ['policies', 'Terms', 'Deposit, cancellation, service fee'],
  ['rules', 'Rules', 'Fees, limits, requirements, tone'],
]

const STARTERS = [
  'Here is our bites menu — add it as a new category.',
  'Add our drinks list: beers, wines, cocktails. Count them toward the minimum drink spend.',
  'Create a new hall from these photos.',
  'Add a Brunch category with two set menus per person.',
  'Fill in every missing Bulgarian translation.',
]


/** Dismissed suggestions are gone: drop Joe's answer and the request that led to it. */
export function withoutDismissed(msgs: Msg[]): Msg[] {
  const out: Msg[] = []
  for (const m of msgs) {
    if (m.role === 'assistant' && m.patch_status === 'dismissed') {
      if (out.length && out[out.length - 1].role === 'user') out.pop()
      continue
    }
    out.push(m)
  }
  return out
}

export function Setup() {
  const { tenant } = useSession()
  const { catalog, reload } = useCatalog()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const up = useUploads(tenant?.id)
  const [busy, setBusy] = useState(false)
  const [keep, setKeep] = useState<Record<number, Set<number>>>({})
  const fileRef = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const shown = withoutDismissed(msgs)

  useEffect(() => {
    if (!tenant) return
    supabase.from('setup_messages').select('*').eq('tenant_id', tenant.id).order('id').limit(100).then(({ data }) => setMsgs((data as unknown as Msg[]) ?? []))
  }, [tenant])
  useEffect(() => {
    // Keep the newest message in view inside the chat box without moving the page.
    const box = end.current?.parentElement
    if (box) box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' })
  }, [msgs.length, busy])

  const send = async (message = text) => {
    if (!tenant || up.reading || (!message.trim() && !up.ready.length)) return
    const urls: Attachment[] = (message.match(/https?:\/\/\S+/g) ?? []).map((u) => ({ kind: 'url' as const, value: u }))
    const attachments = [...up.ready, ...urls]
    setMsgs((m) => [...m, { role: 'user', content: message, attachments: attachments.map((a) => ({ kind: a.kind, name: a.name ?? a.value })) }])
    setText('')
    up.clear()
    setBusy(true)
    try {
      const r = await fn<{ messageId: number; reply: string; questions: string[]; patch: CatalogPatch | null; preview: Msg['preview'] }>('staff', 'setup/turn', { body: { tenantId: tenant.id, message, attachments } })
      setMsgs((m) => [...m, { id: r.messageId, role: 'assistant', content: [r.reply, ...r.questions.map((q) => `• ${q}`)].filter(Boolean).join('\n'), patch: r.patch, patch_status: r.patch ? 'proposed' : null, preview: r.preview }])
      if (r.patch) setKeep((k) => ({ ...k, [r.messageId]: new Set(r.patch!.ops.map((_, i) => i).filter((i) => !r.preview?.errors.some((e) => e.index === i))) }))
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', content: `Something went wrong: ${(e as Error).message}` }])
    } finally {
      setBusy(false)
    }
  }

  const decide = async (m: Msg, apply: boolean, edits: { index: number; value: unknown }[], kept: number[]) => {
    if (!tenant || !m.id) return
    setBusy(true)
    try {
      const r = await fn<{ undo?: NonNullable<CatalogPatch['undo']> }>('staff', `setup/${apply ? 'apply' : 'dismiss'}`, { body: { tenantId: tenant.id, messageId: m.id, keep: apply ? kept : undefined, edits: apply ? edits : undefined } })
      if (r?.undo) rememberImported(r.undo.items.filter((x) => x.kind === 'create').map((x) => x.id))
      setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, patch_status: apply ? 'applied' : 'dismissed', patch: x.patch && r?.undo ? { ...x.patch, undo: r.undo } : x.patch } : x)))
      if (apply) await reload()
    } finally {
      setBusy(false)
    }
  }

  const undo = async (m: Msg) => {
    if (!tenant || !m.id) return
    setBusy(true)
    try {
      await fn('staff', 'setup/undo', { body: { tenantId: tenant.id, messageId: m.id } })
      if (m.patch?.undo) forgetImported(m.patch.undo.items.map((x) => x.id))
      setMsgs((all) => all.map((x) => (x.id === m.id && x.patch?.undo ? { ...x, patch: { ...x.patch, undo: { ...x.patch.undo, undone: true } } } : x)))
      await reload()
    } finally {
      setBusy(false)
    }
  }

  const testAsClient = async () => {
    if (!tenant) return
    const r = await fn<{ url: string }>('staff', 'preview', { body: { tenantId: tenant.id } })
    window.open(new URL(r.url).pathname, '_blank')
  }

  const progress = catalog ? setupProgress(catalog) : null

  return (
    <div>
      <PageHead
        eyebrow="Venue setup"
        title="Setup assistant"
        sub="Send what you already have (menus, photos, price lists, your website) and I'll build your catalog. Nothing changes until you approve it."
        actions={<button className="btn btn-ghost" onClick={testAsClient}>Test as a client ↗</button>}
      />
      <ol className="flex flex-wrap gap-2 mb-5" aria-label="Setup steps">
        {CHECKS.map(([k, label], i) => {
          const done = !!progress?.checks[k]
          const current = !done && CHECKS.findIndex(([kk]) => !progress?.checks[kk]) === i
          return (
            <li key={k} className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-bold border-2 ${done ? 'bg-volt border-ink' : current ? 'bg-white border-ink' : 'border-dashed border-soft text-soft'}`}>
              {done && <span aria-hidden>✓</span>}
              {label}
            </li>
          )
        })}
      </ol>
      <div className="grid lg:grid-cols-[1fr_300px] gap-6">
        <div className="panel overflow-hidden flex flex-col min-h-[60vh]">
          <div className="flex-1 p-5 space-y-4 overflow-auto max-h-[65vh] bg-paper">
            {!shown.length && (
              <div className="text-soft space-y-3">
                <div className="flex items-start gap-3">
                  <JoeAvatar />
                  <p className="rounded-[14px] rounded-tl-[4px] border border-line bg-white px-4 py-3 font-display font-normal text-[17px] leading-[26px] text-ink">Where should we start?</p>
                </div>
                <div className="flex flex-wrap gap-2 pl-12">{STARTERS.map((s) => <button key={s} className="pill !text-[14px] !py-1.5" onClick={() => setText(s)}>{s}</button>)}</div>
              </div>
            )}
            {shown.map((m, i) => (
              <div key={m.id ?? `l${i}`} className={m.role === 'user' ? 'flex justify-end' : ''}>
                {m.role === 'user' ? (
                  <div className="max-w-[min(85%,420px)] rounded-[14px] rounded-tr-[4px] bg-ink text-paper px-4 py-2.5 text-[15px] leading-[22px] whitespace-pre-wrap">
                    {m.content}
                    {!!m.attachments?.length && <div className="mt-1 text-paper/70 text-xs">{m.attachments.map((a) => `📎 ${a.name}`).join('  ')}</div>}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <JoeAvatar />
                      <p className="rounded-[14px] rounded-tl-[4px] border border-line bg-white px-4 py-3 font-display font-normal text-[17px] leading-[26px] text-ink whitespace-pre-wrap">{m.content}</p>
                    </div>
                    {m.patch && catalog && <Review m={m} catalog={catalog} keep={m.id ? keep[m.id] : undefined} setKeep={(s) => m.id && setKeep((k) => ({ ...k, [m.id!]: s }))} onDecide={(a, edits, kept) => decide(m, a, edits, kept)} onUndo={() => undo(m)} busy={busy} />}
                  </div>
                )}
              </div>
            ))}
            {busy && <p className="text-soft text-sm">Reading…</p>}
            <div ref={end} />
          </div>
          <div className="border-t border-line bg-white p-3">
            {up.items.length > 0 && <div className="mb-2"><UploadChips items={up.items} onRemove={up.remove} /></div>}
            <div className="flex items-end gap-2">
              <button className="btn btn-ghost !px-3 whitespace-nowrap" onClick={() => fileRef.current?.click()} aria-label="Attach a file">📎 <span className="hidden sm:inline">Upload</span></button>
              <input ref={fileRef} type="file" multiple accept={UPLOAD_ACCEPT} className="hidden" onChange={(e) => { void up.add(e.target.files); e.target.value = '' }} />
              <textarea className="field min-h-11 max-h-40 text-[15px] !rounded-[22px] !px-4" rows={1} placeholder="Describe a change, paste a link, or attach a menu…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
              <button className="btn btn-primary !rounded-full" disabled={busy || up.reading} onClick={() => send()}>{up.reading ? 'Opening…' : 'Send'}</button>
            </div>
          </div>
        </div>
        <aside className="space-y-4">
          <div className="card p-5">
            <div className="flex justify-between items-baseline"><span className="eyebrow text-soft">What Joe has set up so far</span><span className="text-soft text-sm font-bold">{progress?.percent ?? 0}%</span></div>
            <div className="h-2 rounded-full bg-cream mt-3 border border-line overflow-hidden"><div className="h-full bg-volt transition-all" style={{ width: `${progress?.percent ?? 0}%` }} /></div>
            <ul className="mt-4 space-y-2.5">
              {CHECKS.map(([k, label, hint]) => (
                <li key={k} className="flex gap-3 text-sm">
                  <span className={`mt-0.5 h-5 w-5 shrink-0 rounded-full grid place-items-center text-[11px] font-bold ${progress?.checks[k] ? 'bg-volt border-2 border-ink' : 'border-2 border-dashed border-soft'}`}>{progress?.checks[k] ? '✓' : ''}</span>
                  <span><span className="font-medium">{label}</span><br /><span className="text-soft">{hint}</span></span>
                </li>
              ))}
            </ul>
            <Link to="/app/catalog" className="btn btn-ghost w-full mt-4">Open catalog editor</Link>
          </div>
          {progress?.canGoLive && tenant && (
            <div className="card p-5 text-sm">
              <div className="font-medium">Your public link is live</div>
              <a className="text-accent-deep break-all" href={`/${tenant.slug}`} target="_blank" rel="noreferrer">{location.host}/{tenant.slug}</a>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

