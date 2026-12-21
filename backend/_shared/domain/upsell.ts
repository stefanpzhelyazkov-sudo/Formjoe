/**
 * What to suggest to a client for their event: food & drinks that fit the times and kind of event,
 * services events like theirs usually add, and how much a package saves compared with its parts.
 * Suggestions are offered, never added on their own; the client adds them with one tap.
 */
import { L } from './i18n.ts'
import { availableSteps, extrasFor, fnbCategoriesFor, reduce, selectionOf, type FlowState, type Step } from './flow.ts'
import { durationHours, priceSelection } from './pricing.ts'
import type { Catalog, Cents, Id, Localized } from './types.ts'

export interface Suggestion {
  kind: 'menu' | 'item' | 'extra'
  id: Id
  qty: number
  reason: Localized
}

const toMin = (t: string) => (/^\d{2}:\d{2}$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN)
const names = (l: Localized) => Object.values(l).filter(Boolean).join(' ').toLowerCase()

const KIND: Record<string, RegExp> = {
  coffee: /coffee|кафе|\bbreaks?\b|пауз/,
  lunch: /lunch|обяд/,
  dinner: /dinner|вечер|banquet|банкет/,
  drinks: /drink|напит|bar|бар|wine|вино|cocktail|коктейл/,
  canapes: /canap|хапк|finger|fingerfood|снакс|snack/,
}

function eventWords(catalog: Catalog, state: FlowState): string {
  const et = catalog.eventTypes.find((e) => e.id === state.brief?.eventTypeId)
  return `${et ? names(et.name) : ''} ${(state.brief?.text ?? '').toLowerCase()}`
}

const PARTY = /party|парти|wedding|сватб|celebrat|праз|gala|гала|reception|прием|birthday|рожден|cocktail|коктейл/
const WORK = /meeting|среща|conference|конферен|presentation|презентац|workshop|уъркшоп|training|обучени|seminar|семинар|board|борд/

/** Food & drinks that fit this event, from categories the hall serves and that have nothing chosen yet. */
export function fnbSuggestions(catalog: Catalog, state: FlowState): Suggestion[] {
  const sel = state.selection
  const guests = sel.guests || 0
  if (!guests || sel.packageId) return []
  const start = toMin(sel.startTime)
  const end = toMin(sel.endTime)
  const hours = Number.isFinite(start) && Number.isFinite(end) ? (end > start ? end - start : end + 1440 - start) / 60 : 0
  const words = eventWords(catalog, state)
  const want = new Set<string>()
  if (hours >= 3 && start < 17 * 60 && !PARTY.test(words)) want.add('coffee')
  if (start <= 11 * 60 + 30 && end >= 14 * 60) want.add('lunch')
  if (end >= 19 * 60 + 30 || end < start || /dinner|вечеря|gala|гала|wedding|сватб/.test(words)) want.add('dinner')
  if (PARTY.test(words)) {
    want.add('drinks')
    want.add('canapes')
  }
  const chosenCats = new Set([
    ...(sel.menus ?? []).map((m) => catalog.presetMenus.find((x) => x.id === m.menuId)?.categoryId),
    ...(sel.items ?? []).map((i) => catalog.fnbItems.find((x) => x.id === i.itemId)?.categoryId),
  ])
  const out: Suggestion[] = []
  for (const catId of fnbCategoriesFor(catalog, state)) {
    if (chosenCats.has(catId)) continue
    const cat = catalog.fnbCategories.find((c) => c.id === catId)!
    const kind = Object.entries(KIND).find(([k, re]) => want.has(k) && re.test(names(cat.name)))?.[0]
    if (!kind) continue
    const twoBreaks = kind === 'coffee' && hours >= 6
    const reason =
      kind === 'coffee' ? (twoBreaks ? L(`Two breaks for a ${Math.round(hours)}-hour day`, `Две паузи за ${Math.round(hours)}-часов ден`) : L('A break keeps everyone fresh', 'Пауза за освежаване'))
        : kind === 'lunch' ? L('Your event runs over lunchtime', 'Събитието ви е по обяд')
        : kind === 'dinner' ? L('Your event runs into the evening', 'Събитието ви е вечерта')
        : kind === 'drinks' ? L('Most celebrations add drinks', 'Повечето празненства добавят напитки')
        : L('Easy to share while guests mingle', 'Удобни, докато гостите се смесват')
    // Prefer a menu whose own name says what it is (a "Classic coffee break" over a breakfast in the same category).
    const fits = catalog.presetMenus.filter((m) => m.categoryId === catId && m.pricing === 'per_person' && m.price.amount > 0 && (!m.minPeople || guests >= m.minPeople)).sort((a, b) => a.sort - b.sort)
    const menu = fits.find((m) => KIND[kind].test(names(m.name)) && !(kind === 'coffee' && /breakfast|закуск/.test(names(m.name)))) ?? fits[0]
    if (menu) out.push({ kind: 'menu', id: menu.id, qty: guests * (twoBreaks ? 2 : 1), reason })
    else if (kind !== 'lunch' && kind !== 'dinner') {
      // A meal is only suggested as a set menu; a single dish would be a guess.
      const item = catalog.fnbItems.filter((i) => i.categoryId === catId && i.price.amount > 0).sort((a, b) => a.sort - b.sort)[0]
      if (item) out.push({ kind: 'item', id: item.id, qty: guests * (twoBreaks ? 2 : 1), reason })
    }
  }
  return out.slice(0, 4)
}

const AV = /project|проектор|screen|екран|micro|микрофон|flip|флип|sound|озвуч|tv|телевиз|clicker|кликер/
const FUN = /dj|music|музик|sound|озвуч|band|групa|light|светлин|decor|декор|photo|фото/

/** Services events like this one usually add, not yet chosen. */
export function extraSuggestions(catalog: Catalog, state: FlowState): Suggestion[] {
  const words = eventWords(catalog, state)
  const re = PARTY.test(words) ? FUN : WORK.test(words) ? AV : null
  if (!re) return []
  const chosen = new Set((state.selection.extras ?? []).map((e) => e.extraId))
  const space = catalog.spaces.find((s) => s.id === state.selection.spaceId)
  return extrasFor(catalog, state.selection.spaceId)
    .filter((x) => !chosen.has(x.id) && !(space && x.complimentaryInSpaceIds.includes(space.id)) && re.test(names(x.name)))
    .slice(0, 3)
    .map((x) => ({ kind: 'extra' as const, id: x.id, qty: 1, reason: PARTY.test(words) ? L('Popular for celebrations', 'Популярно за празненства') : L('Most meetings and conferences add this', 'Повечето срещи и конференции го добавят') }))
}

/** How much choosing this package saves against buying its parts separately (0 when it doesn't). */
export function packageSaving(catalog: Catalog, state: FlowState, packageId: Id): Cents {
  const r = reduce(catalog, state, { type: 'set_package', packageId })
  if (r.error) return 0
  const withPkg = priceSelection(catalog, selectionOf(r.state)).totals.gross
  const parts = priceSelection(catalog, { ...selectionOf(r.state), packageId: undefined }).totals.gross
  return Math.max(0, parts - withPkg)
}

/** One gentle line from Joe per section, with a one-tap action. Never more than one at a time. */
export interface Nudge {
  key: string
  text: Localized
  /** Add this suggestion in one tap. */
  add?: Suggestion
  /** Or open another section. */
  goto?: Step
  label: Localized
}

const itemName = (catalog: Catalog, s: Suggestion): Localized =>
  (s.kind === 'menu' ? catalog.presetMenus.find((m) => m.id === s.id)?.name : s.kind === 'item' ? catalog.fnbItems.find((i) => i.id === s.id)?.name : catalog.extras.find((x) => x.id === s.id)?.name) ?? {}

export function nudgeFor(catalog: Catalog, state: FlowState, step: Step): Nudge | undefined {
  const sel = state.selection
  const avail = availableSteps(catalog, state)
  const n = (l: Localized, locale: 'en' | 'bg') => l[locale] ?? l.en ?? Object.values(l)[0] ?? ''
  const hours = sel.startTime && sel.endTime ? durationHours(sel.startTime, sel.endTime) : 0
  // Picking the hall: suggest the obvious food for this group and length of day.
  if ((step === 'space' || step === 'setup') && sel.spaceId && avail.includes('fnb')) {
    const s = fnbSuggestions(catalog, state)[0]
    if (!s) return undefined
    const what = itemName(catalog, s)
    return {
      key: `${step}:${s.id}`,
      text: L(`${sel.guests} of you for ${hours} hours? Most groups add ${n(what, 'en')}.`, `${sel.guests} души за ${hours} часа? Повечето групи добавят ${n(what, 'bg')}.`),
      add: s,
      label: L('Add', 'Добави'),
    }
  }
  // Food chosen: the service most events like this add.
  if (step === 'fnb' && avail.includes('extras')) {
    const s = extraSuggestions(catalog, state)[0]
    if (!s) return undefined
    const what = itemName(catalog, s)
    return { key: `fnb:${s.id}`, text: L(`${s.reason.en ?? ''}: ${n(what, 'en')}.`, `${s.reason.bg ?? s.reason.en ?? ''}: ${n(what, 'bg')}.`), add: s, label: L('Add', 'Добави') }
  }
  // Services: guests staying over after a long or late event.
  if (step === 'extras' && avail.includes('rooms') && !(sel.rooms ?? []).length) {
    const end = Number((sel.endTime || '00:00').slice(0, 2))
    const late = end >= 21 || end < 5 || hours >= 8 || /wedding|сватб|conference|конферен/i.test(JSON.stringify(state.brief ?? ''))
    if (!late) return undefined
    return { key: 'extras:rooms', text: L('Anyone staying the night? We have rooms at group rates.', 'Някой ще нощува? Имаме стаи на групови цени.'), goto: 'rooms', label: L('See rooms', 'Виж стаите') }
  }
  return undefined
}
