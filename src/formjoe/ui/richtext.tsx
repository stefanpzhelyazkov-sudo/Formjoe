/**
 * Terms editor: a roomy rich-text box with English and Bulgarian tabs, a few formatting buttons
 * and the brand's text colours only. Output goes through the same allowlist the offer prints with.
 */
import { useEffect, useRef, useState } from 'react'
import { sanitizeHtml, TEXT_COLORS } from '@domain/richtext.ts'
import type { Localized } from '@domain/types.ts'
import { money } from '../lib/format'
import { Label } from './fields'

const LANGS = [
  { id: 'en', name: 'English' },
  { id: 'bg', name: 'Bulgarian' },
] as const

export function RichTextL({ label, hint, value, onChange, minHeight = 340 }: { label?: string; hint?: string; value: Localized; onChange: (v: Localized) => void; minHeight?: number }) {
  const [lang, setLang] = useState<'en' | 'bg'>('en')
  const empty = (l: 'en' | 'bg') => !(value[l] ?? '').replace(/<[^>]+>/g, '').trim()
  const other = lang === 'en' ? 'bg' : 'en'
  return (
    <div>
      {label && <Label hint={hint}>{label}</Label>}
      <div className="flex items-end gap-1 border-b border-line">
        {LANGS.map((l) => (
          <button key={l.id} type="button" onClick={() => setLang(l.id)} className={`px-4 py-2 text-sm rounded-t-[10px] border border-b-0 -mb-px ${lang === l.id ? 'bg-white border-line font-semibold' : 'border-transparent text-soft hover:text-ink'}`}>
            {l.name}
            {empty(l.id) && <span className="ml-1.5 text-xs text-warn">empty</span>}
          </button>
        ))}
      </div>
      <RichTextEditor key={lang} value={value[lang] ?? ''} onChange={(h) => onChange({ ...value, [lang]: h })} minHeight={minHeight} />
      {empty(lang) && !empty(other) && (
        <p className="text-xs text-soft mt-1.5">
          Clients reading in {lang === 'bg' ? 'Bulgarian' : 'English'} will see the {other === 'bg' ? 'Bulgarian' : 'English'} text until you fill this in.{' '}
          <button type="button" className="underline" onClick={() => onChange({ ...value, [lang]: value[other] })}>Start from the {other === 'bg' ? 'Bulgarian' : 'English'} text</button>
        </p>
      )}
    </div>
  )
}

type Cmd = { label: React.ReactNode; title: string; run: () => void }

export function RichTextEditor({ value, onChange, minHeight = 340 }: { value: string; onChange: (html: string) => void; minHeight?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const last = useRef(value)
  useEffect(() => {
    if (ref.current && value !== last.current) {
      ref.current.innerHTML = value
      last.current = value
    }
  }, [value])
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const emit = () => {
    const h = sanitizeHtml(ref.current?.innerHTML ?? '')
    last.current = h
    onChange(h)
  }
  const exec = (command: string, arg?: string) => {
    ref.current?.focus()
    document.execCommand('styleWithCSS', false, 'true')
    document.execCommand(command, false, arg)
    emit()
  }
  const cmds: Cmd[] = [
    { label: <b>B</b>, title: 'Bold', run: () => exec('bold') },
    { label: <i>I</i>, title: 'Italic', run: () => exec('italic') },
    { label: <u>U</u>, title: 'Underline', run: () => exec('underline') },
    { label: 'Heading', title: 'Heading', run: () => exec('formatBlock', 'h3') },
    { label: 'Text', title: 'Normal text', run: () => exec('formatBlock', 'p') },
    { label: '• List', title: 'Bulleted list', run: () => exec('insertUnorderedList') },
    { label: '1. List', title: 'Numbered list', run: () => exec('insertOrderedList') },
  ]
  return (
    <div className="rounded-b-[14px] rounded-tr-[14px] border border-line bg-white">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
        {cmds.map((c) => (
          <button key={c.title} type="button" title={c.title} onMouseDown={(e) => e.preventDefault()} onClick={c.run} className="min-w-[34px] rounded-md px-2 py-1 text-sm hover:bg-voice-soft">{c.label}</button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        {TEXT_COLORS.map((c) => (
          <button key={c.value} type="button" title={`${c.name} text`} onMouseDown={(e) => e.preventDefault()} onClick={() => exec('foreColor', c.value)} className="h-6 w-6 rounded-full border-2 border-white ring-1 ring-line" style={{ background: c.value }} />
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        <button type="button" title="Clear formatting" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('removeFormat')} className="rounded-md px-2 py-1 text-sm text-soft hover:bg-voice-soft">Clear</button>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => {
          e.preventDefault()
          const html = e.clipboardData.getData('text/html')
          const text = e.clipboardData.getData('text/plain')
          document.execCommand('insertHTML', false, html ? sanitizeHtml(html) : text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>'))
          emit()
        }}
        className="rt px-5 py-4 text-[15px] leading-[1.6] outline-none overflow-y-auto"
        style={{ minHeight, maxHeight: 640 }}
      />
    </div>
  )
}

export interface DepositValue {
  depositPercent?: number
  depositDueDays?: number
  balanceDaysBefore?: number
}

/** Deposit, when it is due and when the balance is due, with a preview of the line on the offer. */
export function DepositFields({ value, onChange, title = 'Deposit' }: { value: DepositValue; onChange: (v: DepositValue) => void; title?: string }) {
  const num = (s: string) => (s === '' ? undefined : Math.max(0, Number(s.replace(/[^\d]/g, ''))))
  const pct = value.depositPercent
  const example = 1000000
  const dep = pct ? Math.round((example * Math.min(pct, 100)) / 100) : 0
  const due = value.depositDueDays ? `due within ${value.depositDueDays} days of acceptance` : 'due on acceptance'
  const preview = pct
    ? `Deposit ${pct}% = ${money(dep)}, ${due}${pct < 100 ? ` · Balance ${money(example - dep)}${value.balanceDaysBefore ? ` due ${value.balanceDaysBefore} days before the event` : ''}` : ''}`
    : 'No deposit line is printed.'
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <Label hint="empty = no deposit">{title} %</Label>
          <input className="field tabular-nums" inputMode="numeric" value={pct ?? ''} onChange={(e) => onChange({ ...value, depositPercent: num(e.target.value) })} placeholder="e.g. 50" />
        </label>
        <label className="block">
          <Label>Deposit is due</Label>
          <div className="flex gap-2">
            <select className="field" value={value.depositDueDays ? 'days' : 'accept'} onChange={(e) => onChange({ ...value, depositDueDays: e.target.value === 'days' ? 7 : undefined })}>
              <option value="accept">On acceptance</option>
              <option value="days">Within … days</option>
            </select>
            {!!value.depositDueDays && <input className="field !w-20 tabular-nums" inputMode="numeric" value={value.depositDueDays} onChange={(e) => onChange({ ...value, depositDueDays: num(e.target.value) || 1 })} />}
          </div>
        </label>
        <label className="block">
          <Label>Balance is due</Label>
          <div className="flex gap-2">
            <select className="field" value={value.balanceDaysBefore ? 'days' : 'none'} onChange={(e) => onChange({ ...value, balanceDaysBefore: e.target.value === 'days' ? 14 : undefined })}>
              <option value="none">Not stated</option>
              <option value="days">… days before</option>
            </select>
            {!!value.balanceDaysBefore && <input className="field !w-20 tabular-nums" inputMode="numeric" value={value.balanceDaysBefore} onChange={(e) => onChange({ ...value, balanceDaysBefore: num(e.target.value) || 1 })} />}
          </div>
        </label>
      </div>
      <div className="rounded-[12px] bg-voice-soft px-4 py-3 text-sm">
        <span className="text-soft">On a {money(example)} offer the client and your team see: </span>
        <b>{preview}</b>
      </div>
    </div>
  )
}
