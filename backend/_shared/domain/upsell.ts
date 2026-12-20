/**
 * What to suggest to a client for their event: food & drinks that fit the times and kind of event,
 * services events like theirs usually add, and how much a package saves compared with its parts.
 * Suggestions are offered, never added on their own; the client adds them with one tap.
 */
import { L } from './i18n.ts'
import { extrasFor, fnbCategoriesFor, reduce, selectionOf, type FlowState } from './flow.ts'
import { priceSelection } from './pricing.ts'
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
