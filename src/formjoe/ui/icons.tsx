/**
 * Drawn line icons for categories and event types (stored by key, e.g. "coffee").
 * Older catalogs stored emoji; the common ones are shown as the matching drawn icon.
 */
import { useState } from 'react'

const P: Record<string, React.ReactNode> = {
  coffee: <><path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9z" /><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16" /><path d="M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3" /></>,
  tea: <><path d="M5 10h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5v-4z" /><path d="M16 11h1a2 2 0 0 1 0 4h-1" /><path d="M10 10V5l3 2" /><path d="M3 21h16" /></>,
  croissant: <><path d="M3 15c2-6 6-9 9-9s7 3 9 9" /><path d="M7 16c1-4 3-6 5-6s4 2 5 6" /><path d="M3 15l4 1M21 15l-4 1M12 6v4" /></>,
  breakfast: <><circle cx="12" cy="13" r="7" /><circle cx="12" cy="13" r="2.5" /><path d="M4 6l1 1M20 6l-1 1M12 2v2" /></>,
  plate: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4.5" /><path d="M2 5v6a2 2 0 0 0 2 2M3 5v3M22 5c-1.5 0-2 2-2 4s.5 3 2 3v7" /></>,
  canape: <><path d="M4 17h16l-2 3H6l-2-3z" /><path d="M7 17c0-3 2-5 5-5s5 2 5 5" /><path d="M12 12V5" /><circle cx="12" cy="4" r="1" /></>,
  platter: <><path d="M3 15h18" /><path d="M5 15a7 7 0 0 1 14 0" /><path d="M12 8V6" /><path d="M7 19h10" /></>,
  cake: <><path d="M4 21h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7z" /><path d="M4 16c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0" /><path d="M12 12V8M12 5.5c-.8-.8-.8-1.8 0-2.5.8.7.8 1.7 0 2.5z" /></>,
  wine: <><path d="M8 3h8l-.5 5a3.5 3.5 0 0 1-7 0L8 3z" /><path d="M12 12v8M8 21h8" /></>,
  cheers: <><path d="M5 3h5l-.5 5a2 2 0 0 1-4 0L5 3zM14 3h5l-.5 5a2 2 0 0 1-4 0L14 3z" /><path d="M7.5 10v9M16.5 10v9M5 20h5M14 20h5" /></>,
  cocktail: <><path d="M4 4h16l-8 8-8-8z" /><path d="M12 12v8M8 20h8" /><path d="M15 4l3-2" /></>,
  beer: <><path d="M6 7h9v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7z" /><path d="M15 10h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2" /><path d="M6 7a2.5 2.5 0 0 1 4.5-2 2.5 2.5 0 0 1 4.5 2" /><path d="M9 11v6M12 11v6" /></>,
  bottle: <><path d="M10 2h4v4l2 3v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9l2-3V2z" /><path d="M8 13h8" /></>,
  water: <><path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z" /></>,
  leaf: <><path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15" /><path d="M5 19l8-8" /></>,
  music: <><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" /></>,
  projector: <><rect x="3" y="8" width="18" height="9" rx="2" /><circle cx="15" cy="12.5" r="2.5" /><path d="M6 11h4M6 17v2M18 17v2" /></>,
  screen: <><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M12 16v4M8 20h8" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4V8z" /><circle cx="12" cy="13" r="3.5" /></>,
  light: <><path d="M9 18h6M10 21h4" /><path d="M8 14a6 6 0 1 1 8 0c-.8.7-1 1.6-1 2.5V18H9v-1.5c0-.9-.2-1.8-1-2.5z" /></>,
  flower: <><circle cx="12" cy="9" r="2" /><path d="M12 7c0-3 3-3 3 0s-3 2-3 2M12 7c0-3-3-3-3 0s3 2 3 2M14 9c3 0 3 3 0 3s-2-3-2-3M10 9c-3 0-3 3 0 3s2-3 2-3" /><path d="M12 11v10M12 17c-2 0-4-1-4-3M12 18c2 0 4-1 4-3" /></>,
  party: <><path d="M4 20l4-12 8 8-12 4z" /><path d="M14 4l1 2M19 9l2-1M17 3l-1 3M18 7l3-1" /><path d="M8.5 11.5l4 4" /></>,
  balloon: <><path d="M12 15c-3.5 0-6-3-6-6.5S8.5 2 12 2s6 3 6 6.5S15.5 15 12 15z" /><path d="M11 15l1 2 1-2M12 17c0 2-2 2-2 5" /></>,
  ring: <><circle cx="12" cy="15" r="6" /><path d="M9 6l3 3 3-3-1.5-3h-3L9 6z" /></>,
  heart: <><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" /></>,
  gift: <><rect x="3" y="9" width="18" height="4" rx="1" /><path d="M5 13v8h14v-8M12 9v12" /><path d="M12 9c-2 0-4-1-4-3s3-2 4 3c1-5 4-5 4-3s-2 3-4 3" /></>,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18" /></>,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14c3 0 5 2 5 5" /></>,
  presentation: <><path d="M3 4h18M5 4v10h14V4M12 14v3M8 21l4-4 4 4" /><path d="M8 10l3-2 2 2 3-3" /></>,
  puzzle: <><path d="M4 8h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4H4v-4a2 2 0 1 0 0-4V8z" /></>,
  rocket: <><path d="M12 15l-3-3c1-5 5-9 11-9 0 6-4 10-9 11z" /><path d="M9 12l-4 1 2-4h4M12 15l-1 4 4-2v-4" /><path d="M5 19c0-2 1-3 2-3s2 1 2 2-1 2-4 1z" /></>,
  star: <><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z" /></>,
  bed: <><path d="M3 18V7M3 13h18v5M21 13v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="10.5" r="1.5" /></>,
  car: <><path d="M5 16V12l2-5h10l2 5v4H5z" /><path d="M3 12h18" /><circle cx="8" cy="17" r="1.5" /><circle cx="16" cy="17" r="1.5" /></>,
  chair: <><path d="M7 3h10v9H7zM5 12h14M7 12v9M17 12v9M7 17h10" /></>,
  sparkle: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" /><path d="M19 15l.7 2 2 .7-2 .7L19 21l-.7-2-2-.7 2-.7.7-2z" /></>,
  wifi: <><path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0" /><circle cx="12" cy="19" r="1" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5" /></>,
  moon: <><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></>,
}

/** Emoji older catalogs used, shown as the closest drawn icon. */
const EMOJI: Record<string, string> = {
  '☕': 'coffee', '🍵': 'tea', '🥐': 'croissant', '🍳': 'breakfast', '🍽️': 'plate', '🍽': 'plate', '🍢': 'canape', '🧀': 'platter', '🍰': 'cake', '🎂': 'cake',
  '🍷': 'wine', '🥂': 'cheers', '🍸': 'cocktail', '🍹': 'cocktail', '🍺': 'beer', '🍾': 'bottle', '💧': 'water', '🥗': 'leaf', '🎵': 'music', '🎶': 'music',
  '🎤': 'mic', '📽️': 'projector', '🖥️': 'screen', '📷': 'camera', '💡': 'light', '💐': 'flower', '🌸': 'flower', '🎉': 'party', '🎈': 'balloon', '💍': 'ring',
  '❤️': 'heart', '🎁': 'gift', '💼': 'briefcase', '👥': 'people', '🧩': 'puzzle', '🚀': 'rocket', '⭐': 'star', '🛏️': 'bed', '🚗': 'car', '✨': 'sparkle',
}

export const ICON_KEYS = Object.keys(P)
export const iconKey = (v?: string) => (!v ? undefined : P[v] ? v : EMOJI[v] ?? EMOJI[v.replace(/\uFE0F/g, '')])

/** A drawn icon by key; an unknown value (an emoji we don't map) is shown as it is. */
export function CatIcon({ value, size = 20, className = '' }: { value?: string; size?: number; className?: string }) {
  if (!value) return null
  const key = iconKey(value)
  if (!key) return <span className={className} aria-hidden>{value}</span>
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className={`inline-block shrink-0 align-[-0.15em] ${className}`} aria-hidden>
      {P[key]}
    </svg>
  )
}

/** Pick a drawn icon. Stores the key; "No icon" clears it. */
export function IconPicker({ label = 'Icon', value, onChange }: { label?: string; value?: string; onChange: (v: string | undefined) => void }) {
  const [open, setOpen] = useState(false)
  const current = iconKey(value)
  return (
    <div>
      <span className="block text-xs font-medium text-soft mb-1">{label} <span className="font-normal text-mute">· shown next to the name</span></span>
      <button type="button" onClick={() => setOpen(!open)} className="field !w-auto inline-flex items-center gap-2">
        {value ? <CatIcon value={value} size={22} /> : <span className="text-mute">None</span>}
        <span className="text-sm text-soft">{open ? 'Close' : value ? 'Change' : 'Choose an icon'}</span>
      </button>
      {open && (
        <div className="mt-2 grid grid-cols-8 gap-1.5 rounded-[12px] border border-line bg-white p-2">
          {ICON_KEYS.map((k) => (
            <button key={k} type="button" title={k} onClick={() => { onChange(k); setOpen(false) }} className={`grid h-10 place-items-center rounded-[10px] ${current === k ? 'bg-ink text-white' : 'hover:bg-voice-soft'}`}>
              <CatIcon value={k} size={22} />
            </button>
          ))}
          <button type="button" onClick={() => { onChange(undefined); setOpen(false) }} className="col-span-8 mt-1 text-sm text-soft underline">No icon</button>
        </div>
      )}
    </div>
  )
}
