import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { setupProgress, type AppliedOp, type CatalogPatch } from '@domain/catalog-patch.ts'
import { fn } from '../lib/api'
import { supabase } from '../lib/supabase'
import { PageHead } from '../ui/fields'
import { JoeAvatar } from '../ui/brand'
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
  ['rooms', 'Rooms', 'Group room rates'],
  ['eventTypes', 'Event types', 'Conference, wedding, party…'],
  ['policies', 'Terms', 'Deposit, cancellation, service fee'],
  ['rules', 'House rules', 'Fees, limits, requirements, tone'],
]

const STARTERS = [
  'Here is our bites menu — add it as a new category.',
  'Add our drinks list: beers, wines, cocktails. Count them toward the minimum drink spend.',
  'Create a new hall from these photos.',
  'Add a Brunch category with two set menus per person.',
  'Fill in every missing Bulgarian translation.',
]

export async function toAttachment(file: File): Promise<Attachment> {
  if (file.type.startsWith('text/') || /\.(csv|txt|md)$/i.test(file.name)) return { kind: 'text', value: await file.text(), name: file.name }
  const data = await new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = rej
    r.readAsDataURL(file)
  })
  return { kind: file.type === 'application/pdf' ? 'pdf' : 'image', value: data, name: file.name }
}

export function Setup() {
  const { tenant } = useSession()
  const { catalog, reload } = useCatalog()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [busy, setBusy] = useState(false)
  const [keep, setKeep] = useState<Record<number, Set<number>>>({})
  const fileRef = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!tenant) return
    supabase.from('setup_messages').select('*').eq('tenant_id', tenant.id).order('id').limit(100).then(({ data }) => setMsgs((data as unknown as Msg[]) ?? []))
  }, [tenant])
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs.length, busy])

  const send = async (message = text) => {
    if (!tenant || (!message.trim() && !files.length)) return
    const urls: Attachment[] = (message.match(/https?:\/\/\S+/g) ?? []).map((u) => ({ kind: 'url' as const, value: u }))
    const attachments = [...files, ...urls]
    setMsgs((m) => [...m, { role: 'user', content: message, attachments: attachments.map((a) => ({ kind: a.kind, name: a.name ?? a.value })) }])
    setText('')
    setFiles([])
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

  const decide = async (m: Msg, apply: boolean) => {
    if (!tenant || !m.id) return
    setBusy(true)
    try {
      await fn('staff', `setup/${apply ? 'apply' : 'dismiss'}`, { body: { tenantId: tenant.id, messageId: m.id, keep: apply ? [...(keep[m.id] ?? [])] : undefined } })
      setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, patch_status: apply ? 'applied' : 'dismissed' } : x)))
      if (apply) await reload()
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
            {!msgs.length && (
              <div className="text-soft space-y-3">
                <div className="flex items-start gap-3">
                  <JoeAvatar />
                  <p className="rounded-[14px] rounded-tl-[4px] border border-line bg-white px-4 py-3 font-display italic font-normal text-[19px] leading-[27px] text-ink">Where should we start?</p>
                </div>
                <div className="flex flex-wrap gap-2 pl-12">{STARTERS.map((s) => <button key={s} className="pill !text-[14px] !py-1.5" onClick={() => setText(s)}>{s}</button>)}</div>
              </div>
            )}
            {msgs.map((m, i) => (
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
                      <p className="rounded-[14px] rounded-tl-[4px] border border-line bg-white px-4 py-3 font-display italic font-normal text-[19px] leading-[27px] text-ink whitespace-pre-wrap">{m.content}</p>
                    </div>
                    {m.patch && <Review m={m} keep={m.id ? keep[m.id] : undefined} setKeep={(s) => m.id && setKeep((k) => ({ ...k, [m.id!]: s }))} onDecide={(a) => decide(m, a)} busy={busy} />}
                  </div>
                )}
              </div>
            ))}
            {busy && <p className="text-soft text-sm">Reading…</p>}
            <div ref={end} />
          </div>
          <div className="border-t border-line bg-white p-3">
            {files.length > 0 && <div className="flex flex-wrap gap-2 mb-2">{files.map((f, i) => <span key={i} className="chip">📎 {f.name} <button onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></span>)}</div>}
            <div className="flex items-end gap-2">
              <button className="btn btn-ghost !px-3 whitespace-nowrap" onClick={() => fileRef.current?.click()} aria-label="Attach a file">📎 <span className="hidden sm:inline">Upload</span></button>
              <input ref={fileRef} type="file" multiple accept="image/*,application/pdf,.csv,.txt" className="hidden" onChange={async (e) => { const list = [...(e.target.files ?? [])].slice(0, 6); setFiles([...files, ...(await Promise.all(list.map(toAttachment)))]); e.target.value = '' }} />
              <textarea className="field min-h-11 max-h-40 text-[15px] !rounded-[22px] !px-4" rows={1} placeholder="Describe a change, paste a link, or attach a menu…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
              <button className="btn btn-primary !rounded-full" disabled={busy} onClick={() => send()}>Send</button>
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

export function Review({ m, keep, setKeep, onDecide, busy }: { m: Msg; keep?: Set<number>; setKeep: (s: Set<number>) => void; onDecide: (apply: boolean) => void; busy: boolean }) {
  const ops = m.patch!.ops
  const applied = m.preview?.applied ?? []
  const errors = m.preview?.errors ?? []
  const status = m.patch_status
  return (
    <div className="rounded-2xl border border-line overflow-hidden">
      <div className="bg-cream/60 px-4 py-2.5 text-sm flex justify-between">
        <span className="font-medium">{m.patch!.summary?.en ?? `${ops.length} changes`}</span>
        {status !== 'proposed' && <span className={status === 'applied' ? 'text-ok' : 'text-soft'}>{status === 'applied' ? 'Applied' : 'Dismissed'}</span>}
      </div>
      <ul className="divide-y divide-line text-sm">
        {ops.map((op, i) => {
          const a = applied.find((x) => x.index === i)
          const e = errors.find((x) => x.index === i)
          const value = 'value' in op ? (op.value as Record<string, unknown>) : null
          const price = value?.price as { eur?: number; amount?: number } | undefined
          const priceText = price ? (price.eur != null ? `€${Number(price.eur).toFixed(2)}` : price.amount != null ? `€${(price.amount / 100).toFixed(2)}` : '') : ''
          return (
            <li key={i} className={`px-4 py-2 flex items-center gap-3 ${e ? 'bg-bad-soft/50' : ''}`}>
              {status === 'proposed' && !e && (
                <input type="checkbox" checked={keep?.has(i) ?? true} onChange={(ev) => { const s = new Set(keep); if (ev.target.checked) s.add(i); else s.delete(i); setKeep(s) }} />
              )}
              <span className={`chip !text-[11px] ${a?.kind === 'delete' ? '!bg-bad-soft !text-bad' : a?.kind === 'update' ? '!bg-accent-soft !text-accent-deep' : '!bg-ok-soft !text-ok'}`}>{e ? 'skip' : a?.kind ?? op.op}</span>
              <span className="flex-1">{a?.label ?? (value?.name as { en?: string })?.en ?? ('id' in op ? op.id : '')}<span className="text-soft"> · {a?.entity.replace('_', ' ')}</span>{e && <span className="text-bad"> — {e.message}</span>}</span>
              <span className="tabular-nums text-soft">{priceText}</span>
            </li>
          )
        })}
      </ul>
      {status === 'proposed' && (
        <div className="px-4 py-3 flex justify-end gap-2 border-t border-line">
          <button className="btn btn-ghost !py-1.5" disabled={busy} onClick={() => onDecide(false)}>Dismiss</button>
          <button className="btn btn-primary !py-1.5" disabled={busy || !keep?.size} onClick={() => onDecide(true)}>Apply {keep?.size ?? 0} changes</button>
        </div>
      )}
    </div>
  )
}
