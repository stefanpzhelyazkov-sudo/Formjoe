/**
 * Room amenities as chips: tap a suggestion or add your own (English, optional Bulgarian).
 * Stored as before, one amenity per line in each language, so clients see the same list.
 */
import { useState } from 'react'
import type { Localized } from '@domain/types.ts'
import { Label } from '../ui/fields'

export const AMENITY_SUGGESTIONS: [string, string][] = [
  ['Free Wi-Fi', 'Безплатен Wi-Fi'], ['Air conditioning', 'Климатик'], ['Private bathroom', 'Самостоятелна баня'], ['King-size bed', 'Голямо двойно легло'],
  ['Twin beds', 'Две отделни легла'], ['Smart TV', 'Смарт телевизор'], ['Minibar', 'Минибар'], ['Coffee and tea', 'Кафе и чай'], ['Safe', 'Сейф'],
  ['Work desk', 'Бюро'], ['Hairdryer', 'Сешоар'], ['Bathrobe and slippers', 'Халат и чехли'], ['Balcony', 'Балкон'], ['City view', 'Изглед към града'],
  ['Mountain view', 'Изглед към планината'], ['Kitchenette', 'Кухненски бокс'], ['Non-smoking', 'За непушачи'], ['Parking', 'Паркинг'],
]

const split = (s?: string) => (s ?? '').split(/\n|,|·|;/).map((x) => x.trim()).filter(Boolean)

export function AmenityChips({ value, onChange }: { value: Localized; onChange: (v: Localized) => void }) {
  const en = split(value.en)
  const bg = split(value.bg)
  const list = en.map((e, i) => ({ en: e, bg: bg[i] ?? AMENITY_SUGGESTIONS.find((s) => s[0].toLowerCase() === e.toLowerCase())?.[1] ?? '' }))
  const [draft, setDraft] = useState({ en: '', bg: '' })
  const save = (l: { en: string; bg: string }[]) => onChange({ en: l.map((x) => x.en).join('\n'), bg: l.map((x) => x.bg || x.en).join('\n') })
  const has = (e: string) => list.some((x) => x.en.toLowerCase() === e.toLowerCase())
  const add = () => {
    if (!draft.en.trim() || has(draft.en.trim())) return
    save([...list, { en: draft.en.trim(), bg: draft.bg.trim() }])
    setDraft({ en: '', bg: '' })
  }
  return (
    <div>
      <Label hint="clients see these as small tags on the room">Amenities</Label>
      <div className="flex flex-wrap gap-1.5 min-h-[36px] rounded-[12px] border border-line bg-white p-2">
        {list.map((a, i) => (
          <span key={`${a.en}-${i}`} className="chip chip-option !pr-1.5 inline-flex items-center gap-1" title={a.bg ? `BG: ${a.bg}` : 'No Bulgarian yet'}>
            {a.en}
            <button type="button" className="h-5 w-5 rounded-full hover:bg-ink/10 text-xs" aria-label={`Remove ${a.en}`} onClick={() => save(list.filter((_, j) => j !== i))}>✕</button>
          </span>
        ))}
        {!list.length && <span className="text-sm text-mute px-1 py-1">Nothing added yet. Tap the suggestions below.</span>}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {AMENITY_SUGGESTIONS.filter(([e]) => !has(e)).map(([e, b]) => (
          <button key={e} type="button" className="pill !text-[13px] !py-0.5 !px-2.5" onClick={() => save([...list, { en: e, bg: b }])}>+ {e}</button>
        ))}
      </div>
      <div className="flex gap-2 mt-2">
        <input className="field !py-1.5" placeholder="Your own, e.g. Bathtub" value={draft.en} onChange={(e) => setDraft({ ...draft, en: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <input className="field !py-1.5" placeholder="In Bulgarian (optional)" value={draft.bg} onChange={(e) => setDraft({ ...draft, bg: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button type="button" className="btn btn-ghost !min-h-[38px] !py-1" disabled={!draft.en.trim()} onClick={add}>Add</button>
      </div>
    </div>
  )
}
