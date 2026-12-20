/**
 * Small guides for the onboarding steps: the choice between letting Joe fill a step in and adding
 * things by hand, explained empty states with tap-to-start names, and a one-time tip after the
 * first item. Nothing here creates data on its own: a starter only opens the normal editor.
 */
import { useEffect, useState } from 'react'
import type { Localized } from '@domain/types.ts'
import { JoeAvatar } from '../ui/brand'

export type SetupMode = 'joe' | 'self'

const read = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* not remembered */
  }
}

/** How this venue prefers to set up its catalog; remembered on this device for the whole onboarding. */
export function useSetupMode(tenantId: string): [SetupMode | null, (m: SetupMode) => void] {
  const key = `formjoe:${tenantId}:setup-mode`
  const [mode, setMode] = useState<SetupMode | null>(() => (read(key) as SetupMode | null) ?? null)
  return [mode, (m) => { write(key, m); setMode(m) }]
}

/** Ask once how they want to work; afterwards a one-line switch. */
export function ModeChoice({ mode, setMode, topic }: { mode: SetupMode | null; setMode: (m: SetupMode) => void; topic: string }) {
  if (mode === 'self')
    return (
      <p className="text-sm text-soft mb-4">
        You're adding {topic} yourself.{' '}
        <button type="button" className="underline text-accent-deep" onClick={() => setMode('joe')}>Changed your mind? Let Joe read your files or website</button>
      </p>
    )
  if (mode === 'joe') return null
  return (
    <div className="mb-6">
      <div className="flex items-start gap-3 mb-3">
        <JoeAvatar />
        <div className="rounded-[14px] rounded-tl-[4px] border border-line bg-white px-4 py-3 text-[15px] leading-[22px]">
          How would you like to set up your {topic}? You can switch at any step, and everything stays editable.
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" className="text-left rounded-[14px] border-2 border-ink bg-white p-4 hover:bg-blush/40" onClick={() => setMode('joe')}>
          <div className="font-bold">Let Joe fill it in</div>
          <div className="text-sm text-soft mt-1">Upload price lists, menus or past offers, or give your website. Joe suggests everything; you check it before anything is saved.</div>
        </button>
        <button type="button" className="text-left rounded-[14px] border-2 border-ink bg-white p-4 hover:bg-blush/40" onClick={() => setMode('self')}>
          <div className="font-bold">I'll add them myself</div>
          <div className="text-sm text-soft mt-1">Type them in step by step. Each list shows how it's organised and gives you a quick start.</div>
        </button>
      </div>
    </div>
  )
}

/** "Changed your mind?" link shown above Joe's import box once they chose Joe. */
export function SwitchToSelf({ setMode }: { setMode: (m: SetupMode) => void }) {
  return (
    <p className="text-sm text-soft -mt-3 mb-4 text-right">
      <button type="button" className="underline" onClick={() => setMode('self')}>I'd rather add them myself</button>
    </p>
  )
}

/** What an empty list is for, how it's organised, and names to start from (each opens the editor). */
export function EmptyGuide({ title, text, example, starters, onStart, startLabel }: {
  title: string
  text: string
  example?: string
  starters?: Localized[]
  onStart: (name: Localized) => void
  startLabel?: string
}) {
  return (
    <div className="rounded-[14px] border border-dashed border-ink/40 bg-white p-5 mb-4">
      <div className="font-bold">{title}</div>
      <p className="text-sm text-soft mt-1">{text}</p>
      {example && <p className="text-sm mt-2"><span className="eyebrow mr-2">Example</span>{example}</p>}
      {starters?.length ? (
        <>
          <div className="text-xs text-soft mt-4 mb-1.5">Tap one to start, then rename or fill it in:</div>
          <div className="flex flex-wrap gap-2">
            {starters.map((s) => <button key={s.en} type="button" className="pill" onClick={() => onStart(s)}>+ {s.en}</button>)}
          </div>
        </>
      ) : (
        <button type="button" className="btn btn-ghost mt-4" onClick={() => onStart({})}>{startLabel ?? '+ Add the first one'}</button>
      )}
    </div>
  )
}

/** A tip shown once, after the first item of a kind exists, until dismissed. */
export function FirstTip({ tenantId, id, show, children }: { tenantId: string; id: string; show: boolean; children: React.ReactNode }) {
  const key = `formjoe:${tenantId}:tip:${id}`
  const [gone, setGone] = useState(true)
  useEffect(() => setGone(read(key) === '1'), [key])
  if (!show || gone) return null
  return (
    <div className="flex items-start gap-3 rounded-[10px] bg-accent-soft px-4 py-3 text-sm mt-3 mb-4">
      <span className="font-bold">Tip</span>
      <span className="flex-1">{children}</span>
      <button type="button" className="text-soft hover:text-ink" aria-label="Dismiss tip" onClick={() => { write(key, '1'); setGone(true) }}>✕</button>
    </div>
  )
}

export const FNB_STARTERS: Localized[] = [
  { en: 'Coffee breaks', bg: 'Кафе паузи' },
  { en: 'Breakfast', bg: 'Закуска' },
  { en: 'Lunch', bg: 'Обяд' },
  { en: 'Dinner', bg: 'Вечеря' },
  { en: 'Buffet', bg: 'Блок маса' },
  { en: 'Canapés', bg: 'Хапки' },
  { en: 'Soft drinks', bg: 'Безалкохолни напитки' },
  { en: 'Wine & spirits', bg: 'Вино и спиртни напитки' },
]

export const SERVICE_STARTERS: Localized[] = [
  { en: 'AV & equipment', bg: 'Техника' },
  { en: 'Decoration', bg: 'Декорация' },
  { en: 'Entertainment', bg: 'Забавления' },
  { en: 'Staff', bg: 'Персонал' },
  { en: 'Transport', bg: 'Транспорт' },
]
