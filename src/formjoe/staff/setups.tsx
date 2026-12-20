/**
 * Setups (room layouts) in the hall editor. Nothing is pre-made for a venue: the common layouts
 * are one-tap suggestions, and staff can create their own. A setup belongs to the venue and can be
 * switched on per hall with that hall's capacity, minimum guests, note and photo.
 */
import { useState } from 'react'
import { setupStyleToRow } from '@domain/db.ts'
import { tx } from '@domain/i18n.ts'
import type { Catalog, Localized, SetupStyle, SpaceSetup } from '@domain/types.ts'
import { table } from '../lib/supabase'
import { Label } from '../ui/fields'

export const SETUP_SUGGESTIONS: { key: string; name: Localized; description: Localized }[] = [
  { key: 'theater', name: { en: 'Theatre', bg: 'Театрална' }, description: { en: 'Rows of chairs facing a stage or screen.', bg: 'Редове столове, обърнати към сцена или екран.' } },
  { key: 'classroom', name: { en: 'Classroom', bg: 'Класна стая' }, description: { en: 'Rows of tables with chairs, facing the front.', bg: 'Редове маси със столове, обърнати напред.' } },
  { key: 'boardroom', name: { en: 'Boardroom', bg: 'Борд' }, description: { en: 'One large table with everyone around it.', bg: 'Една голяма маса, около която седят всички.' } },
  { key: 'u_shape', name: { en: 'U-shape', bg: 'П-образна' }, description: { en: 'Tables in a U, open towards the presenter.', bg: 'Маси във формата на П, отворени към презентиращия.' } },
  { key: 'banquet', name: { en: 'Banquet', bg: 'Банкет' }, description: { en: 'Round or long tables for a seated meal.', bg: 'Кръгли или дълги маси за хранене на място.' } },
  { key: 'cabaret', name: { en: 'Cabaret', bg: 'Кабаре' }, description: { en: 'Round tables with every seat facing the stage.', bg: 'Кръгли маси, всички места са обърнати към сцената.' } },
  { key: 'imperial', name: { en: 'Imperial', bg: 'Империал' }, description: { en: 'One long table down the middle of the room.', bg: 'Една дълга маса по средата на залата.' } },
  { key: 'cocktail', name: { en: 'Cocktail', bg: 'Коктейл' }, description: { en: 'Standing reception with a few high tables.', bg: 'Прав прием с няколко високи маси.' } },
]

const newId = () => `setup_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`
const keyOf = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)
const n = (l?: Localized) => tx(l ?? {}, 'en')

/** Create a venue-wide setup right away, so it can be used in this hall and others. */
async function createStyle(catalog: Catalog, styles: SetupStyle[], name: Localized, description: Localized, key?: string): Promise<SetupStyle> {
  let k = key || keyOf(name.en || name.bg || '') || 'setup'
  // Keys are unique per venue: a second "Banquet" becomes banquet_2.
  for (let i = 2; styles.some((s) => s.key === k); i++) k = `${(key || keyOf(name.en || name.bg || '') || 'setup').slice(0, 36)}_${i}`
  const st: SetupStyle = { id: newId(), key: k, name, ...(Object.values(description).some((x) => x?.trim()) ? { description } : {}) }
  const { error } = await table('setup_styles').insert(setupStyleToRow(st, catalog.tenant.id))
  if (error) throw new Error(error.message)
  return st
}

export function HallSetups({ catalog, value, onChange, defaultCapacity, uploadPhoto }: {
  catalog: Catalog
  value: SpaceSetup[]
  onChange: (v: SpaceSetup[]) => void
  defaultCapacity: number
  uploadPhoto: (f: File) => Promise<string>
}) {
  const [styles, setStyles] = useState<SetupStyle[]>(catalog.setupStyles)
  const [custom, setCustom] = useState<{ en: string; bg: string; den: string; dbg: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const cap = defaultCapacity || 10
  const patch = (id: string, p: Partial<SpaceSetup>) => onChange(value.map((s) => (s.setupStyleId === id ? { ...s, ...p } : s)))
  const add = async (name: Localized, description: Localized, key?: string) => {
    setBusy(true)
    setErr(null)
    try {
      const st = await createStyle(catalog, styles, name, description, key)
      setStyles((cur) => [...cur, st])
      onChange([...value, { setupStyleId: st.id, capacity: cap }])
      setCustom(null)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const suggestions = SETUP_SUGGESTIONS.filter((x) => !styles.some((s) => s.key === x.key || n(s.name).toLowerCase() === x.name.en!.toLowerCase()))

  return (
    <div>
      <Label hint="how the room can be arranged; capacity and minimum are for this hall">Setups</Label>
      {styles.length === 0 && <p className="text-sm text-soft mb-2">No setups yet. Tap a suggestion or create your own.</p>}
      <div className="space-y-2">
        {styles.map((st) => {
          const cur = value.find((s) => s.setupStyleId === st.id)
          return (
            <div key={st.id} className={`rounded-[10px] border ${cur ? 'border-ink bg-white' : 'border-line'} p-3`}>
              <label className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-ink)]" checked={!!cur} onChange={(e) => onChange(e.target.checked ? [...value, { setupStyleId: st.id, capacity: cap }] : value.filter((s) => s.setupStyleId !== st.id))} />
                <span className="min-w-0">
                  <span className="font-bold">{n(st.name)}</span>
                  {st.description && <span className="block text-sm text-soft">{n(st.description)}</span>}
                </span>
              </label>
              {cur && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-[auto_auto_1fr] gap-3 items-end pl-7">
                  <label className="block"><span className="block text-xs text-soft">Up to (guests)</span><input className="field !w-24 !py-1.5 tabular-nums" inputMode="numeric" value={cur.capacity || ''} onChange={(e) => patch(st.id, { capacity: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></label>
                  <label className="block"><span className="block text-xs text-soft">From (optional)</span><input className="field !w-24 !py-1.5 tabular-nums" inputMode="numeric" placeholder="–" value={cur.minGuests ?? ''} onChange={(e) => patch(st.id, { minGuests: Number(e.target.value.replace(/\D/g, '')) || undefined })} /></label>
                  <div className="text-sm col-span-2 sm:col-span-1 flex items-center gap-3 pb-1.5">
                    <label className="text-accent-deep cursor-pointer">{cur.imageUrl ? 'Replace photo' : '+ Photo of this setup'}<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) patch(st.id, { imageUrl: await uploadPhoto(f) }); e.target.value = '' }} /></label>
                    {cur.imageUrl && <img src={cur.imageUrl} alt="" className="h-9 w-12 object-cover rounded" />}
                  </div>
                  <div className="col-span-2 sm:col-span-3 grid sm:grid-cols-2 gap-2">
                    <input className="field !py-1.5 text-sm" placeholder="Note for clients (EN), e.g. stage and two microphones included" value={cur.note?.en ?? ''} onChange={(e) => patch(st.id, { note: { ...cur.note, en: e.target.value || undefined } })} />
                    <input className="field !py-1.5 text-sm" placeholder="Бележка (BG)" value={cur.note?.bg ?? ''} onChange={(e) => patch(st.id, { note: { ...cur.note, bg: e.target.value || undefined } })} />
                  </div>
                  {cur.minGuests && cur.minGuests > cur.capacity ? <p className="col-span-2 sm:col-span-3 text-sm text-bad">The minimum is higher than the capacity.</p> : null}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {suggestions.length > 0 && (
        <div className="mt-3">
          <div className="text-xs text-soft mb-1.5">Suggested, tap to add:</div>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((x) => (
              <button key={x.key} type="button" className="pill" disabled={busy} title={x.description.en} onClick={() => add(x.name, x.description, x.key)}>+ {x.name.en}</button>
            ))}
          </div>
        </div>
      )}

      {custom ? (
        <div className="mt-3 rounded-[10px] border border-ink bg-white p-3 space-y-2">
          <div className="font-bold text-sm">Your own setup</div>
          <div className="grid sm:grid-cols-2 gap-2">
            <input className="field !py-1.5" placeholder="Name (EN), e.g. Long tables" value={custom.en} onChange={(e) => setCustom({ ...custom, en: e.target.value })} autoFocus />
            <input className="field !py-1.5" placeholder="Име (BG)" value={custom.bg} onChange={(e) => setCustom({ ...custom, bg: e.target.value })} />
            <input className="field !py-1.5 text-sm" placeholder="What it looks like (EN, optional)" value={custom.den} onChange={(e) => setCustom({ ...custom, den: e.target.value })} />
            <input className="field !py-1.5 text-sm" placeholder="Описание (BG, по желание)" value={custom.dbg} onChange={(e) => setCustom({ ...custom, dbg: e.target.value })} />
          </div>
          <p className="text-xs text-soft">It is added to your venue's setups, so you can use it in other halls too.</p>
          <div className="flex gap-2 justify-end">
            <button type="button" className="btn btn-ghost !min-h-[36px] !py-1" onClick={() => setCustom(null)}>Cancel</button>
            <button type="button" className="btn btn-ghost !min-h-[36px] !py-1 bg-blush" disabled={busy || !(custom.en.trim() || custom.bg.trim())} onClick={() => add({ en: custom.en.trim() || undefined, bg: custom.bg.trim() || undefined }, { en: custom.den.trim() || undefined, bg: custom.dbg.trim() || undefined })}>Add setup</button>
          </div>
        </div>
      ) : (
        <button type="button" className="mt-3 text-sm text-accent-deep" onClick={() => setCustom({ en: '', bg: '', den: '', dbg: '' })}>+ Create your own setup</button>
      )}
      {err && <p className="text-sm text-bad mt-2">{err}</p>}
    </div>
  )
}
