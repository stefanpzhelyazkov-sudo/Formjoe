/**
 * What a client's change request changes compared with the offer they were sent:
 * lines added, removed or with another quantity, and the new total.
 */
import type { OfferLine } from './pricing.ts'
import type { Cents, Localized } from './types.ts'

export interface DiffRow {
  kind: 'added' | 'removed' | 'changed'
  section: string
  label: Localized
  fromQty?: number
  toQty?: number
  fromGross?: Cents
  toGross?: Cents
}

const key = (l: OfferLine) => `${l.section}:${l.ref}`

export function offerDiff(before: OfferLine[], after: OfferLine[]): DiffRow[] {
  const a = new Map(before.map((l) => [key(l), l]))
  const b = new Map(after.map((l) => [key(l), l]))
  const rows: DiffRow[] = []
  for (const [k, n] of b) {
    const o = a.get(k)
    if (!o) rows.push({ kind: 'added', section: n.section, label: n.label, toQty: n.qty, toGross: n.gross })
    else if (o.qty !== n.qty || o.gross !== n.gross) rows.push({ kind: 'changed', section: n.section, label: n.label, fromQty: o.qty, toQty: n.qty, fromGross: o.gross, toGross: n.gross })
  }
  for (const [k, o] of a) if (!b.has(k)) rows.push({ kind: 'removed', section: o.section, label: o.label, fromQty: o.qty, fromGross: o.gross })
  return rows
}

/** "+ 2 × Coffee break (€90)", "− Projector", "Lunch 15 → 25 (€300 → €500)". */
export function diffLine(r: DiffRow, fmt: (c: Cents) => string, l: (x: Localized) => string): string {
  const name = l(r.label)
  if (r.kind === 'added') return `+ ${r.toQty && r.toQty > 1 ? `${r.toQty} × ` : ''}${name} (${fmt(r.toGross ?? 0)})`
  if (r.kind === 'removed') return `− ${name} (${fmt(r.fromGross ?? 0)})`
  return `${name}: ${r.fromQty} → ${r.toQty} (${fmt(r.fromGross ?? 0)} → ${fmt(r.toGross ?? 0)})`
}
