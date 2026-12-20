import { useEffect, useState } from 'react'
import type { Localized, Price } from '@domain/types.ts'
import { toCents } from '@domain/money.ts'

export function Label({ children, hint, info }: { children: React.ReactNode; hint?: string; info?: React.ReactNode }) {
  return (
    <span className="block text-xs font-medium text-soft mb-1">
      {children}
      {hint && <span className="font-normal text-mute"> · {hint}</span>}
      {info && <Info>{info}</Info>}
    </span>
  )
}

/** ⓘ next to a label: tap to read what the field does. */
export function Info({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" aria-expanded={open} aria-label="What is this?" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(!open) }} className={`ml-1.5 inline-grid h-4 w-4 place-items-center rounded-full border text-[10px] font-bold leading-none align-[1px] ${open ? 'border-ink bg-ink text-white' : 'border-mute text-soft hover:border-ink hover:text-ink'}`}>i</button>
      {open && <span className="mt-1.5 mb-1 block rounded-[10px] bg-voice-soft px-3 py-2 text-[13px] font-normal leading-[1.45] text-ink">{children}</span>}
    </>
  )
}

/** EN + BG side by side. */
export function LField({ label, value, onChange, multiline, info }: { label: string; value: Localized; onChange: (v: Localized) => void; multiline?: boolean; info?: React.ReactNode }) {
  const Input = multiline ? 'textarea' : 'input'
  return (
    <div>
      <Label info={info}>{label}</Label>
      <div className="grid sm:grid-cols-2 gap-2">
        {(['en', 'bg'] as const).map((l) => (
          <div key={l} className="relative">
            <span className="absolute left-3 top-2.5 text-[10px] font-semibold text-mute">{l.toUpperCase()}</span>
            <Input className={`field !pl-9 ${multiline ? 'min-h-20' : ''}`} value={value[l] ?? ''} onChange={(e) => onChange({ ...value, [l]: e.target.value })} />
          </div>
        ))}
      </div>
    </div>
  )
}

export function PriceField({ label, value, onChange, vatRates = [20, 9], info }: { label: string; value?: Price; onChange: (p: Price) => void; vatRates?: number[]; info?: React.ReactNode }) {
  const p = value ?? { amount: 0, vatRate: vatRates[0], includesVat: true }
  const [text, setText] = useState((p.amount / 100).toFixed(2))
  useEffect(() => {
    setText((p.amount / 100).toFixed(2))
  }, [p.amount])
  return (
    <div>
      <Label info={info}>{label}</Label>
      <div className="flex gap-2">
        <input className="field tabular-nums" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => onChange({ ...p, amount: Math.max(0, toCents(text)) })} />
        <select className="field !w-auto" value={p.includesVat ? 'gross' : 'net'} onChange={(e) => onChange({ ...p, includesVat: e.target.value === 'gross' })}>
          <option value="gross">incl. VAT</option>
          <option value="net">excl. VAT</option>
        </select>
        <select className="field !w-auto" value={p.vatRate} onChange={(e) => onChange({ ...p, vatRate: Number(e.target.value) })}>
          {[...new Set([...vatRates, p.vatRate])].map((r) => <option key={r} value={r}>{r}%</option>)}
        </select>
      </div>
    </div>
  )
}

export function NumberField({ label, value, onChange, hint, info }: { label: string; value?: number; onChange: (n: number | undefined) => void; hint?: string; info?: React.ReactNode }) {
  return (
    <label className="block">
      <Label hint={hint} info={info}>{label}</Label>
      <input className="field tabular-nums" inputMode="numeric" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value.replace(/[^\d.]/g, '')))} />
    </label>
  )
}

export function Chips<T extends string>({ label, options, value, onChange, info }: { label: string; options: { id: T; name: string }[]; value: T[]; onChange: (v: T[]) => void; info?: React.ReactNode }) {
  return (
    <div>
      <Label info={info}>{label}</Label>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.id)
          return (
            <button type="button" key={o.id} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])} className={`text-sm rounded-full border px-3 py-1 ${on ? 'bg-ink text-paper border-ink' : 'border-line bg-white'}`}>
              {o.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function Toggle({ label, checked, onChange, info }: { label: string; checked: boolean; onChange: (v: boolean) => void; info?: React.ReactNode }) {
  const t = (
    <label className="inline-flex items-center gap-2 text-sm cursor-pointer select-none">
      <span className={`relative h-5 w-9 rounded-full transition ${checked ? 'bg-ink' : 'bg-sand'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${checked ? 'left-4.5' : 'left-0.5'}`} />
      </span>
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
  if (!info) return t
  return (
    <span className="block text-sm">
      {t}
      <Info>{info}</Info>
    </span>
  )
}

export function Drawer({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-ink/30" onClick={onClose}>
      <div className={`h-full w-full ${wide ? 'max-w-3xl' : 'max-w-xl'} bg-paper shadow-2xl flex flex-col`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 h-16 border-b border-line">
          <h2 className="font-display text-xl">{title}</h2>
          <button className="h-8 w-8 rounded-full hover:bg-cream" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="flex-1 overflow-auto p-6 space-y-5">{children}</div>
        {footer && <div className="border-t border-line px-6 py-4 flex justify-between gap-2">{footer}</div>}
      </div>
    </div>
  )
}

export function PageHead({ title, sub, actions, eyebrow }: { title: string; sub?: string; actions?: React.ReactNode; eyebrow?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        {eyebrow && <div className="eyebrow text-soft mb-1">{eyebrow}</div>}
        <h1 className="font-display text-[34px] leading-[40px] sm:text-[40px] sm:leading-[46px]">{title}</h1>
        {sub && <p className="text-soft mt-2 max-w-3xl">{sub}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  )
}

export const STATUS_STYLE: Record<string, string> = {
  draft: 'chip-option',
  in_progress: 'chip-option',
  submitted: 'chip-pending',
  payment_pending: 'chip-pay',
  confirmed: 'chip-ok',
  declined: 'chip-off',
  expired: 'chip-off',
}
