import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { applyPatch, setupProgress, type CatalogPatch } from '@domain/catalog-patch.ts'
import { tx } from '@domain/i18n.ts'
import type { Catalog, EventType, Localized, Policy, Rule } from '@domain/types.ts'
import { policyToRow } from '@domain/db.ts'
import { sanitizeHtml, textToHtml } from '@domain/richtext.ts'
import { DepositFields, RichTextL, type DepositValue } from '../ui/richtext'
import { RuleBuilder } from './rule-builder'
import { CatIcon } from '../ui/icons'
import { PackageExample } from './package-example'
import { fn } from '../lib/api'
import { maySignUp } from '../lib/launch'
import { NotOpenYet, type InviteInfo } from './Login'
import { LEVELS } from './access'

/** Before launch, a new login with no venue and no invite is closed again and signed out; they see the launch list. */
function ClosedSignup() {
  const [done, setDone] = useState(false)
  const once = useRef(false)
  useEffect(() => {
    if (once.current) return
    once.current = true
    void fn<{ closed: boolean; invite?: string | null }>('staff', 'account/close-unused', { method: 'POST', body: { early: maySignUp() } })
      .then((r) => {
        // Invited, but the invite link got lost on the way in: take them to it instead.
        if (r?.invite) { window.location.replace(`/app/onboarding?invite=${r.invite}`); throw new Error('redirect') }
        return r
      })
      .catch((e) => { if ((e as Error).message === 'redirect') throw e; return null })
      // Signed out, the app would bounce to sign-in; send them to the launch list instead.
      .then(() => { void supabase.auth.signOut().finally(() => { setDone(true); window.location.replace('/app/signup') }) }, () => undefined)
  }, [])
  if (!done) return <main className="min-h-screen grid place-items-center text-soft">One moment…</main>
  return <NotOpenYet />
}
import { supabase } from '../lib/supabase'
import { checkRules } from '@domain/rules.ts'
import { Label, LField, NumberField } from '../ui/fields'
import { Editor, FnbTab, List, newId, ServicesTab, upload } from './Catalog'
import { blankRule, defaultEffect, RuleCard, RuleEditor } from './Rules'
import { type Attachment, type Msg } from './Setup'
import { Review } from './proposal'
import { JoeAvatar } from '../ui/brand'
import { forgetImported, rememberImported } from './imported'
import { EmptyGuide, FirstTip, FNB_STARTERS, ModeChoice, SERVICE_STARTERS, SwitchToSelf, useSetupMode } from './guides'
import { UPLOAD_ACCEPT, UPLOAD_LIMITS, UploadChips, useUploads } from './uploads'
import { table } from '../lib/supabase'
import { useCatalog, useSession } from './session'

/**
 * Venue setup wizard. Every step saves as you go, so a venue can leave and resume where it stopped
 * (tenants.onboarding.step). Each step explains why it matters and what clients will see. The catalog
 * steps reuse the catalog editor and can be filled from the venue's website, photos or PDFs through
 * the setup assistant; nothing the AI reads is saved until staff approve it.
 */

const STEPS = [
  { key: 'venue', title: 'Your venue', hint: 'Name, link, address, event types' },
  { key: 'business', title: 'Business details', hint: 'Legal entity, VAT, currency' },
  { key: 'branding', title: 'Branding', hint: 'Logo, photo, colour' },
  { key: 'halls', title: 'Halls and spaces', hint: 'Photos, setups, capacity, pricing' },
  { key: 'fnb', title: 'Food and drinks', hint: 'Menus, bites, drinks, packages' },
  { key: 'extras', title: 'Services and accommodation', hint: 'Equipment, entertainment, packages, hotel rooms' },
  { key: 'terms', title: 'Terms & rules', hint: 'Deposit, conditions, house rules' },
  { key: 'live', title: 'Go live', hint: 'Test and publish your link' },
] as const
type StepKey = (typeof STEPS)[number]['key']

const COUNTRIES: { code: string; name: string; currency: string; vat: [number, number] }[] = [
  { code: 'BG', name: 'Bulgaria', currency: 'EUR', vat: [20, 9] },
  { code: 'RO', name: 'Romania', currency: 'RON', vat: [21, 11] },
  { code: 'GR', name: 'Greece', currency: 'EUR', vat: [24, 13] },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', vat: [21, 9] },
  { code: 'DE', name: 'Germany', currency: 'EUR', vat: [19, 7] },
  { code: 'XX', name: 'Other', currency: 'EUR', vat: [20, 10] },
]

const VENUE_TYPES = ['Hotel', 'Conference hall', 'Conference centre', 'Wedding hall', 'Wedding venue', 'Banquet hall', 'Reception hall / lobby', 'Restaurant', 'Rooftop / bar', 'Event venue', 'Other']

const EVENT_PRESETS: { en: string; bg: string; icon: string }[] = [
  { en: 'Conference', bg: 'Конференция', icon: 'mic' },
  { en: 'Meeting', bg: 'Среща', icon: 'briefcase' },
  { en: 'Workshop / training', bg: 'Обучение', icon: 'puzzle' },
  { en: 'Corporate party', bg: 'Фирмено парти', icon: 'party' },
  { en: 'Private party', bg: 'Частно парти', icon: 'cheers' },
  { en: 'Wedding', bg: 'Сватба', icon: 'ring' },
  { en: 'Product launch', bg: 'Представяне на продукт', icon: 'rocket' },
  { en: 'Dinner', bg: 'Вечеря', icon: 'plate' },
]

/** Why each step matters, what clients see, and one practical tip. */
const WHY: Record<StepKey, { matters: string; clients: string; tip: string }> = {
  venue: {
    matters: 'Your name, link and the events you host decide how FormJoe greets clients and which halls and catering it suggests.',
    clients: 'Your name on the booking page, your address on the offer, and the event types to choose from.',
    tip: 'Paste your website and we fill in what we can. You check every field.',
  },
  business: {
    matters: 'Offers are sent in the name of your legal entity, with your VAT rates applied to every line.',
    clients: 'Company name, ID and VAT number in the footer of every offer.',
    tip: 'Hotel accommodation usually has a lower VAT rate than food and drinks. Set both here once.',
  },
  branding: {
    matters: 'Clients decide in seconds whether a page feels like your venue.',
    clients: 'Your logo in the header and a welcome photo on the first screen.',
    tip: 'A wide, bright photo of your best space works better than the façade.',
  },
  halls: {
    matters: 'Halls are what clients choose first. FormJoe matches them by capacity per setup, hours, size and the event type.',
    clients: 'A carousel with your three best photos per hall, the setups that fit their group and a starting price.',
    tip: 'Add every setup you offer (theatre, banquet, cocktail…) with its own capacity. A hall without setups stays a draft.',
  },
  fnb: {
    matters: 'Food and drinks are most of an event budget. FormJoe pre-selects what the client mentions and prices it exactly.',
    clients: 'Your categories in your order, set menus per person and single items by quantity.',
    tip: 'Upload your banquet menu as a PDF or photo. Mark drinks that count toward a minimum spend.',
  },
  extras: {
    matters: 'Equipment, entertainment and packages turn a hall booking into a complete event and a bigger offer.',
    clients: 'Services grouped the way you organise them, packages at one price, and room rates for overnight guests.',
    tip: 'Group services in your own categories, e.g. AV, Entertainment, Decor. Mark items that are free in certain halls.',
  },
  terms: {
    matters: 'The conditions every offer carries, plus the rules your sales team always checks: late finishes, minimum spends, deposits for weddings, what is mandatory.',
    clients: 'A deposit line and a Terms section on each offer, correct prices, and clear reasons when something is not possible.',
    tip: 'Start from your last offer or T&Cs: "Fill in from my files" takes the terms; the examples below cover the rest. Nothing applies until you approve it.',
  },
  live: {
    matters: 'Clients can only start requests once you go live. Test runs never send emails.',
    clients: 'Your link, your website widget, or personal links you send from Inquiries.',
    tip: 'Do one test booking as a client before you share the link.',
  },
}

const toSlug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export function Onboarding() {
  const { tenant, refreshTenants, setTenant } = useSession()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const invite = params.get('invite')
  const { catalog, tenantRow, reload } = useCatalog()
  const [step, setStep] = useState<StepKey>('venue')
  const [stepsOpen, setStepsOpen] = useState(false)

  // Resume where the venue left off.
  useEffect(() => {
    const raw = (tenantRow?.onboarding as { step?: string } | undefined)?.step
    // "House rules" was its own step before it joined Terms.
    const saved = (raw === 'rules' ? 'terms' : raw) as StepKey | undefined
    if (saved && saved !== ('done' as StepKey) && STEPS.some((s) => s.key === saved)) setStep(saved)
  }, [tenantRow])

  const go = useCallback(
    async (next: StepKey | 'done') => {
      // Only move the saved progress forward; revisiting an earlier step never rewinds it.
      const raw = (tenantRow?.onboarding as { step?: string } | undefined)?.step
      const saved = raw === 'rules' ? 'terms' : raw
      const order = [...STEPS.map((s) => s.key as string), 'done']
      if (tenant && order.indexOf(next) > order.indexOf(saved ?? 'venue'))
        await supabase.from('tenants').update({ onboarding: { ...((tenantRow?.onboarding as object) ?? {}), step: next } }).eq('id', tenant.id)
      await reload()
      if (next === 'done') nav('/app')
      else setStep(next)
    },
    [tenant, tenantRow, reload, nav],
  )

  if (invite) return <AcceptInvite token={invite} />
  // Someone who came in with Google before launch: no new venues yet.
  if (!tenant && !maySignUp()) return <ClosedSignup />

  const idx = STEPS.findIndex((s) => s.key === step)
  const next = STEPS[idx + 1]?.key ?? 'done'
  const prev = STEPS[idx - 1]?.key
  const progress = catalog ? setupProgress(catalog) : null

  return (
    <div className="grid lg:grid-cols-[240px_minmax(0,1fr)] gap-6 lg:gap-8">
      <nav className="space-y-1">
        <div className="eyebrow text-soft">Venue setup</div>
        <div className="font-display text-[24px] lg:text-[28px] leading-8 mb-3">Set up your venue</div>
        <button type="button" onClick={() => setStepsOpen(!stepsOpen)} className="lg:hidden w-full flex items-center justify-between gap-3 rounded-[12px] border-2 border-ink bg-white px-4 py-3 text-left" aria-expanded={stepsOpen}>
          <span className="min-w-0">
            <span className="block text-xs text-soft">Step {idx + 1} of {STEPS.length}</span>
            <span className="block font-bold truncate">{STEPS[idx]?.title}</span>
          </span>
          <span className="text-sm text-accent-deep shrink-0">{stepsOpen ? 'Close' : 'All steps'}</span>
        </button>
        <div className="lg:hidden h-1.5 rounded-full bg-line overflow-hidden" aria-hidden><div className="h-full bg-ink" style={{ width: `${((idx + 1) / STEPS.length) * 100}%` }} /></div>
        <div className={`${stepsOpen ? 'block' : 'hidden'} lg:block space-y-1 pt-1 lg:pt-0`}>
        {STEPS.map((s, i) => {
          const done = i < idx
          const active = s.key === step
          return (
            <button
              key={s.key}
              disabled={!tenant || i > idx}
              onClick={() => { setStep(s.key); setStepsOpen(false) }}
              className={`w-full text-left flex gap-3 rounded-[10px] px-3 py-2.5 border-2 ${active ? 'bg-white border-ink' : 'border-transparent'} disabled:opacity-50`}
            >
              <span className={`mt-0.5 h-6 w-6 shrink-0 rounded-full grid place-items-center text-xs font-bold ${done ? 'bg-volt border-2 border-ink' : active ? 'bg-white border-2 border-ink' : 'border-2 border-dashed border-soft text-soft'}`}>{done ? '✓' : i + 1}</span>
              <span><span className={`block text-sm ${active ? 'font-bold' : 'font-semibold'}`}>{s.title}</span><span className="block text-xs text-soft">{s.hint}</span></span>
            </button>
          )
        })}
        </div>
      </nav>
      <section className="min-w-0">
        {step === 'venue' && (!tenant || tenantRow) && (
          <VenueStep
            key={(tenantRow?.id as string | undefined) ?? 'new'}
            tenantRow={tenantRow}
            catalog={catalog}
            onSaved={async (id) => {
              await refreshTenants()
              setTenant(id)
              await go(next)
            }}
          />
        )}
        {tenant && catalog && tenantRow && (
          <>
            {step === 'business' && <BusinessStep row={tenantRow} onSaved={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'branding' && <BrandingStep row={tenantRow} siteImages={((tenantRow.onboarding as { siteImages?: string[] } | null)?.siteImages) ?? []} onSaved={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'halls' && <HallsStep website={tenantRow.website as string | undefined} catalog={catalog} reload={reload} onNext={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'fnb' && <FnbStep website={tenantRow.website as string | undefined} catalog={catalog} reload={reload} onNext={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'extras' && <ExtrasStep website={tenantRow.website as string | undefined} catalog={catalog} reload={reload} onNext={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'terms' && <TermsStep catalog={catalog} reload={reload} onNext={() => go(next)} onBack={() => prev && setStep(prev)} />}
            {step === 'live' && <LiveStep catalog={catalog} row={tenantRow} percent={progress?.percent ?? 0} canGoLive={!!progress?.canGoLive} onDone={() => go('done')} onBack={() => prev && setStep(prev)} />}
          </>
        )}
      </section>
    </div>
  )
}

function StepHead({ title, sub, why }: { title: string; sub: string; why?: StepKey }) {
  const w = why ? WHY[why] : undefined
  const [open, setOpen] = useState(true)
  return (
    <div className="mb-6">
      <h1 className="font-display text-[34px] leading-[40px]">{title}</h1>
      <p className="text-soft mt-1 max-w-2xl">{sub}</p>
      {w && (
        <div className="mt-4 rounded-2xl border border-line bg-white/70 text-sm max-w-3xl">
          <button className="w-full flex items-center justify-between px-4 py-2.5 text-left" onClick={() => setOpen(!open)}>
            <span className="font-medium">Why this step matters</span>
            <span className="text-mute">{open ? '−' : '+'}</span>
          </button>
          {open && (
            <div className="grid sm:grid-cols-3 gap-4 px-4 pb-4">
              <div><div className="text-xs uppercase tracking-wide text-mute mb-1">Why</div>{w.matters}</div>
              <div><div className="text-xs uppercase tracking-wide text-mute mb-1">What clients see</div>{w.clients}</div>
              <div><div className="text-xs uppercase tracking-wide text-mute mb-1">Tip</div>{w.tip}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Fill a step from the venue's website or from its files (price lists, offers, brochures, photos).
 * The two sources are separate: each button reads only its own source. The setup assistant
 * proposes changes; staff tick what to keep and approve. Nothing is saved before that.
 */
function ImportBox({ catalog, reload, what, instruction, website, filesHint, stepKey, topic, focus, guide, entities }: {
  catalog: Catalog
  reload: () => Promise<void>
  what: string
  instruction: string
  website?: string
  filesHint: string
  /** Which step this is (caches what was picked out of each file for it). */
  stepKey: string
  /** Short name for the buttons: "halls", "food & drinks". */
  topic: string
  /** What to pick out of each file for this step. */
  focus: string
  /** What happens on this step, and what can be changed later. */
  guide: string
  /** Kinds of items this step saves; anything else Joe proposes starts unticked. */
  entities: string[]
}) {
  const { tenant } = useSession()
  const [url, setUrl] = useState(website ?? '')
  // Files are remembered for the whole onboarding: each step takes only its own part from them.
  const up = useUploads(tenant?.id, { remember: 'onboarding' })
  const [reading, setReading] = useState<'site' | 'files' | null>(null)
  const [source, setSource] = useState<'site' | 'files' | null>(null)
  const [proposal, setProposal] = useState<Msg | null>(null)
  const [questions, setQuestions] = useState<string[]>([])
  const [answer, setAnswer] = useState('')
  const [keep, setKeep] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [phase, setPhase] = useState('')
  const [started, setStarted] = useState(0)
  const [now, setNow] = useState(0)
  const run = useRef(0)
  useEffect(() => {
    if (!reading) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [reading])
  const seconds = reading && started ? Math.max(0, Math.round((now - started) / 1000)) : 0
  const cancel = () => {
    run.current++
    setReading(null)
    setPhase('')
  }

  const [restored, setRestored] = useState(false)
  /** A saved assistant turn becomes this step's proposal: questions split off, own items ticked. */
  const show = useCallback((row: Msg & { content: string }, fromEarlier: boolean) => {
    const lines = (row.content ?? '').split('\n')
    const qs = lines.filter((l) => l.startsWith('• ')).map((l) => l.slice(2))
    const reply = lines.filter((l) => !l.startsWith('• ')).join('\n').trim()
    const preview = row.patch ? applyPatch(catalog, row.patch) : null
    setProposal({ ...row, content: reply })
    setQuestions(qs)
    setRestored(fromEarlier)
    // Answers re-run the same read; a restored proposal answers against the website.
    if (fromEarlier) setSource((x) => x ?? 'site')
    if (row.patch && preview) setKeep(new Set(row.patch.ops.map((_, i) => i).filter((i) => !preview.errors.some((e) => e.index === i) && entities.includes(preview.applied.find((a) => a.index === i)?.entity ?? ''))))
  }, [catalog, entities])
  /** Proposals waiting in the setup thread that touch this step (newest first). */
  const pendingForStep = useCallback(async (afterId = 0) => {
    if (!tenant) return null
    const { data } = await supabase.from('setup_messages').select('*').eq('tenant_id', tenant.id).eq('role', 'assistant').gt('id', afterId).order('id', { ascending: false }).limit(10)
    const rows = (data as unknown as (Msg & { id: number; content: string })[]) ?? []
    if (afterId) return rows[0] ?? null
    return rows.find((r) => r.patch_status === 'proposed' && r.patch && applyPatch(catalog, r.patch).applied.some((a) => entities.includes(a.entity))) ?? null
  }, [tenant, catalog, entities])
  // A proposal is saved on the server even if this page lost the answer (reload, phone asleep,
  // connection cut while Joe was reading). Show it here, the same one the Setup chat shows.
  const checked = useRef(false)
  useEffect(() => {
    if (!tenant || checked.current) return
    checked.current = true
    void pendingForStep().then((row) => { if (row && run.current === 0) show(row, true) })
  }, [tenant, pendingForStep, show])

  // One blue action at a time: while a proposal waits, Apply is the main button.
  const waiting = proposal?.patch_status === 'proposed'
  /** Pick this step's part out of each file (cached per file), so the proposal works from short text. */
  const pickOut = async (id: number): Promise<Attachment[]> => {
    const out: Attachment[] = []
    const files = up.readyItems
    for (const [i, f] of files.entries()) {
      if (run.current !== id) return []
      const cached = f.extracts?.[stepKey]
      if (cached !== undefined) {
        if (cached) out.push({ kind: 'text', name: f.name, value: cached })
        continue
      }
      setPhase(`Looking for ${topic} in ${f.name} (file ${i + 1} of ${files.length})`)
      const r = await fn<{ text: string } | { error: string }>('staff', 'setup/extract', { body: { tenantId: tenant!.id, name: f.name, text: f.attachment!.value, focus } })
      if ('error' in r) throw new Error(`${f.name}: ${r.error}`)
      up.setExtract(f.id, stepKey, r.text)
      if (r.text) out.push({ kind: 'text', name: f.name, value: r.text })
    }
    return out
  }

  const read = async (from: 'site' | 'files', answers?: string) => {
    if (!tenant) return
    if (from === 'site' ? !url.trim() : !up.ready.length) return
    const id = ++run.current
    let lastId = -1
    setErr(null)
    setRestored(false)
    // Answering replaces the open proposal with an updated one.
    if (proposal?.id && proposal.patch_status === 'proposed') await fn('staff', 'setup/dismiss', { body: { tenantId: tenant.id, messageId: proposal.id } }).catch(() => undefined)
    setProposal(null)
    setReading(from)
    setSource(from)
    setStarted(Date.now())
    setNow(Date.now())
    try {
      let attachments: Attachment[]
      if (from === 'site') attachments = [{ kind: 'url', value: url.trim() }]
      else {
        attachments = await pickOut(id)
        if (run.current !== id) return
        if (!attachments.length) {
          setErr(`Joe found no ${topic} in your files. Add a file that has them, or fill this in by hand below.`)
          return
        }
      }
      setPhase(from === 'site' ? `Reading your website and looking for ${topic}` : `Building the proposal from what Joe found`)
      const message = answers ? `${instruction}\n\nMy answers to your questions: ${answers}` : instruction
      const { data: last } = await supabase.from('setup_messages').select('id').eq('tenant_id', tenant.id).order('id', { ascending: false }).limit(1)
      lastId = (last?.[0] as { id?: number } | undefined)?.id ?? 0
      const r = await fn<{ messageId: number; reply: string; questions: string[]; patch: CatalogPatch | null; preview: Msg['preview'] }>('staff', 'setup/turn', { body: { tenantId: tenant.id, message, attachments } })
      if (run.current !== id) return
      if (!r.patch) setErr(r.reply || `I couldn't find ${what} in that.`)
      setQuestions(r.questions)
      setAnswer('')
      setProposal({ id: r.messageId, role: 'assistant', content: r.reply, patch: r.patch, patch_status: r.patch ? 'proposed' : null, preview: r.preview })
      // Items that belong to another step start unticked, so this step only saves its own part.
      if (r.patch) setKeep(new Set(r.patch.ops.map((_, i) => i).filter((i) => !r.preview?.errors.some((e) => e.index === i) && entities.includes(r.preview?.applied.find((a) => a.index === i)?.entity ?? ''))))
    } catch (e) {
      if (run.current !== id) return
      // The connection can drop while Joe keeps working on the server. Wait for his answer there.
      if (lastId >= 0) {
        setPhase('Still working. Waiting for Joe\'s answer')
        for (let t = 0; t < 36 && run.current === id; t++) {
          await new Promise((ok) => setTimeout(ok, 5000))
          const row = await pendingForStep(lastId).catch(() => null)
          if (row && run.current === id) {
            show(row, false)
            if (!row.patch) setErr(row.content || `I couldn't find ${what} in that.`)
            return
          }
        }
      }
      if (run.current === id) setErr(`${(e as Error).message}. Nothing was saved. Try again, or open Setup to see if Joe answered there.`)
    } finally {
      if (run.current === id) {
        setReading(null)
        setPhase('')
      }
    }
  }
  const decide = async (apply: boolean, edits: { index: number; value: unknown }[], kept: number[]) => {
    if (!tenant || !proposal?.id) return
    setBusy(true)
    try {
      const r = await fn<{ undo?: NonNullable<CatalogPatch['undo']> }>('staff', `setup/${apply ? 'apply' : 'dismiss'}`, { body: { tenantId: tenant.id, messageId: proposal.id, keep: apply ? kept : undefined, edits: apply ? edits : undefined } })
      if (r?.undo) rememberImported(r.undo.items.filter((x) => x.kind === 'create').map((x) => x.id))
      setQuestions([])
      if (!apply) {
        setProposal(null)
        return
      }
      setProposal({ ...proposal, patch_status: 'applied', patch: proposal.patch && r?.undo ? { ...proposal.patch, undo: r.undo } : proposal.patch })
      await reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const undo = async () => {
    if (!tenant || !proposal?.id || !proposal.patch?.undo) return
    setBusy(true)
    try {
      await fn('staff', 'setup/undo', { body: { tenantId: tenant.id, messageId: proposal.id } })
      forgetImported(proposal.patch.undo.items.map((x) => x.id))
      setProposal({ ...proposal, patch: { ...proposal.patch, undo: { ...proposal.patch.undo, undone: true } } })
      await reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-6">
      <div className="card p-5 bg-cream/40">
        <div className="flex items-start gap-3 mb-4">
          <JoeAvatar />
          <div className="rounded-[14px] rounded-tl-[4px] border border-line bg-white px-4 py-3 text-[15px] leading-[22px] text-ink">
            {up.readyItems.length > 0 && !proposal ? <>Your {up.readyItems.length === 1 ? 'file is' : `${up.readyItems.length} files are`} ready. Press <b>Fill in {topic}</b> and I'll pick out only the {topic}. </> : null}
            {guide}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-[14px] border border-line bg-white p-4">
            <div className="eyebrow mb-1">From your website</div>
            <p className="text-sm text-soft mb-3">The page that describes this, for example your events or meetings page.</p>
            <div className="flex flex-wrap gap-2">
              <input className="field flex-1 min-w-[200px]" type="url" inputMode="url" placeholder="https://your-venue.com/events" value={url} onChange={(e) => setUrl(e.target.value)} />
              <button className={`btn ${up.ready.length || waiting ? 'btn-ghost' : 'btn-primary'}`} disabled={!!reading || !url.trim()} onClick={() => read('site')}>{reading === 'site' ? 'Reading…' : `Fill in ${topic} from website`}</button>
            </div>
          </div>
          <div className="rounded-[14px] border border-line bg-white p-4">
            <div className="eyebrow mb-1">From your files</div>
            <p className="text-sm text-soft mb-3">{filesHint} <span className="text-mute">{UPLOAD_LIMITS}.</span></p>
            <div className="flex flex-wrap gap-2">
              <label className={`btn btn-ghost cursor-pointer ${up.full ? 'opacity-50 pointer-events-none' : ''}`}>+ Add files<input type="file" accept={UPLOAD_ACCEPT} multiple className="hidden" onChange={(e) => { void up.add(e.target.files); e.target.value = '' }} /></label>
              <button className={`btn ${up.ready.length && !waiting ? 'btn-primary' : 'btn-ghost'}`} disabled={!!reading || up.reading || !up.ready.length} onClick={() => read('files')}>{reading === 'files' ? 'Working…' : up.reading ? 'Opening files…' : up.ready.length ? `Fill in ${topic} from ${up.ready.length} file${up.ready.length === 1 ? '' : 's'}` : 'Add files first'}</button>
            </div>
            <UploadChips items={up.items} onRemove={up.remove} />
            {up.items.length > 0 && <p className="text-xs text-soft mt-2">Your files stay here for the next steps, so you don't upload them again. Each step picks out only its own part.</p>}
          </div>
        </div>
        {reading && (
          <div className="mt-4 rounded-[10px] border border-line bg-white px-4 py-3 text-sm flex flex-wrap items-center gap-3">
            <span className="inline-block h-3 w-3 rounded-full bg-accent animate-pulse" aria-hidden />
            <span className="flex-1 min-w-[200px]"><b>{phase || 'Starting'}…</b> <span className="text-soft tabular-nums">{seconds}s</span><span className="block text-soft">{seconds > 100 ? 'Taking longer than usual. You can wait, or cancel and try fewer files.' : 'Long files can take a minute or two. You can keep scrolling.'}</span></span>
            <button type="button" className="text-sm underline text-soft hover:text-ink" onClick={cancel}>Cancel</button>
          </div>
        )}
      </div>
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      {proposal?.patch && (
        <div className="mt-4 space-y-3">
          {restored && proposal.patch_status === 'proposed' && <p className="rounded-[10px] border border-accent bg-accent/10 px-4 py-2 text-sm"><b>Joe finished reading.</b> Here is what he found for this step. Check it and apply, or dismiss it.</p>}
          {proposal.content && <p className="text-[15px] whitespace-pre-wrap">{proposal.content}</p>}
          <Review m={proposal} catalog={catalog} keep={keep} setKeep={setKeep} onDecide={decide} onUndo={undo} busy={busy || !!reading} />
          {proposal.patch_status === 'applied' && !proposal.patch.undo?.undone && <p className="text-sm text-soft">Added below. Open any item to change or delete it.</p>}
        </div>
      )}
      {proposal && questions.length > 0 && proposal.patch_status !== 'applied' && (
        <div className="mt-4 rounded-[14px] border border-line bg-white p-4">
          <div className="eyebrow mb-2">Joe asks</div>
          <ul className="space-y-1 text-[15px] mb-3">{questions.map((q, i) => <li key={i}>• {q}</li>)}</ul>
          <textarea className="field min-h-[72px]" placeholder="Answer in your own words, e.g. €800 is the full day; half day is €550." value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <div className="flex justify-end mt-2">
            <button className="btn btn-ghost" disabled={!!reading || !answer.trim() || !source} onClick={() => source && read(source, answer.trim())}>{reading ? 'Updating…' : 'Send answers and update the proposal'}</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Nav({ onBack, onNext, nextLabel = 'Save and continue', disabled, hint }: { onBack?: () => void; onNext: () => void; nextLabel?: string; disabled?: boolean; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 mt-8 pt-5 border-t border-line">
      {onBack ? <button className="btn btn-ghost" onClick={onBack}>← Back</button> : <span />}
      <div className="flex items-center gap-3">
        {hint && <span className="text-sm text-soft">{hint}</span>}
        <button className="btn btn-primary" disabled={disabled} onClick={onNext}>{nextLabel} →</button>
      </div>
    </div>
  )
}

// ─────────────────────────────── 1. Venue ───────────────────────────────

function VenueStep({ tenantRow, catalog, onSaved }: { tenantRow: Row | null; catalog: Catalog | null; onSaved: (tenantId: string) => void }) {
  const existing = tenantRow
  const [f, setF] = useState({
    name: existing?.name ?? '',
    slug: existing?.slug ?? '',
    venueType: existing?.venue_type ?? 'Hotel',
    address: existing?.address ?? '',
    city: existing?.city ?? '',
    country: existing?.country ?? 'BG',
    website: existing?.website ?? '',
    phone: existing?.phone ?? '',
    eventsEmail: existing?.events_email ?? '',
  })
  const [slugTouched, setSlugTouched] = useState(!!existing)
  const [slugOk, setSlugOk] = useState<boolean | null>(existing ? true : null)
  const [types, setTypes] = useState<string[]>(() => catalog?.eventTypes.map((e) => tx(e.name, 'en')) ?? [])
  const [custom, setCustom] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const [site, setSite] = useState(existing?.website ?? '')
  const [reading, setReading] = useState(false)
  const [found, setFound] = useState<{ summary?: string; filled: string[]; images: string[] } | null>(null)

  const readWebsite = async () => {
    if (!site.trim()) return
    setErr(null)
    setReading(true)
    try {
      const v = await fn<{ name?: string; venueType?: string; address?: string; city?: string; country?: string; phone?: string; eventsEmail?: string; eventTypes: string[]; summary?: string; images: string[]; error?: string }>('staff', 'import/venue', { body: { url: site.trim() } })
      if (v.error) return setErr(v.error)
      const filled: string[] = []
      const take = <K extends keyof typeof f>(k: K, val: string | undefined, label: string) => {
        if (val && !String(f[k] ?? '').trim()) {
          filled.push(label)
          return val
        }
        return f[k]
      }
      setF({
        ...f,
        name: take('name', v.name, 'name'),
        venueType: v.venueType && !existing ? (filled.push('type of venue'), v.venueType) : f.venueType,
        address: take('address', v.address, 'address'),
        city: take('city', v.city, 'city'),
        country: v.country && !existing ? v.country : f.country,
        website: f.website || site.trim(),
        phone: take('phone', v.phone, 'phone'),
        eventsEmail: take('eventsEmail', v.eventsEmail, 'events email'),
      })
      if (v.eventTypes.length) {
        const known = EVENT_PRESETS.map((p) => p.en)
        const add = v.eventTypes.map((t) => known.find((k) => k.toLowerCase() === t.toLowerCase()) ?? t)
        setTypes((ts) => [...new Set([...ts, ...add])])
        filled.push('event types')
      }
      try { localStorage.setItem('formjoe:siteImages', JSON.stringify(v.images ?? [])) } catch { /* private mode */ }
      setFound({ summary: v.summary, filled, images: v.images ?? [] })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setReading(false)
    }
  }

  useEffect(() => {
    if (catalog) setTypes(catalog.eventTypes.map((e) => tx(e.name, 'en')))
  }, [catalog])

  useEffect(() => {
    if (!slugTouched) setF((x) => ({ ...x, slug: toSlug(x.name) }))
  }, [f.name, slugTouched])

  useEffect(() => {
    if (existing && f.slug === existing.slug) return setSlugOk(true)
    if (f.slug.length < 2) return setSlugOk(null)
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('slug_available', { p_slug: f.slug })
      setSlugOk(!!data)
    }, 350)
    return () => clearTimeout(t)
  }, [f.slug, existing])

  const save = async () => {
    setErr(null)
    if (!f.name.trim() || !f.city.trim()) return setErr('Venue name and city are required.')
    if (!slugOk) return setErr('Choose an available link.')
    if (!types.length) return setErr('Pick at least one type of event you host.')
    setBusy(true)
    try {
      let id = existing?.id as string | undefined
      if (!id) {
        const { data, error } = await supabase.rpc('create_tenant', { p_slug: f.slug, p_name: f.name.trim() })
        if (error) throw error
        id = data as string
        const c = COUNTRIES.find((x) => x.code === f.country)!
        await supabase.from('tenants').update({ currency: c.currency, vat: { standard: c.vat[0], accommodation: c.vat[1] } }).eq('id', id)
      }
      let siteImages: string[] = []
      try { siteImages = JSON.parse(localStorage.getItem('formjoe:siteImages') ?? '[]') } catch { /* none */ }
      const { error } = await supabase
        .from('tenants')
        .update({
          name: f.name.trim(), venue_type: f.venueType, address: f.address, city: f.city, country: f.country, website: f.website, phone: f.phone, events_email: f.eventsEmail,
          notify_emails: f.eventsEmail ? [f.eventsEmail] : [],
          ...(!existing || existing.onboarding?.step === 'venue' ? { onboarding: { step: 'business', ...(siteImages.length ? { siteImages: siteImages.slice(0, 24) } : {}) } } : {}),
        })
        .eq('id', id)
      if (error) throw error
      // Event types: add the chosen ones that don't exist yet.
      const have = new Set(catalog?.eventTypes.map((e) => tx(e.name, 'en').toLowerCase()) ?? [])
      const add = types.filter((t) => !have.has(t.toLowerCase()))
      if (add.length) {
        const rows = add.map((t, i) => {
          const p = EVENT_PRESETS.find((x) => x.en === t)
          const et: EventType = { id: newId('et'), tenantId: id!, name: p ? { en: p.en, bg: p.bg } : { en: t }, icon: p?.icon, fnbCategoryIds: [] }
          return { id: et.id, tenant_id: id, name: et.name, icon: et.icon ?? null, fnb_category_ids: [], sort: (catalog?.eventTypes.length ?? 0) + i }
        })
        const { error: e2 } = await supabase.from('event_types').insert(rows as never)
        if (e2) throw e2
      }
      onSaved(id!)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // One chip per event type, whatever the capitalisation (existing names win over presets).
  const allTypes = [...types, ...EVENT_PRESETS.map((p) => p.en)].filter((t, i, a) => a.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i)
  return (
    <div>
      <StepHead title="Your venue" sub="The basics your clients see first. You can change all of this later in Settings." why="venue" />
      <div className="card p-5 mb-4 bg-cream/40">
        <div className="font-medium">Start from your website</div>
        <p className="text-sm text-soft mb-3">We read your site and fill in what we find: name, address, contacts and the events you host. You check everything before saving.</p>
        <div className="flex flex-wrap gap-2">
          <input className="field flex-1 min-w-[220px]" placeholder="https://your-venue.com" value={site} onChange={(e) => setSite(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); readWebsite() } }} />
          <button className="btn btn-primary" disabled={reading || !site.trim()} onClick={readWebsite}>{reading ? 'Reading…' : 'Fill in for me'}</button>
        </div>
        {found && (
          <div className="text-sm mt-3 space-y-1">
            {found.summary && <p className="italic">“{found.summary}”</p>}
            <p className={found.filled.length ? 'text-ok' : 'text-soft'}>{found.filled.length ? `Filled in: ${found.filled.join(', ')}. Please check them below.` : 'Nothing new to fill in; your fields already had values.'}</p>
            {found.images.length > 0 && <p className="text-soft">We also found {found.images.length} photos; you can use them in Branding and for your halls.</p>}
          </div>
        )}
      </div>
      <div className="card p-6 grid sm:grid-cols-2 gap-4">
        <label className="sm:col-span-2"><Label>Venue name</Label><input className="field" value={f.name} onChange={set('name')} placeholder="e.g. Lumen House" /></label>
        <label className="sm:col-span-2">
          <Label hint="where clients plan their event">Your FormJoe link</Label>
          <div className="flex items-center gap-1">
            <span className="text-soft text-sm whitespace-nowrap">{location.host}/</span>
            <input className="field" value={f.slug} disabled={!!existing} onChange={(e) => { setSlugTouched(true); setF({ ...f, slug: toSlug(e.target.value) }) }} />
          </div>
          {!existing && slugOk === false && <span className="text-xs text-bad">That link is taken. Try another.</span>}
          {!existing && slugOk === true && <span className="text-xs text-ok">Available</span>}
        </label>
        <label><Label>Type of venue</Label><select className="field" value={f.venueType} onChange={set('venueType')}>{VENUE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label><Label>Country</Label><select className="field" value={f.country} onChange={set('country')} disabled={!!existing}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label className="sm:col-span-2"><Label>Address</Label><input className="field" value={f.address} onChange={set('address')} autoComplete="street-address" /></label>
        <label><Label>City</Label><input className="field" value={f.city} onChange={set('city')} autoComplete="address-level2" /></label>
        <label><Label>Website</Label><input className="field" value={f.website} onChange={set('website')} placeholder="https://" /></label>
        <label><Label hint="new requests arrive here">Events email</Label><input className="field" type="email" value={f.eventsEmail} onChange={set('eventsEmail')} /></label>
        <label><Label>Events phone</Label><input className="field" type="tel" value={f.phone} onChange={set('phone')} /></label>
        <div className="sm:col-span-2">
          <Label hint="clients pick one; it shapes which catering we suggest">Events you host</Label>
          <div className="flex flex-wrap gap-2">
            {allTypes.map((t) => {
              const on = types.some((x) => x.toLowerCase() === t.toLowerCase())
              return (
                <button key={t} type="button" onClick={() => setTypes(on ? types.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...types, t])} className={`pill !text-[14px] !py-1 !px-3 ${on ? 'pill-on' : ''}`} aria-pressed={on}>
                  <CatIcon value={EVENT_PRESETS.find((p) => p.en.toLowerCase() === t.toLowerCase())?.icon} size={16} /> {t}
                </button>
              )
            })}
            <input className="field !w-40 !py-1 text-sm" placeholder="+ Other" value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && custom.trim()) { e.preventDefault(); setTypes([...types, custom.trim()]); setCustom('') } }} />
          </div>
        </div>
      </div>
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      <Nav onNext={save} disabled={busy} />
    </div>
  )
}

// ─────────────────────────────── 2. Business ───────────────────────────────

function BusinessStep({ row, onSaved, onBack }: { row: Row; onSaved: () => void; onBack: () => void }) {
  const legal = (row.legal ?? {}) as Record<string, string>
  const [f, setF] = useState({
    legalName: legal.legalName ?? '',
    companyId: legal.companyId ?? '',
    vatNumber: legal.vatNumber ?? '',
    address: legal.address ?? row.address ?? '',
    representative: legal.representative ?? '',
    currency: row.currency ?? 'EUR',
    vatStandard: String(row.vat?.standard ?? 20),
    vatAccommodation: String(row.vat?.accommodation ?? 9),
    defaultLocale: row.default_locale ?? 'en',
    bilingual: (row.locales ?? ['en', 'bg']).length > 1,
  })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })
  const save = async () => {
    const s = Number(f.vatStandard)
    const a = Number(f.vatAccommodation)
    if (!(s >= 0 && s < 100 && a >= 0 && a < 100)) return setErr('VAT rates must be percentages.')
    const { error } = await supabase
      .from('tenants')
      .update({
        legal: { legalName: f.legalName.trim(), companyId: f.companyId.trim(), vatNumber: f.vatNumber.trim(), address: f.address.trim(), representative: f.representative.trim() },
        currency: f.currency,
        vat: { standard: s, accommodation: a },
        default_locale: f.defaultLocale,
        locales: f.bilingual ? ['en', 'bg'] : [f.defaultLocale],
      })
      .eq('id', row.id)
    if (error) return setErr(error.message)
    onSaved()
  }
  return (
    <div>
      <StepHead why="business" title="Business details" sub="The legal entity that sends offers to your clients. These details appear on every offer and kitchen sheet. You can finish them later, but they're needed before the first offer goes out." />
      <div className="card p-6 grid sm:grid-cols-2 gap-4">
        <label className="sm:col-span-2"><Label>Legal company name</Label><input className="field" value={f.legalName} onChange={set('legalName')} placeholder="e.g. Lumen House EOOD" /></label>
        <label><Label hint="ЕИК / registration no.">Company ID</Label><input className="field" value={f.companyId} onChange={set('companyId')} /></label>
        <label><Label>VAT number</Label><input className="field" value={f.vatNumber} onChange={set('vatNumber')} placeholder="BG…" /></label>
        <label className="sm:col-span-2"><Label>Registered address</Label><input className="field" value={f.address} onChange={set('address')} /></label>
        <label className="sm:col-span-2"><Label hint="МОЛ / authorised representative">Representative</Label><input className="field" value={f.representative} onChange={set('representative')} /></label>
      </div>
      <div className="card p-6 grid sm:grid-cols-2 gap-4 mt-4">
        <label><Label>Currency</Label><select className="field" value={f.currency} onChange={set('currency')}>{['EUR', 'BGN', 'RON', 'USD', 'GBP'].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label><Label>Default client language</Label><select className="field" value={f.defaultLocale} onChange={set('defaultLocale')}><option value="en">English</option><option value="bg">Български</option></select></label>
        <label><Label hint="food, drinks, venue, extras">Standard VAT %</Label><input className="field" inputMode="decimal" value={f.vatStandard} onChange={set('vatStandard')} /></label>
        <label><Label hint="rooms">Accommodation VAT %</Label><input className="field" inputMode="decimal" value={f.vatAccommodation} onChange={set('vatAccommodation')} /></label>
        <label className="sm:col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.bilingual} onChange={set('bilingual')} /> Offer both English and Bulgarian to clients (language switcher)</label>
      </div>
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      <Nav onBack={onBack} onNext={save} />
    </div>
  )
}

// ─────────────────────────────── 3. Branding ───────────────────────────────

function BrandingStep({ row, siteImages, onSaved, onBack }: { row: Row; siteImages: string[]; onSaved: () => void; onBack: () => void }) {
  const [b, setB] = useState<{ logoUrl?: string; heroImageUrl?: string; accentColor?: string }>(row.branding ?? {})
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const pick = (key: 'logoUrl' | 'heroImageUrl') => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(key)
    try {
      setB({ ...b, [key]: await upload(row.id, file) })
    } catch (x) {
      setErr((x as Error).message)
    } finally {
      setBusy(null)
    }
  }
  const save = async () => {
    const { error } = await supabase.from('tenants').update({ branding: b }).eq('id', row.id)
    if (error) return setErr(error.message)
    onSaved()
  }
  return (
    <div>
      <StepHead title="Branding" sub="Your logo and a welcome photo on the client page." why="branding" />
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card p-6 space-y-5">
          <div>
            <Label hint="PNG or SVG, transparent background works best">Logo</Label>
            <label className="btn btn-ghost cursor-pointer">{busy === 'logoUrl' ? 'Uploading…' : b.logoUrl ? 'Replace logo' : 'Upload logo'}<input type="file" accept="image/*" className="hidden" onChange={pick('logoUrl')} /></label>
          </div>
          <div>
            <Label hint="landscape, at least 1600px wide">Welcome photo</Label>
            <label className="btn btn-ghost cursor-pointer">{busy === 'heroImageUrl' ? 'Uploading…' : b.heroImageUrl ? 'Replace photo' : 'Upload photo'}<input type="file" accept="image/*" className="hidden" onChange={pick('heroImageUrl')} /></label>
          </div>
          {siteImages.length > 0 && (
            <div>
              <Label hint="from your website; click to use as the welcome photo">Photos we found</Label>
              <div className="grid grid-cols-4 gap-2">
                {siteImages.slice(0, 12).map((u) => (
                  <button key={u} type="button" onClick={() => setB({ ...b, heroImageUrl: u })} className={`aspect-[4/3] rounded-lg overflow-hidden border-2 ${b.heroImageUrl === u ? 'border-ink' : 'border-transparent'}`}>
                    <img src={u} alt="" className="h-full w-full object-cover" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).parentElement!.style.display = 'none')} />
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <Label>Accent colour</Label>
            <div className="flex items-center gap-3"><input type="color" value={b.accentColor ?? '#2f6bff'} onChange={(e) => setB({ ...b, accentColor: e.target.value })} className="h-10 w-14 rounded-lg border border-line" /><span className="text-sm text-soft">{b.accentColor ?? 'Default'}</span></div>
          </div>
        </div>
        <div className="card overflow-hidden" aria-label="Preview">
          <div className="h-12 border-b border-line flex items-center px-4">{b.logoUrl ? <img src={b.logoUrl} alt="" className="h-6" /> : <span className="font-display text-lg">{row.name}</span>}</div>
          {b.heroImageUrl ? <img src={b.heroImageUrl} alt="" className="w-full aspect-[16/7] object-cover" /> : <div className="w-full aspect-[16/7] bg-cream grid place-items-center text-soft text-sm">Welcome photo</div>}
          <div className="p-5 space-y-3">
            <p className="font-display text-xl">Welcome to {row.name}. Let's start with a few details about you and your event.</p>
            <span className="btn btn-primary !py-1.5" style={b.accentColor ? { background: b.accentColor } : undefined}>Continue →</span>
          </div>
        </div>
      </div>
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      <Nav onBack={onBack} onNext={save} />
    </div>
  )
}

// ─────────────────────────────── 4. Halls ───────────────────────────────

function HallsStep({ catalog, reload, onNext, onBack, website }: { catalog: Catalog; reload: () => Promise<void>; onNext: () => void; onBack: () => void; website?: string }) {
  const [edit, setEdit] = useState<unknown>(null)
  const [locEdit, setLocEdit] = useState<unknown>(null)
  const [multi, setMulti] = useState(catalog.locations.length > 0)
  const [mode, setMode] = useSetupMode(catalog.tenant.id)
  const active = catalog.spaces.filter((s) => s.active).length
  const blank = () => ({
    id: newId('space'), tenantId: catalog.tenant.id, name: {}, description: {}, capacity: 0, images: [], setups: [], eventTypeIds: catalog.eventTypes.map((e) => e.id), fnbCategoryIds: catalog.fnbCategories.map((c) => c.id),
    availability: [{ from: '09:00', to: '23:00' }], pricing: { mode: 'flat', rent: { amount: 0, vatRate: catalog.tenant.vat.standard, includesVat: true } }, addOnSpaces: [], exclusivity: 'unspecified', tags: [], sort: catalog.spaces.length, active: true,
  })
  return (
    <div>
      <StepHead why="halls" title="Halls and spaces" sub="Add each space clients can book. For every hall: photos (the first three appear in the client carousel), the setups it offers with their capacity and a photo of each, its size, opening hours and pricing. A hall goes live once it has at least one setup." />
      <ModeChoice mode={mode} setMode={setMode} topic="halls" />
      {mode === 'joe' && <SwitchToSelf setMode={setMode} />}
      {mode === 'joe' && <ImportBox
        catalog={catalog}
        reload={reload}
        website={website}
        what="your halls, their capacities, sizes and photos"
        filesHint="Hall descriptions, floor plans, price lists or past offers."
        stepKey="halls"
        entities={['space', 'setup_style', 'location']}
        topic="halls"
        focus="halls and event spaces: their names, descriptions, sizes in m², capacities per setup or layout, features and equipment included with the hall, hire prices and what they include, opening hours"
        guide="On this step we set up your halls: size, capacity per setup, hire price and features. Nothing is saved until you check and apply it. Afterwards you can open any hall to change or delete it, or add more by hand."
        instruction="Create or update our halls and event spaces from this. For each: name, description, size in m², capacity per setup (theatre, classroom, banquet, cocktail… as stated), features, and photos of that hall from the 'Images found' list. Use prices only if stated. Take only the halls and spaces from these sources; menus, services, room rates, fees and terms are handled in later steps. Ask about anything unclear."
      />}
      <label className="flex items-center gap-2 text-sm mb-3">
        <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} /> Our halls are at more than one location (several hotels or venues)
      </label>
      {multi && (
        <div className="mb-6">
          <h2 className="font-display text-xl mb-2">Locations</h2>
          <List
            add={() => setLocEdit({ id: newId('loc'), tenantId: catalog.tenant.id, name: {}, description: {}, images: [], sort: catalog.locations.length, active: true })}
            rows={catalog.locations.map((l) => ({ key: l.id, title: tx(l.name, 'en'), sub: [l.address, l.city].filter(Boolean).join(', ') + ` · ${catalog.spaces.filter((s) => s.locationId === l.id).length} halls`, onClick: () => setLocEdit(l) }))}
          />
          {locEdit !== null && <Editor catalog={catalog} kind="location" initial={locEdit} onClose={async () => { setLocEdit(null); await reload() }} />}
        </div>
      )}
      <h2 className="font-display text-xl mb-2">Halls</h2>
      {catalog.spaces.length === 0 ? (
        <EmptyGuide
          title="Your first hall"
          text="A hall is any space clients can book. Each one has a name, photos, its size, the setups it offers (theatre, banquet, cocktail…) with a capacity for each, and a hire price. It goes live once it has at least one setup."
          example="Garden Room · 120 m² · Theatre 80, Banquet 60 · €900 per day"
          startLabel="+ Add your first hall"
          onStart={() => setEdit(blank())}
        />
      ) : <List
        add={() => setEdit(blank())}
        rows={catalog.spaces.map((s) => ({
          key: s.id,
          img: s.images[0] ?? '',
          title: tx(s.name, 'en'),
          sub: (s.locationId ? `${tx(catalog.locations.find((l) => l.id === s.locationId)?.name ?? {}, 'en')} · ` : '') + (s.setups.length ? s.setups.map((x) => `${tx(catalog.setupStyles.find((y) => y.id === x.setupStyleId)?.name ?? {}, 'en')} ${x.capacity}`).join(' · ') : 'Add setups and capacities'),
          badge: s.active ? undefined : 'draft',
          onClick: () => setEdit(s),
        }))}
      />}
      <FirstTip tenantId={catalog.tenant.id} id="halls" show={catalog.spaces.length === 1}>Add a photo for each setup so clients can picture the room, and use + Add for your other halls. Open a hall anytime to change or delete it.</FirstTip>
      {edit !== null && <Editor catalog={catalog} kind="space" initial={edit} onClose={async () => { setEdit(null); await reload() }} />}
      <Nav onBack={onBack} onNext={onNext} disabled={!active} hint={active ? `${active} bookable` : 'Add at least one hall with a setup'} />
    </div>
  )
}

// ─────────────────────────────── 5. Food & drinks ───────────────────────────────

function FnbStep({ catalog, reload, onNext, onBack, website }: { catalog: Catalog; reload: () => Promise<void>; onNext: () => void; onBack: () => void; website?: string }) {
  const [edit, setEdit] = useState<{ kind: string; value: unknown } | null>(null)
  const count = catalog.fnbItems.length + catalog.presetMenus.length
  const [mode, setMode] = useSetupMode(catalog.tenant.id)
  const newCategory = (name: Record<string, string | undefined>) => setEdit({ kind: 'category', value: { id: newId('cat'), tenantId: catalog.tenant.id, name, description: {}, presentation: 'per_item', countsTowardMinDrinkSpend: false, sort: catalog.fnbCategories.length } })
  return (
    <div>
      <StepHead why="fnb" title="Food and drinks" sub="Create the categories you offer (for example Coffee breaks, Lunch, Drinks) and add items or set menus to each. Upload your banquet menu or point us to the menu page and we fill it in for you to check." />
      <ModeChoice mode={mode} setMode={setMode} topic="food & drinks" />
      {mode === 'joe' && <SwitchToSelf setMode={setMode} />}
      {mode === 'joe' && <ImportBox
        catalog={catalog}
        reload={reload}
        website={website}
        what="your menus, items and prices"
        filesHint="Banquet menus, catering price lists or photos of printed menus."
        stepKey="fnb"
        entities={['category', 'item', 'menu', 'package']}
        topic="food & drinks"
        focus="food and drinks: menus and set menus, coffee breaks, lunches and dinners, buffets, canapés, drinks and drink packages, with their prices, units, minimum numbers and what they include"
        guide="On this step we set up food and drinks: categories (coffee breaks, lunch, drinks…), items with prices and set menus. After you apply, you can edit or delete anything and add as many categories and items as you like."
        instruction="Add this menu to our catalog. Create categories as they appear on the menu, with every item and its price. Set menus per person become menus with their courses. Take only food and drinks (menus, coffee breaks, catering, drinks) from these sources; halls, services and terms are handled elsewhere. Ask about anything unclear."
      />}
      {catalog.fnbCategories.length === 0 ? (
        <EmptyGuide
          title="Start with a category"
          text="Food and drinks are grouped in categories. Each category holds items, priced per piece, person or portion, and set menus, priced per person or per pack. Add as many categories as you like."
          example="Coffee breaks → Croissant €3.50 per piece · Lunch → Business lunch menu €28 per person"
          starters={FNB_STARTERS}
          onStart={newCategory}
        />
      ) : <FnbTab catalog={catalog} onEdit={setEdit} reload={reload} />}
      <FirstTip tenantId={catalog.tenant.id} id="fnb" show={count === 1}>Open an item to set its unit (piece, person, portion), whether the price includes VAT, and dietary labels. Use + Menu for set menus with courses.</FirstTip>
      {edit && <Editor catalog={catalog} kind={edit.kind} initial={edit.value} onClose={async () => { setEdit(null); await reload() }} />}
      <Nav onBack={onBack} onNext={onNext} disabled={count === 0} hint={count ? `${count} ${count === 1 ? "item" : "items and menus"}` : 'Add at least one item or menu'} />
    </div>
  )
}

// ─────────────────────────────── 6. Extras & rooms ───────────────────────────────

function ExtrasStep({ catalog, reload, onNext, onBack, website }: { catalog: Catalog; reload: () => Promise<void>; onNext: () => void; onBack: () => void; website?: string }) {
  const [edit, setEdit] = useState<{ kind: string; value: unknown } | null>(null)
  const tid = catalog.tenant.id
  const vat = catalog.tenant.vat
  const n = (l: Record<string, string | undefined>) => tx(l, 'en')
  const [mode, setMode] = useSetupMode(tid)
  return (
    <div>
      <StepHead why="extras" title="Services, packages and rooms" sub="Everything clients can add beyond the hall and catering: equipment, entertainment, decor, staff. Packages sell several things at one price. Room rates are for hotels. All optional; you can skip this step." />
      <ModeChoice mode={mode} setMode={setMode} topic="services & rooms" />
      {mode === 'joe' && <SwitchToSelf setMode={setMode} />}
      {mode === 'joe' && <ImportBox
        catalog={catalog}
        reload={reload}
        website={website}
        what="your services, packages and room rates"
        filesHint="Price lists for equipment and services, package offers or room rates."
        stepKey="extras"
        entities={['extra', 'service_category', 'package', 'room', 'fee']}
        topic="services & rooms"
        focus="services and extras (technical equipment, decoration, entertainment, staff, transfers), packages and what they include, hotel room rates for groups, and any service charges or surcharges"
        guide="On this step we set up services and rooms: equipment, entertainment, packages, group room rates, and any service charges as fees (saved switched off until you turn them on). Everything stays editable afterwards."
        instruction="Add the services, equipment and packages this describes. Group services into service categories the way the venue presents them (e.g. AV & equipment, Entertainment, Decor). Packages: include what they contain, priced per person or per event as stated. Add group room rates if listed. Service charges or surcharges become fees, switched off. Take only services, equipment, packages, room rates and fees from these sources; halls, food and terms are handled elsewhere. Ask about anything unclear."
      />}
      <h2 className="font-display text-xl mb-2">Services</h2>
      {catalog.serviceCategories.length === 0 && catalog.extras.length === 0 ? (
        <EmptyGuide
          title="Start with a service category"
          text="Services are everything clients can add beyond the hall and catering. Group them in categories. Each service has a price per event, hour, person or unit, and can be limited to some halls or be free in a hall."
          example="AV & equipment → Projector €50 per event, free in the Garden Room"
          starters={SERVICE_STARTERS}
          onStart={(name) => setEdit({ kind: 'service_category', value: { id: newId('svc'), tenantId: tid, name, description: {}, sort: 0 } })}
        />
      ) : <ServicesTab catalog={catalog} onEdit={setEdit} />}
      <FirstTip tenantId={tid} id="extras" show={catalog.extras.length === 1}>In a service's editor you can limit it to some halls, make it free in a hall, or let clients pick a quantity.</FirstTip>
      <h2 className="font-display text-xl mt-8 mb-1">Packages</h2>
      <p className="text-sm text-soft mb-2">Several things sold together at one price, like a conference day. Optional.</p>
      <div className="mb-3"><PackageExample catalog={catalog} onStart={(p) => setEdit({ kind: 'package', value: p })} /></div>
      <List
        add={() => setEdit({ kind: 'package', value: { id: newId('pkg'), tenantId: tid, name: {}, description: {}, pricing: 'per_person', price: { amount: 0, vatRate: vat.standard, includesVat: true }, spaceIds: [], includesSpaceRent: true, waivesMinDrinkSpend: false, menuIds: [], items: [], extraIds: [], sort: catalog.packages.length, active: true } })}
        rows={catalog.packages.map((p) => ({ key: p.id, title: n(p.name), sub: n(p.description), onClick: () => setEdit({ kind: 'package', value: p }) }))}
      />
      <h2 className="font-display text-xl mt-8 mb-1">Hotel accommodation</h2>
      <p className="text-sm text-soft mb-3">Room types your guests can book for the event, with group rates. Skip this if you don't have rooms.</p>
      <List
        add={() => setEdit({ kind: 'room', value: { id: newId('room'), tenantId: tid, name: {}, amenities: {}, images: [], priceSingle: { amount: 0, vatRate: vat.accommodation, includesVat: false }, priceDouble: { amount: 0, vatRate: vat.accommodation, includesVat: false }, sort: catalog.roomTypes.length } })}
        rows={catalog.roomTypes.map((r) => ({ key: r.id, img: r.images[0] ?? '', title: n(r.name), sub: n(r.amenities).split(/\n|,|·|;/).map((x) => x.trim()).filter(Boolean).join(' · '), onClick: () => setEdit({ kind: 'room', value: r }) }))}
      />
      {edit && <Editor catalog={catalog} kind={edit.kind} initial={edit.value} onClose={async () => { setEdit(null); await reload() }} />}
      <Nav onBack={onBack} onNext={onNext} nextLabel={catalog.extras.length + catalog.roomTypes.length + catalog.packages.length ? 'Continue' : 'Skip for now'} />
    </div>
  )
}

// ─────────────────────────────── 7. Terms & rules ───────────────────────────────

/** FormJoe's starting draft. The deposit and balance print from the fields above it, not from this text. */
const DEFAULT_TERMS = {
  en: '<h3>Booking</h3><p>The event is confirmed once the offer is accepted in writing and the deposit is paid.</p><h3>Cancellation</h3><p>The deposit is refunded if the event is cancelled at least 10 days before the event date.</p><h3>Final details</h3><p>Final guest numbers and menu choices are due 5 working days before the event. You pay for the confirmed number of guests or more.</p>',
  bg: '<h3>Резервация</h3><p>Събитието се потвърждава след писмено приемане на офертата и плащане на депозита.</p><h3>Отказ</h3><p>Депозитът се възстановява при отказ най-малко 10 дни преди датата на събитието.</p><h3>Окончателни детайли</h3><p>Окончателният брой гости и изборът на меню се подават до 5 работни дни преди събитието. Заплаща се потвърденият брой гости или повече.</p>',
}
const TERMS_FOCUS = 'terms and conditions and house rules: deposits and payment terms, cancellation, minimum numbers or spends, opening and finishing times, overtime, surcharges and service charges, what is included or mandatory, restrictions'

/** Pick the terms out of each uploaded file (cached per file and shared with the rules below). */
async function pickTerms(up: ReturnType<typeof useUploads>, tenantId: string, setPhase: (s: string) => void): Promise<Attachment[]> {
  const out: Attachment[] = []
  for (const [i, f] of up.readyItems.entries()) {
    let picked = f.extracts?.rules
    if (picked === undefined) {
      setPhase(`Looking for terms in ${f.name} (file ${i + 1} of ${up.readyItems.length})`)
      const r = await fn<{ text: string } | { error: string }>('staff', 'setup/extract', { body: { tenantId, name: f.name, text: f.attachment!.value, focus: TERMS_FOCUS } })
      if ('error' in r) throw new Error(`${f.name}: ${r.error}`)
      picked = r.text
      up.setExtract(f.id, 'rules', picked)
    }
    if (picked) out.push({ kind: 'text', name: f.name, value: picked })
  }
  return out
}

function TermsStep({ catalog, reload, onNext, onBack }: { catalog: Catalog; reload: () => Promise<void>; onNext: () => void; onBack: () => void }) {
  const { tenant } = useSession()
  const existing = catalog.policies[0]
  const multiple = catalog.policies.length > 1
  const up = useUploads(tenant?.id, { remember: 'onboarding' })
  const [body, setBody] = useState<Localized>(existing ? { en: textToHtml(existing.body.en), bg: textToHtml(existing.body.bg) } : DEFAULT_TERMS)
  const [dep, setDep] = useState<DepositValue>(existing ? { depositPercent: existing.depositPercent, depositDueDays: existing.depositDueDays, balanceDaysBefore: existing.balanceDaysBefore } : { depositPercent: 50, balanceDaysBefore: 14 })
  const [source, setSource] = useState<NonNullable<Policy['source']>>(existing?.source ?? (existing ? { kind: 'typed' } : { kind: 'starter' }))
  const [filling, setFilling] = useState(false)
  const [phase, setPhase] = useState('')
  const [filled, setFilled] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const edit = (b: Localized) => {
    setBody(b)
    if (source.kind === 'starter') setSource({ kind: 'typed', at: new Date().toISOString() })
  }
  const fill = async () => {
    if (!tenant) return
    setFilling(true)
    setErr(null)
    setFilled(null)
    try {
      const attachments = await pickTerms(up, tenant.id, setPhase)
      if (!attachments.length) throw new Error("I couldn't find any terms in your files.")
      setPhase('Writing your terms')
      const r = await fn<{ body: Localized; depositPercent?: number; depositDueDays?: number; balanceDaysBefore?: number; reply: string }>('staff', 'rules/terms', { body: { tenantId: tenant.id, attachments } })
      if (!r.body.en && !r.body.bg) throw new Error(r.reply || "I couldn't find any terms in your files.")
      setBody({ en: r.body.en ?? '', bg: r.body.bg ?? '' })
      if (r.depositPercent) setDep({ depositPercent: r.depositPercent, depositDueDays: r.depositDueDays, balanceDaysBefore: r.balanceDaysBefore })
      setSource({ kind: 'document', name: attachments.map((a) => a.name).join(', '), at: new Date().toISOString() })
      setFilled(r.reply || 'Filled in from your files. Check it before you continue.')
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setFilling(false)
      setPhase('')
    }
  }
  const save = async () => {
    if (multiple) return onNext() // several sets of terms: edited per event type in the catalog
    const row = policyToRow({
      id: existing?.id ?? newId('pol'),
      tenantId: catalog.tenant.id,
      name: existing?.name ?? 'Terms',
      body: { en: sanitizeHtml(body.en), bg: sanitizeHtml(body.bg) },
      eventTypeIds: existing?.eventTypeIds.length ? existing.eventTypeIds : catalog.eventTypes.map((e) => e.id),
      depositPercent: dep.depositPercent || undefined,
      depositDueDays: dep.depositDueDays || undefined,
      balanceDaysBefore: dep.balanceDaysBefore || undefined,
      source,
    })
    const { error } = await supabase.from('policies').upsert(row as never)
    if (error) return setErr(error.message)
    await reload()
    onNext()
  }
  const when = source.at ? ` on ${new Date(source.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''

  return (
    <div>
      <StepHead why="terms" title="Terms & rules" sub="First the terms every offer carries, then the rules for specific cases: weddings, Saturdays, late finishes. Both print on the offer only where they apply." />

      <section className="card p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">1. Your standard terms</h2>
            <p className="text-sm text-soft mt-1">Printed at the end of every offer, under the total. Your team sees the same on each request.</p>
          </div>
          {!multiple && !up.readyItems.length && (
            <label className={`btn btn-ghost !min-h-[40px] cursor-pointer ${up.reading ? 'opacity-50 pointer-events-none' : ''}`} title={UPLOAD_LIMITS}>
              {up.reading ? 'Opening files…' : 'Fill in from my files'}
              <input type="file" multiple accept={UPLOAD_ACCEPT} className="hidden" onChange={(e) => { void up.add(e.target.files); e.target.value = '' }} />
            </label>
          )}
        </div>
        {!multiple && up.readyItems.length > 0 && !filling && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <button className="btn btn-primary !min-h-[36px] !py-1" onClick={fill}>Fill in from my {up.readyItems.length === 1 ? 'file' : `${up.readyItems.length} files`}</button>
            <span className="text-soft">Nothing changes until you save. </span>
            <label className="text-accent-deep cursor-pointer">+ add a file<input type="file" multiple accept={UPLOAD_ACCEPT} className="hidden" onChange={(e) => { void up.add(e.target.files); e.target.value = '' }} /></label>
          </div>
        )}
        <UploadChips items={up.items} onRemove={up.remove} />
        {filling && <p className="text-sm text-soft mt-3"><span className="inline-block h-2.5 w-2.5 rounded-full bg-accent animate-pulse mr-2" aria-hidden />{phase || 'Opening files'}…</p>}

        {multiple ? (
          <p className="mt-4 text-sm">You have {catalog.policies.length} sets of terms for different event types. Edit them in Catalog → Terms.</p>
        ) : (
          <>
            <div className={`mt-4 rounded-[12px] px-4 py-3 text-sm ${source.kind === 'starter' ? 'bg-warn/10' : 'bg-voice-soft'}`}>
              {source.kind === 'starter' && <><b>Where this text comes from:</b> it is FormJoe's starting draft, not taken from your files. Change anything, or fill it in from your files.</>}
              {source.kind === 'document' && <><b>Taken from</b> {source.name}{when}. {filled ?? 'Check it before you continue.'}</>}
              {source.kind === 'typed' && <><b>Written by your team</b>{when}.</>}
            </div>
            <div className="mt-5">
              <h3 className="font-semibold mb-1">Deposit</h3>
              <p className="text-sm text-soft mb-3">The default for every offer. Need a different deposit for weddings or big groups? Add a “different deposit” rule below; it replaces this one for those bookings.</p>
              <DepositFields value={dep} onChange={setDep} />
            </div>
            <div className="mt-6">
              <h3 className="font-semibold mb-2">Conditions</h3>
              <RichTextL value={body} onChange={edit} />
            </div>
          </>
        )}
      </section>

      <RulesSection catalog={catalog} reload={reload} up={up} />
      {err && <p className="text-bad text-sm mt-3">{err}</p>}
      <Nav onBack={onBack} onNext={save} />
    </div>
  )
}

function RulesSection({ catalog, reload, up }: { catalog: Catalog; reload: () => Promise<void>; up: ReturnType<typeof useUploads> }) {
  const { tenant } = useSession()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [edit, setEdit] = useState<Rule | null>(null)
  const [last, setLast] = useState<{ reply: string; questions: string[]; skipped: { text: string; reason: string }[] } | null>(null)
  const drafts = catalog.rules.filter((r) => r.status === 'draft')
  const active = catalog.rules.filter((r) => r.status === 'active')
  const errors = useMemo(() => new Set(checkRules(catalog, drafts.map((d) => ({ ...d, status: 'active' as const }))).filter((p) => p.severity === 'error').map((p) => p.ruleId)), [catalog, drafts])
  const [phase, setPhase] = useState('')
  const [withFiles, setWithFiles] = useState(false)
  const parse = async () => {
    if (!tenant) return
    setBusy(true)
    setErr(null)
    try {
      const attachments = withFiles || !text.trim() ? await pickTerms(up, tenant.id, setPhase) : []
      setPhase('Turning them into rules')
      const r = await fn<{ reply: string; questions: string[]; skipped: { text: string; reason: string }[] }>('staff', 'rules/parse', { body: { tenantId: tenant.id, text, attachments } })
      setLast(r)
      setText('')
      await reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
      setPhase('')
    }
  }
  const status = async (ids: string[], s: 'active' | null) => {
    for (const id of ids) {
      const { error } = s ? await table('rules').update({ status: s }).eq('id', id) : await table('rules').delete().eq('id', id)
      if (error) return setErr(error.message)
    }
    await reload()
  }

  return (
    <section className="card p-6 mt-6">
      <h2 className="font-display text-xl">2. Rules for specific cases</h2>
      <p className="text-sm text-soft mt-1 mb-4">The things your sales team always checks. Tap an example to use it (edit the wording to fit you), write your own, or set one up yourself. Every rule starts as a draft for you to approve; charges become fees, switched off.</p>
      <RuleBuilder c={catalog} text={text} onAdd={(x) => setText((t) => (t ? `${t}\n${x}` : x))} onManual={(type) => setEdit({ ...blankRule(catalog), effect: defaultEffect(type, catalog) })} />

      <div className="mt-5 flex items-start gap-3">
        <JoeAvatar />
        <div className="flex-1">
          <textarea className="field min-h-[110px]" placeholder={'Write your rules in your own words, one per line. For example:\nWe close at 01:00 on Fridays and Saturdays.'} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
            <span className="text-sm text-soft">{up.readyItems.length > 0 ? <label className="inline-flex items-center gap-2"><input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} /> Also read my {up.readyItems.length === 1 ? 'file' : `${up.readyItems.length} files`} for rules</label> : 'Joe replies in the language you write in.'}</span>
            <button className="btn btn-primary" disabled={busy || up.reading || (!text.trim() && !up.ready.length)} onClick={parse}>{busy ? 'Working…' : 'Turn into rules'}</button>
          </div>
          {busy && phase && <p className="text-sm text-soft mt-3"><span className="inline-block h-2.5 w-2.5 rounded-full bg-accent animate-pulse mr-2" aria-hidden />{phase}…</p>}
          {last && (
            <div className="mt-4 rounded-xl bg-cream/60 p-4 text-sm space-y-2">
              {last.reply && <p>{last.reply}</p>}
              {last.questions.length > 0 && <ul className="list-disc pl-5">{last.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>}
              {last.skipped.length > 0 && <ul className="list-disc pl-5 text-soft">{last.skipped.map((s, i) => <li key={i}>“{s.text}”: {s.reason}</li>)}</ul>}
            </div>
          )}
          {err && <p className="text-bad text-sm mt-3">{err}</p>}
        </div>
      </div>

      {drafts.length > 0 && (
        <div className="mt-6">
          <div className="flex items-end justify-between mb-3">
            <h3 className="font-display text-lg">Check these ({drafts.length})</h3>
            {drafts.length > 1 && <button className="btn btn-primary !py-1.5" onClick={() => status(drafts.filter((d) => !errors.has(d.id)).map((d) => d.id), 'active')}>Approve all</button>}
          </div>
          <div className="space-y-3">
            {drafts.map((r) => (
              <RuleCard key={r.id} c={catalog} r={r} actions={
                <>
                  <button className="text-sm underline text-soft" onClick={() => setEdit(r)}>Edit</button>
                  <button className="text-bad text-sm" onClick={() => status([r.id], null)}>Discard</button>
                  <button className="btn btn-primary !py-1.5" disabled={errors.has(r.id)} onClick={() => status([r.id], 'active')}>Approve</button>
                </>
              } />
            ))}
          </div>
        </div>
      )}
      {active.length > 0 && <p className="text-sm text-ok mt-4">{active.length} rule{active.length > 1 ? 's' : ''} active. Edit, pause or test them any time under Rules &amp; memory.</p>}
      {edit && <RuleEditor c={catalog} initial={edit} onClose={async (saved) => { setEdit(null); if (saved) await reload() }} />}
    </section>
  )
}


// ─────────────────────────────── 9. Go live ───────────────────────────────

function LiveStep({ catalog, row, percent, canGoLive, onDone, onBack }: { catalog: Catalog; row: Row; percent: number; canGoLive: boolean; onDone: () => void; onBack: () => void }) {
  const [busy, setBusy] = useState(false)
  const link = `${location.origin}/${row.slug}`
  const missing = useMemo(() => {
    const m: string[] = []
    if (!row.legal?.legalName) m.push('Legal company name (Business details)')
    if (!row.events_email) m.push('Events email (Your venue)')
    if (catalog.spaces.some((s) => !s.images.length)) m.push('Photos for every hall')
    if (catalog.spaces.some((s) => s.active && !s.areaSqm)) m.push('Size (m²) for every hall')
    if (catalog.rules.some((r) => r.status === 'draft')) m.push('Rules waiting for your check')
    return m
  }, [row, catalog])
  const test = async () => {
    const r = await fn<{ url: string }>('staff', 'preview', { body: { tenantId: row.id } })
    window.open(new URL(r.url).pathname, '_blank')
  }
  const goLive = async () => {
    setBusy(true)
    await supabase.from('tenants').update({ live: true }).eq('id', row.id)
    setBusy(false)
    onDone()
  }
  return (
    <div>
      <StepHead why="live" title="Go live" sub="Try your booking flow as a client would, then publish your link. Clients can't start requests until you go live; test runs never send emails." />
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card p-6 space-y-4">
          <div className="flex justify-between items-baseline"><span className="font-display text-xl">Setup</span><span className="text-soft">{percent}%</span></div>
          <div className="h-2 rounded-full bg-cream border border-line overflow-hidden"><div className="h-full bg-volt" style={{ width: `${percent}%` }} /></div>
          {missing.length > 0 && (
            <div className="rounded-xl bg-warn-soft text-warn p-3 text-sm">
              <div className="font-medium mb-1">Recommended before going live</div>
              <ul className="list-disc ml-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          )}
          <button className="btn btn-ghost w-full" onClick={test}>Test as a client ↗</button>
        </div>
        <div className="card p-6 space-y-4">
          <div className="font-display text-xl">Your link</div>
          <div className="flex gap-2"><input className="field" readOnly value={link} /><button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(link)}>Copy</button></div>
          <p className="text-sm text-soft">Share it, put it on your website (API, MCP and embed), or send personal links to clients from Inquiries.</p>
          <button className="btn btn-primary w-full" disabled={busy || !canGoLive} onClick={goLive}>{row.live ? 'Finish' : 'Go live'}</button>
          {!canGoLive && <p className="text-xs text-soft">Needs at least one bookable hall and one food or drink item.</p>}
        </div>
      </div>
      <Nav onBack={onBack} onNext={onDone} nextLabel="Finish later" />
    </div>
  )
}

// ─────────────────────────────── Invites ───────────────────────────────

function AcceptInvite({ token }: { token: string }) {
  const { session, refreshTenants, setTenant } = useSession()
  const nav = useNavigate()
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState<InviteInfo | null>(null)
  useEffect(() => {
    fetch(`/fn/public/invite/${token}`).then((r) => r.json()).then(setInfo).catch(() => setInfo({ valid: false }))
  }, [token])
  const me = session?.user.email?.toLowerCase() ?? ''
  const wrongEmail = !!info?.valid && !!info.email && me !== info.email.toLowerCase()
  const accept = async () => {
    setBusy(true)
    setErr(null)
    const { data, error } = await supabase.rpc('accept_invite', { p_token: token })
    setBusy(false)
    if (error) return setErr(error.message)
    await refreshTenants()
    setTenant(data as string)
    nav('/app')
  }
  const switchAccount = async () => {
    await supabase.auth.signOut()
    window.location.replace(`/app/login?next=${encodeURIComponent(`/app/onboarding?invite=${token}`)}`)
  }
  if (!info) return <div className="text-soft">One moment…</div>
  if (!info.valid)
    return (
      <div className="max-w-md card p-6 space-y-3">
        <h1 className="font-display text-2xl">This invite has expired</h1>
        <p className="text-soft">It was already used, cancelled or is more than 14 days old. Ask your team to send a new one.</p>
      </div>
    )
  const level = LEVELS[info.role === 'sales' ? 'sales' : 'editor']
  return (
    <div className="max-w-md card p-6 space-y-4">
      <h1 className="font-display text-2xl">Join {info.venue}</h1>
      <p>{info.invitedBy ?? 'Your team'} invited you to the {info.venue} team on FormJoe.</p>
      <div className="rounded-[12px] border-2 border-ink bg-blush p-3">
        <div className="font-bold">{level.label}</div>
        <div className="text-sm">{level.can}</div>
      </div>
      {wrongEmail ? (
        <>
          <p className="text-sm rounded-xl px-3 py-2 bg-warn-soft text-warn">This invite is for <b>{info.email}</b>, but you're signed in as <b>{me}</b>.</p>
          <button className="btn btn-primary" onClick={switchAccount}>Sign in as {info.email}</button>
        </>
      ) : (
        <button className="btn btn-primary" disabled={busy} onClick={accept}>{busy ? '…' : 'Join the team'}</button>
      )}
      {err && <p className="text-bad text-sm">{err}</p>}
    </div>
  )
}
