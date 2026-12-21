// deno-lint-ignore-file no-explicit-any
/**
 * The review card for what the setup assistant proposes. Each item shows exactly what will be filled
 * and where it lands; staff untick items, correct one in the normal editor before it is saved, then
 * apply. An applied import can be undone as a whole.
 */
import { useMemo, useState } from 'react'
import { applyPatch, ENTITY_LIST, type AppliedOp, type Entity } from '@domain/catalog-patch.ts'
import { tx } from '@domain/i18n.ts'
import type { Catalog, Localized, Price } from '@domain/types.ts'
import { money } from '../lib/format'
import { Editor } from './Catalog'
import type { Msg } from './Setup'

const n = (l?: Localized) => (l ? tx(l, 'en') : '')
const eur = (p?: Price) => (p && typeof p.amount === 'number' ? `${money(p.amount)}${p.includesVat ? '' : ' + VAT'}` : '')

/** Where each kind of item ends up, in the words of the onboarding steps and catalog tabs. */
export const DESTINATION: Record<Entity, string> = {
  space: 'Halls',
  setup_style: 'Setups',
  location: 'Locations',
  category: 'Food & drinks',
  item: 'Food & drinks',
  menu: 'Food & drinks',
  extra: 'Services',
  service_category: 'Services',
  package: 'Packages',
  room: 'Hotel accommodation',
  fee: 'Fees',
  rate_season: 'Price calendar',
  event_type: 'Event types',
  blackout: 'Closed dates',
}

const EDITABLE = new Set<Entity>(['space', 'setup_style', 'location', 'category', 'item', 'menu', 'extra', 'service_category', 'package', 'room', 'rate_season', 'event_type'])

/** The facts that will be saved for one item, in a few short lines. */
export function details(entity: Entity, v: Record<string, any>, c: Catalog): string[] {
  const out: string[] = []
  const add = (s: string | false | undefined | null) => s && out.push(s)
  switch (entity) {
    case 'space': {
      const p = v.pricing
      add([v.areaSqm ? `${v.areaSqm} m²` : '', v.exclusivity === 'exclusive' ? 'exclusive' : v.exclusivity === 'shared' ? 'shared' : ''].filter(Boolean).join(' · '))
      const setups = (v.setups ?? []).map((s: any) => `${n(c.setupStyles.find((x) => x.id === s.setupStyleId)?.name) || 'setup'} ${s.minGuests ? `${s.minGuests}–` : ''}${s.capacity}`)
      add(setups.length ? `Setups: ${setups.join(', ')}` : 'No setups yet: add at least one before clients can pick this hall')
      if (p?.mode === 'flat') add(p.rent?.amount ? `Hire ${eur(p.rent)} per event` : 'No hire price found')
      if (p?.mode === 'hourly') add(p.hourly?.amount ? `Hire ${eur(p.hourly)} per hour${p.minimumCharge?.amount ? `, minimum ${eur(p.minimumCharge)}` : ''}` : 'No hire price found')
      if (v.minDrinkSpend?.amount) add(`Minimum drinks spend ${eur(v.minDrinkSpend)}`)
      if (v.features?.length) add(`Features: ${v.features.map(n).filter(Boolean).join(', ')}`)
      if (n(v.description)) add(n(v.description))
      if (v.images?.length) add(`${v.images.length} photo${v.images.length === 1 ? '' : 's'}`)
      break
    }
    case 'item':
      add([n(c.fnbCategories.find((x) => x.id === v.categoryId)?.name), eur(v.price), v.unit ? `per ${v.unit}` : '', v.serving].filter(Boolean).join(' · '))
      if (n(v.description)) add(n(v.description))
      break
    case 'menu':
      add([n(c.fnbCategories.find((x) => x.id === v.categoryId)?.name), eur(v.price), v.pricing === 'per_person' ? 'per person' : v.pricing === 'per_pack' ? 'per pack' : '', v.minPeople ? `from ${v.minPeople} people` : ''].filter(Boolean).join(' · '))
      if (v.courses?.length) add(`${v.courses.length} course${v.courses.length === 1 ? '' : 's'}: ${v.courses.map((x: any) => n(x.name)).filter(Boolean).join(', ')}`)
      break
    case 'category':
      add(n(v.description))
      break
    case 'extra':
      add([n(c.serviceCategories.find((x) => x.id === v.categoryId)?.name), eur(v.price), v.unit ? `per ${v.unit}` : ''].filter(Boolean).join(' · '))
      if (v.complimentaryInSpaceIds?.length) add(`Free in: ${v.complimentaryInSpaceIds.map((id: string) => n(c.spaces.find((s) => s.id === id)?.name) || id).join(', ')}`)
      if (n(v.description)) add(n(v.description))
      break
    case 'room':
      add([v.priceSingle?.amount ? `Single ${eur(v.priceSingle)}` : '', v.priceDouble?.amount ? `Double ${eur(v.priceDouble)}` : '', v.breakfastPerPerson?.amount ? `Breakfast ${eur(v.breakfastPerPerson)}` : ''].filter(Boolean).join(' · '))
      break
    case 'package':
      add([eur(v.price), v.pricing === 'per_person' ? 'per person' : 'flat', v.minGuests ? `from ${v.minGuests} guests` : ''].filter(Boolean).join(' · '))
      if (n(v.description)) add(n(v.description))
      break
    case 'fee': {
      const ch = v.charge
      add(ch?.kind === 'percent' ? `${ch.value}% of ${ch.of}` : ch?.kind === 'fixed' ? `${eur(ch.price)} per ${String(ch.per).replace('_', ' ')}` : '')
      add(v.active === false ? 'Saved switched off: turn it on in Fees when you want it charged' : v.auto ? 'Added automatically when its conditions match' : 'Added by the team per event')
      break
    }
    case 'rate_season':
      add([`${v.from} → ${v.to}`, v.adjust?.kind === 'percent' ? `${v.adjust.value > 0 ? '+' : ''}${v.adjust.value}%` : v.adjust?.rent ? `hire ${eur(v.adjust.rent)}` : ''].filter(Boolean).join(' · '))
      break
    case 'setup_style':
      add(n(v.description))
      break
    default:
      break
  }
  return out
}

export function Review({ m, catalog, keep, setKeep, onDecide, onUndo, busy }: {
  m: Msg
  catalog: Catalog
  keep?: Set<number>
  setKeep: (s: Set<number>) => void
  /** edits: corrected items by their original index. */
  onDecide: (apply: boolean, edits: { index: number; value: unknown }[], keep: number[]) => void
  onUndo?: () => void
  busy: boolean
}) {
  const ops = m.patch!.ops
  const status = m.patch_status
  const undo = m.patch?.undo
  const [edits, setEdits] = useState<Map<number, unknown>>(new Map())
  const [editing, setEditing] = useState<{ index: number; entity: Entity; value: unknown } | null>(null)
  // The same preview the server makes (ids are fixed once proposed), so what you see is what is saved.
  // Once applied, keep showing it against the catalog as it was when the card opened.
  const [base] = useState(catalog)
  const preview = useMemo(() => applyPatch(status === 'proposed' ? catalog : base, m.patch!), [status, catalog, base, m.patch])
  const doneKind = (a?: AppliedOp) => (a ? undo?.items.find((x) => x.id === a.id && x.entity === a.entity)?.kind ?? a.kind : undefined)
  const valueOf = (i: number, a?: AppliedOp): Record<string, any> | null => {
    if (edits.has(i)) return edits.get(i) as Record<string, any>
    if (!a || a.kind === 'delete') return null
    const list = (preview.catalog as unknown as Record<string, { id: string }[]>)[ENTITY_LIST[a.entity]] ?? []
    return (list.find((x) => x.id === a.id) as Record<string, any>) ?? null
  }
  const kept = keep ?? new Set(ops.map((_, i) => i))
  // After applying, only what was really saved is listed; items left unticked are counted, not labelled "added".
  const saved = (i: number) => {
    if (status !== 'applied' || !undo) return true
    const a = preview.applied.find((x) => x.index === i)
    return !!a && undo.items.some((x) => x.id === a.id && x.entity === a.entity)
  }
  const shown = ops.map((_, i) => i).filter((i) => saved(i))
  const leftOut = ops.length - shown.length
  const [open, setOpen] = useState(false)
  // A dismissed proposal is gone: one quiet line, nothing listed as if it were saved.
  if (status === 'dismissed') {
    return (
      <div className="rounded-[14px] border border-dashed border-line bg-paper px-4 py-3 text-sm text-soft">
        <div className="flex flex-wrap items-center gap-2">
          <span>Dismissed. Nothing from this suggestion was saved.</span>
          <button type="button" className="underline ml-auto" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show what Joe suggested'}</button>
        </div>
        {open && <ul className="mt-2 list-disc pl-5">{ops.map((op, i) => { const a = preview.applied.find((x) => x.index === i); return <li key={i} className="line-through">{a?.label || ('id' in op ? op.id : `Item ${i + 1}`)}</li> })}</ul>}
      </div>
    )
  }
  const groups = new Map<string, number[]>()
  shown.forEach((i) => {
    const a = preview.applied.find((x) => x.index === i)
    const dest = a ? DESTINATION[a.entity] : 'Not used'
    groups.set(dest, [...(groups.get(dest) ?? []), i])
  })

  return (
    <div className={`rounded-[14px] border border-line bg-white overflow-hidden ${undo?.undone ? 'opacity-60' : ''}`}>
      <div className="bg-paper px-4 py-3 text-sm flex flex-wrap gap-2 justify-between items-center border-b border-line">
        <span className="font-bold">{m.patch!.summary?.en ?? `${ops.length} changes`}</span>
        {status === 'applied' && (undo?.undone ? <span className="chip chip-off">Undone</span> : <span className="flex items-center gap-3"><span className="chip chip-ok">Applied</span>{onUndo && undo && <button className="text-sm text-accent-deep underline" disabled={busy} onClick={() => { if (confirm('Undo this import? Everything it added is removed and anything it changed goes back to how it was. Changes you made to those items since are lost.')) onUndo() }}>Undo this import</button>}</span>)}
      </div>
      {[...groups.entries()].map(([dest, idx]) => (
        <div key={dest}>
          <div className="px-4 pt-3 pb-1 eyebrow text-soft">→ {dest}</div>
          <ul className="divide-y divide-line text-sm">
            {idx.map((i) => {
              const op = ops[i]
              const a = preview.applied.find((x) => x.index === i)
              const e = preview.errors.find((x) => x.index === i)
              const v = valueOf(i, a)
              const lines = a && v ? details(a.entity, v, preview.catalog) : []
              const title = (v && n(v.name)) || a?.label || ('id' in op ? op.id : '')
              return (
                <li key={i} className={`px-4 py-3 flex items-start gap-3 ${e ? 'bg-bad-soft/40' : ''} ${status === 'proposed' && !kept.has(i) ? 'opacity-50' : ''}`}>
                  {status === 'proposed' && !e && (
                    <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-ink)]" aria-label={`Keep ${title}`} checked={kept.has(i)} onChange={(ev) => { const s = new Set(kept); if (ev.target.checked) s.add(i); else s.delete(i); setKeep(s) }} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{title}</span>
                      <span className={`chip ${e ? 'chip-off' : doneKind(a) === 'delete' ? 'chip-off' : doneKind(a) === 'update' ? 'chip-selected' : 'chip-option'}`}>{e ? 'skipped' : status === 'proposed' ? (a?.kind === 'create' ? 'new' : a?.kind === 'update' ? 'update' : 'remove') : ({ create: 'added', update: 'changed', delete: 'removed' } as const)[doneKind(a) ?? 'create']}</span>
                      {edits.has(i) && <span className="chip chip-ok">edited</span>}
                    </div>
                    {e && <div className="text-bad mt-0.5">{e.message}</div>}
                    {lines.map((l, k) => <div key={k} className={`mt-0.5 ${/^No /.test(l) ? 'text-bad' : 'text-soft'}`}>{l}</div>)}
                  </div>
                  {status === 'proposed' && a && v && EDITABLE.has(a.entity) && kept.has(i) && (
                    <button type="button" className="btn btn-ghost !min-h-[32px] !py-0.5 !px-3 text-sm shrink-0" onClick={() => setEditing({ index: i, entity: a.entity, value: v })}>Edit</button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      {status === 'applied' && leftOut > 0 && <div className="px-4 py-2 text-sm text-soft border-t border-line">{leftOut} suggestion{leftOut === 1 ? ' was' : 's were'} left out and not saved.</div>}
      {status === 'proposed' && (
        <div className="px-4 py-3 flex flex-wrap items-center justify-end gap-2 border-t border-line">
          <span className="text-sm text-soft mr-auto">Untick anything wrong, or Edit it first. Nothing is saved until you apply.</span>
          <button className="btn btn-ghost !min-h-[40px] !py-1.5" disabled={busy} onClick={() => onDecide(false, [], [])}>Dismiss all</button>
          <button className="btn btn-primary !min-h-[40px] !py-1.5" disabled={busy || !kept.size} onClick={() => onDecide(true, editsForServer(kept, edits), [...kept].sort((a, b) => a - b))}>Apply {kept.size} change{kept.size === 1 ? '' : 's'}</button>
        </div>
      )}
      {editing && (
        <Editor
          catalog={preview.catalog}
          kind={editing.entity}
          initial={editing.value}
          onSubmit={(value) => setEdits((cur) => new Map(cur).set(editing.index, value))}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}


/** Indices the server sees are positions in the kept list; translate corrected items to those. */
export function editsForServer(keep: Set<number>, edits: Map<number, unknown>): { index: number; value: unknown }[] {
  const order = [...keep].sort((a, b) => a - b)
  return [...edits.entries()].filter(([i]) => keep.has(i)).map(([i, value]) => ({ index: order.indexOf(i), value }))
}
