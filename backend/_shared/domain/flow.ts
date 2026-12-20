/**
 * The client conversation as a deterministic state machine.
 *
 * The AI never mutates state directly: it proposes FlowActions, exactly like
 * the UI does, and every action goes through `reduce`, which validates it
 * against the catalog. Which step comes next is decided here, not by the model.
 * The same code runs in the browser (optimistic UI) and in the edge function.
 */
import { L, tx } from './i18n.ts'
import { availabilityIssues } from './rules.ts'
import { blackoutFor, durationHours, packagesFor, priceSelection, servesCategory, type Selection } from './pricing.ts'
import type { Catalog, Cents, Id, Locale, Localized, Space } from './types.ts'

/** The client describes the event first (in their own words), then confirms the details we read from it. */
export const STEPS = ['brief', 'basics', 'space', 'setup', 'fnb', 'extras', 'rooms', 'review', 'submitted'] as const
export type Step = (typeof STEPS)[number]

export interface Contact {
  firstName: string
  lastName: string
  email: string
  phone?: string
  company?: string
}

export interface Brief {
  text: string
  /** The site the client asked for, when the business has several. */
  locationId?: Id
  eventTypeId?: Id
  setupStyleId?: Id
  fnbCategoryIds: Id[]
  wantsRooms: boolean
  notes?: string
  /** Details read from the description, used to prefill the details step. */
  facts?: { guests?: number; date?: string; startTime?: string; endTime?: string }
}

export interface SpaceCandidate {
  spaceId: Id
  setupStyleId?: Id
  capacity: number
  fits: boolean
  reasons: Localized[]
  problems: Localized[]
  estimateGross: Cents
  score: number
}

export interface FlowState {
  step: Step
  locale: Locale
  contact?: Contact
  selection: Selection
  brief?: Brief
  candidates?: SpaceCandidate[]
  /** F&B categories shown at the fnb step, brief-mentioned first. */
  fnbCategoryIds?: Id[]
  /** Steps this link may show (staff-scoped links, e.g. F&B only). Undefined = all. */
  scope?: Step[]
  /** What the staff member set on this client's link. */
  linkOptions?: {
    spaceIds?: Id[]
    packageId?: Id
    /** What the client may choose: hall, fnb, services, rooms (undefined = the whole event). */
    purpose?: string[]
    /** First name of the team member who sent the link. */
    invitedBy?: string
    /** Accommodation: nights of the stay, starting on the event date. */
    nights?: number
    /** The event this link adds to (choices land on that request). */
    parentInquiryId?: Id
  }
}

export type FlowAction =
  | { type: 'set_locale'; locale: Locale }
  | { type: 'set_basics'; contact: Contact; date: string; startTime: string; endTime: string; guests: number }
  | { type: 'set_brief'; brief: Brief }
  | { type: 'set_guests'; guests: number }
  | { type: 'set_date'; date: string }
  | { type: 'set_time'; startTime: string; endTime: string }
  | { type: 'choose_space'; spaceId: Id }
  | { type: 'choose_setup'; setupStyleId: Id }
  | { type: 'set_package'; packageId: Id | null }
  | { type: 'set_item'; itemId: Id; qty: number }
  | { type: 'set_menu'; menuId: Id; qty: number; dishIds?: Id[] }
  | { type: 'set_extra'; extraId: Id; qty: number; optionId?: Id }
  | { type: 'set_rooms'; rooms: NonNullable<Selection['rooms']> }
  | { type: 'set_overtime'; hours: number }
  | { type: 'goto'; step: Step }
  | { type: 'continue' }

export interface ReduceResult {
  state: FlowState
  error?: Localized
}

// ─────────────────────────────── Initial state ───────────────────────────────

export function initialState(locale: Locale, prefill: Partial<Selection> = {}, scope?: Step[]): FlowState {
  const first = STEPS.find((x) => !scope || scope.includes(x)) ?? 'brief'
  return {
    // Describe-first; a staff link limited to some steps starts at the first of them.
    step: first === 'brief' || first === 'basics' ? first : 'basics',
    locale,
    // Times stay empty until the client (or their description) sets them; the form suggests 09:00–17:00.
    selection: { date: '', startTime: '', endTime: '', guests: 0, ...prefill },
    scope,
  }
}

// ─────────────────────────────── Matching ───────────────────────────────

const SETUP_HINTS: Record<string, RegExp> = {
  theater: /theat(re|er)|conference|presentation|keynote|seminar|lecture|panel|summit|театрал|конференц|презентац|семинар|лекци/i,
  cocktail: /cocktail|reception|party|networking|mingle|standing|launch|коктейл|парти|прием|нетуъркинг/i,
  banquet: /dinner|banquet|gala|wedding|seated meal|вечеря|банкет|сватба|гала/i,
  boardroom: /board|meeting|interview|small team|среща|борд/i,
  u_shape: /u-shape|u shape|training|discussion|обучени|тренинг/i,
  classroom: /classroom|training|exam|workshop|клас|уъркшоп|работилниц/i,
}

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2)

function nameMatches(text: string, name: Localized): boolean {
  const t = text.toLowerCase()
  return Object.values(name).some((n) => {
    if (!n) return false
    const ws = words(n).filter((w) => !['and', 'the', 'with', 'menu', 'set', 'section', 'restaurant'].includes(w))
    return ws.length > 0 && ws.some((w) => t.includes(w.slice(0, Math.max(4, w.length - 2))))
  })
}

/** Rule-based brief extraction; the fallback when no AI is configured, and a sanity floor when it is. */
export function extractBriefHeuristic(catalog: Catalog, text: string): Brief {
  const eventType = catalog.eventTypes.find((e) => nameMatches(text, e.name))
  // Setups: explicit layout words first ("theatre", "cocktail"), then a short setup
  // name mentioned as a whole word. Long descriptive names are too fuzzy to match.
  let setupStyleId: Id | undefined
  const textWords = new Set(words(text))
  for (const [key, re] of Object.entries(SETUP_HINTS)) {
    const s = catalog.setupStyles.find((x) => x.key === key)
    if (s && (textWords.has(key) || re.test(text) || Object.values(s.name).some((n) => n && words(n).length <= 2 && words(n).every((w) => textWords.has(w))))) {
      setupStyleId = s.id
      break
    }
  }
  if (!setupStyleId) {
    setupStyleId = catalog.setupStyles.find((s) => Object.values(s.name).some((n) => n && words(n).length <= 2 && words(n).every((w) => textWords.has(w))))?.id
  }
  const fnbCategoryIds = catalog.fnbCategories.filter((c) => nameMatches(text, c.name)).map((c) => c.id)
  const location = (catalog.locations ?? []).filter((l) => l.active).find((l) => nameMatches(text, l.name) || (!!l.city && new RegExp(`\\b${l.city.replace(/[.*+?^${}()|[\]\\]/g, '')}`, 'i').test(text)))
  const wantsRooms = /\b(room|rooms|stay|overnight|accommodation|hotel|nights?)\b|нощувк|стаи|настаняване|хотел/i.test(text)
  const g = /(?:^|\D)(\d{1,4})\s*(?:-|–|to|до)?\s*(?:\d{1,4}\s*)?(?:people|persons|guests|pax|attendees|participants|delegates|души|човека|гости|участници|човек)/i.exec(text)
  const range = /(\d{1,4})\s*(?:-|–|to|до)\s*(\d{1,4})\s*(?:people|persons|guests|pax|души|човека|гости)/i.exec(text)
  const guests = range ? Number(range[2]) : g ? Number(g[1]) : undefined
  const facts = guests && guests > 0 && guests <= 5000 ? { guests } : undefined
  return { text, locationId: location?.id, eventTypeId: eventType?.id, setupStyleId, fnbCategoryIds, wantsRooms, facts }
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}

export function spaceAvailable(space: Space, start: string, end: string): boolean {
  if (!space.availability.length) return true
  const s = toMin(start)
  const e = s + durationHours(start, end) * 60
  return space.availability.some((w) => {
    const ws = toMin(w.from)
    let we = toMin(w.to)
    if (we <= ws) we += 24 * 60
    return s >= ws && e <= we
  })
}

export function matchSpaces(catalog: Catalog, sel: Selection, brief?: Brief): SpaceCandidate[] {
  const loc = catalog.tenant.defaultLocale
  const out: SpaceCandidate[] = []
  for (const space of catalog.spaces) {
    if (!space.active) continue
    const reasons: Localized[] = []
    const problems: Localized[] = []

    const preferred = brief?.setupStyleId ? space.setups.find((s) => s.setupStyleId === brief.setupStyleId) : undefined
    // Prefer setups whose minimum the group meets; fall back to any setup.
    const meetsMin = space.setups.filter((s) => !s.minGuests || sel.guests >= s.minGuests)
    const best = [...(meetsMin.length ? meetsMin : space.setups)].sort((a, b) => b.capacity - a.capacity)[0]
    const setup = preferred ?? best
    const capacity = setup?.capacity ?? space.capacity
    const setupName = setup ? catalog.setupStyles.find((s) => s.id === setup.setupStyleId)?.name : undefined

    let score = 0
    const fitsCapacity = sel.guests <= capacity
    if (fitsCapacity) {
      const sn = setupName ? ` (${tx(setupName, 'en', loc)})` : ''
      const snBg = setupName ? ` (${tx(setupName, 'bg', loc)})` : ''
      reasons.push(L(`Fits ${sel.guests} guests${sn}, up to ${capacity}`, `Побира ${sel.guests} гости${snBg}, до ${capacity}`))
      const util = sel.guests / Math.max(1, capacity)
      score += 50 - Math.abs(0.75 - util) * 40 // prefer a room that feels full, not empty
    } else {
      problems.push(L(`Holds up to ${capacity} in this setup`, `Побира до ${capacity} при тази подредба`))
    }
    if (setup?.minGuests && sel.guests < setup.minGuests) {
      problems.push(L(`Needs at least ${setup.minGuests} guests in this setup`, `Нужни са поне ${setup.minGuests} гости при тази подредба`))
      score -= 20
    }
    if (brief?.setupStyleId && !preferred) {
      problems.push(L('Does not offer the setup you described', 'Не предлага описаната подредба'))
      score -= 15
    }

    const hoursOk = spaceAvailable(space, sel.startTime, sel.endTime)
    if (!hoursOk) {
      const w = space.availability.map((a) => `${a.from}–${a.to}`).join(', ')
      problems.push(L(`Available ${w}`, `Достъпна ${w}`))
    }
    const closed = blackoutFor(catalog, space.id, sel.date)
    if (closed) {
      problems.push(closed.reason && Object.keys(closed.reason).length ? closed.reason : L('Not available on this date', 'Не е налична на тази дата'))
      score -= 40
    }
    const ruled = availabilityIssues(catalog, { date: sel.date, startTime: sel.startTime, endTime: sel.endTime, guests: sel.guests, spaceId: space.id, eventTypeId: brief?.eventTypeId, today: sel.today })
    for (const r of ruled) problems.push(r.message)
    if (ruled.length) score -= 40
    const available = hoursOk && !closed && !ruled.length

    const location = space.locationId ? catalog.locations?.find((l) => l.id === space.locationId) : undefined
    if (brief?.locationId) {
      if (space.locationId === brief.locationId) score += 20
      else {
        score -= 30
        if (location) problems.push(L(`At ${tx(location.name, 'en', loc)}, not the location you asked for`, `В ${tx(location.name, 'bg', loc)}, а не в желаната локация`))
      }
    }
    if (location && (catalog.locations?.length ?? 0) > 1 && space.locationId === (brief?.locationId ?? space.locationId))
      reasons.push(L(`At ${tx(location.name, 'en', loc)}${location.city ? `, ${location.city}` : ''}`, `В ${tx(location.name, 'bg', loc)}${location.city ? `, ${location.city}` : ''}`))
    if (space.areaSqm) reasons.push(L(`${space.areaSqm} m²`, `${space.areaSqm} м²`))

    if (brief?.eventTypeId) {
      if (space.eventTypeIds.includes(brief.eventTypeId)) {
        score += 10
        const et = catalog.eventTypes.find((e) => e.id === brief.eventTypeId)
        if (et) reasons.push(L(`Made for ${tx(et.name, 'en', loc).toLowerCase()} events`, `Подходяща за ${tx(et.name, 'bg', loc).toLowerCase()}`))
      } else if (space.eventTypeIds.length) score -= 10
    }

    const wanted = brief?.fnbCategoryIds ?? []
    const served = wanted.filter((id) => servesCategory(space, id))
    if (wanted.length) {
      score += (served.length / wanted.length) * 10
      if (served.length) {
        const names = served.map((id) => catalog.fnbCategories.find((c) => c.id === id)!.name)
        reasons.push(L(`Serves ${names.map((n) => tx(n, 'en', loc)).join(', ')}`, `Предлага ${names.map((n) => tx(n, 'bg', loc)).join(', ')}`))
      }
      if (served.length < wanted.length) problems.push(L('Not all requested catering is served here', 'Не всичко от кетъринга се предлага тук'))
    }

    if (space.exclusivity === 'exclusive') reasons.push(L('Exclusive use for your group', 'Изцяло за вашата група'))
    if (space.exclusivity === 'shared') reasons.push(L('Shared with other guests', 'Споделено пространство'))

    const fits = fitsCapacity && available
    if (fits) score += 100
    const estimate = priceSelection(catalog, { ...sel, spaceId: space.id, setupStyleId: setup?.setupStyleId, items: [], menus: [], extras: [], rooms: [] })
    out.push({ spaceId: space.id, setupStyleId: setup?.setupStyleId, capacity, fits, reasons, problems, estimateGross: estimate.totals.gross, score })
  }
  return out.sort((a, b) => b.score - a.score)
}

/**
 * Up to `n` candidates: everything that fits first, then the closest near-misses
 * (with their problems spelled out) so the client sees alternatives, not a dead end.
 */
export function shortlist(cands: SpaceCandidate[], n = 3): SpaceCandidate[] {
  const fitting = cands.filter((c) => c.fits)
  const near = cands.filter((c) => !c.fits)
  return [...fitting, ...near].slice(0, Math.max(n, Math.min(fitting.length, n)))
}

// ─────────────────────────────── Step logic ───────────────────────────────

export function fnbCategoriesFor(catalog: Catalog, state: FlowState): Id[] {
  const space = catalog.spaces.find((s) => s.id === state.selection.spaceId)
  let ids = catalog.fnbCategories.map((c) => c.id)
  if (space) ids = ids.filter((id) => servesCategory(space, id))
  const et = catalog.eventTypes.find((e) => e.id === state.brief?.eventTypeId)
  if (et?.fnbCategoryIds.length) {
    const narrowed = ids.filter((id) => et.fnbCategoryIds.includes(id))
    if (narrowed.length) ids = narrowed
  }
  const has = (id: Id) =>
    catalog.fnbItems.some((i) => i.categoryId === id) || catalog.presetMenus.some((m) => m.categoryId === id)
  ids = ids.filter(has)
  const wanted = new Set(state.brief?.fnbCategoryIds ?? [])
  return [...ids.filter((id) => wanted.has(id)), ...ids.filter((id) => !wanted.has(id))]
}

/** Services offered in a hall (all services are the client's choice; fees are separate). */
export function extrasFor(catalog: Catalog, spaceId?: Id) {
  return catalog.extras.filter((x) => !spaceId || !x.spaceIds.length || x.spaceIds.includes(spaceId))
}

/** Packages the client may pick now (for the chosen space and headcount). */
export function packagesNow(catalog: Catalog, state: FlowState) {
  return packagesFor(catalog, state.selection.spaceId, state.selection.guests || undefined)
}

function stepApplies(catalog: Catalog, state: FlowState, step: Step): boolean {
  if (state.scope && !state.scope.includes(step) && step !== 'review' && step !== 'submitted') return false
  const space = catalog.spaces.find((s) => s.id === state.selection.spaceId)
  switch (step) {
    case 'setup':
      return !!space && space.setups.length > 1
    case 'fnb':
      return fnbCategoriesFor(catalog, state).length > 0 || packagesNow(catalog, state).length > 0
    case 'extras':
      return extrasFor(catalog, space?.id).length > 0
    case 'rooms':
      return catalog.roomTypes.length > 0
    default:
      return true
  }
}

function stepComplete(state: FlowState, step: Step): boolean {
  const s = state.selection
  switch (step) {
    case 'basics':
      return !!state.contact?.email && !!s.date && s.guests > 0
    case 'brief':
      return !!state.brief
    case 'space':
      return !!s.spaceId
    case 'setup':
      return !!s.setupStyleId
    default:
      return true
  }
}

/** The steps this client can use right now (venue setup and link scope decide). */
export function availableSteps(catalog: Catalog, state: FlowState): Step[] {
  return STEPS.filter((x) => x !== 'submitted' && stepApplies(catalog, state, x))
}

/** The step after `from` that applies to this state. */
export function nextStep(catalog: Catalog, state: FlowState, from: Step = state.step): Step {
  const order = STEPS.slice(0, -1) // never auto-advance into submitted
  for (let i = order.indexOf(from as (typeof order)[number]) + 1; i < order.length; i++) {
    if (stepApplies(catalog, state, order[i])) return order[i]
  }
  return 'review'
}

/** First incomplete applicable step — where a returning client resumes. */
export function resumeStep(catalog: Catalog, state: FlowState): Step {
  for (const s of STEPS.slice(0, -1)) {
    if (stepApplies(catalog, state, s) && !stepComplete(state, s)) return s
  }
  return 'review'
}

// ─────────────────────────────── Reducer ───────────────────────────────

/** Remove the package and the components it added (at their package quantities). */
function withoutPackage(catalog: Catalog, sel: Selection): Selection {
  const pkg = sel.packageId ? catalog.packages?.find((p) => p.id === sel.packageId) : undefined
  if (!pkg) return { ...sel, packageId: undefined }
  return {
    ...sel,
    packageId: undefined,
    menus: (sel.menus ?? []).filter((m) => !pkg.menuIds.includes(m.menuId)),
    items: (sel.items ?? []).filter((i) => !pkg.items.some((x) => x.itemId === i.itemId)),
    extras: (sel.extras ?? []).filter((e) => !(pkg.extraIds.includes(e.extraId) && e.qty === 1)),
  }
}

const err = (state: FlowState, en: string, bg: string): ReduceResult => ({ state, error: L(en, bg) })
const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)

function upsert<T extends Record<string, unknown>>(list: T[] | undefined, key: keyof T, value: T, keep: boolean): T[] {
  const rest = (list ?? []).filter((x) => x[key] !== value[key])
  return keep ? [...rest, value] : rest
}

function enterStep(catalog: Catalog, state: FlowState, step: Step): FlowState {
  const s: FlowState = { ...state, step }
  if (step === 'space') {
    const only = s.linkOptions?.spaceIds?.length ? s.linkOptions.spaceIds : undefined
    s.candidates = shortlist(matchSpaces(catalog, s.selection, s.brief).filter((c) => !only || only.includes(c.spaceId)))
  }
  if (step === 'fnb' && s.linkOptions?.packageId && !s.selection.packageId) {
    // The package the staff member chose for this client, when it fits the booking.
    const r = reduce(catalog, s, { type: 'set_package', packageId: s.linkOptions.packageId })
    if (!r.error) Object.assign(s, r.state, { step })
  }
  if (step === 'fnb') {
    s.fnbCategoryIds = fnbCategoriesFor(catalog, s)
    // Smart default: a brief-mentioned category with a single per-person menu gets it pre-selected.
    const menus = [...(s.selection.menus ?? [])]
    for (const catId of s.selection.packageId ? [] : (s.brief?.fnbCategoryIds ?? [])) {
      if (!s.fnbCategoryIds.includes(catId)) continue
      const options = catalog.presetMenus.filter((m) => m.categoryId === catId && m.pricing === 'per_person' && !m.courses.some((c) => c.dishes.some((d) => d.price)))
      const already = menus.some((m) => catalog.presetMenus.find((x) => x.id === m.menuId)?.categoryId === catId)
      if (options.length === 1 && !already) menus.push({ menuId: options[0].id, qty: s.selection.guests })
    }
    s.selection = { ...s.selection, menus }
  }
  return s
}

export function reduce(catalog: Catalog, state: FlowState, action: FlowAction): ReduceResult {
  if (state.step === 'submitted' && action.type !== 'set_locale')
    return err(state, 'This request was already submitted.', 'Запитването вече е изпратено.')
  const sel = state.selection

  switch (action.type) {
    case 'set_locale':
      return { state: { ...state, locale: action.locale } }

    case 'set_basics': {
      const { contact, date, startTime, endTime, guests } = action
      if (!contact.firstName?.trim() || !contact.lastName?.trim()) return err(state, 'Please enter your name.', 'Моля, въведете име.')
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.email ?? '')) return err(state, 'Please enter a valid email.', 'Моля, въведете валиден имейл.')
      if (!isDate(date)) return err(state, 'Please choose a date.', 'Моля, изберете дата.')
      if (!isTime(startTime) || !isTime(endTime)) return err(state, 'Please set start and end times.', 'Моля, задайте начален и краен час.')
      if (!Number.isInteger(guests) || guests < 1 || guests > 5000) return err(state, 'Please enter the number of guests.', 'Моля, въведете брой гости.')
      const next: FlowState = { ...state, contact, selection: { ...sel, date, startTime, endTime, guests } }
      return { state: enterStep(catalog, next, state.step === 'basics' ? nextStep(catalog, next, 'basics') : state.step) }
    }

    case 'set_brief': {
      const b = action.brief
      const brief: Brief = {
        text: b.text.slice(0, 4000),
        locationId: (catalog.locations ?? []).some((l) => l.id === b.locationId && l.active) ? b.locationId : undefined,
        eventTypeId: catalog.eventTypes.some((e) => e.id === b.eventTypeId) ? b.eventTypeId : undefined,
        setupStyleId: catalog.setupStyles.some((s) => s.id === b.setupStyleId) ? b.setupStyleId : undefined,
        fnbCategoryIds: (b.fnbCategoryIds ?? []).filter((id) => catalog.fnbCategories.some((c) => c.id === id)),
        wantsRooms: !!b.wantsRooms,
        notes: b.notes?.slice(0, 2000),
      }
      // Prefill the details step with what the description states; never overwrite what is set.
      const f = b.facts ?? {}
      const facts: Brief['facts'] = {}
      if (Number.isInteger(f.guests) && f.guests! > 0 && f.guests! <= 5000) facts.guests = f.guests
      if (isDate(f.date ?? '')) facts.date = f.date
      if (isTime(f.startTime ?? '')) facts.startTime = f.startTime
      if (isTime(f.endTime ?? '')) facts.endTime = f.endTime
      if (Object.keys(facts).length) brief.facts = facts
      const filled: Selection = {
        ...sel,
        guests: sel.guests || facts.guests || 0,
        date: sel.date || facts.date || '',
        startTime: sel.startTime || facts.startTime || '',
        endTime: sel.endTime || facts.endTime || '',
      }
      const next = { ...state, brief, selection: filled }
      // Details already given (e.g. a staff link with the client's details) are not asked again.
      let to = nextStep(catalog, next, 'brief')
      if (to === 'basics' && stepComplete(next, 'basics')) to = nextStep(catalog, next, 'basics')
      return { state: enterStep(catalog, next, to) }
    }

    case 'set_guests': {
      if (!Number.isInteger(action.guests) || action.guests < 1) return err(state, 'Guests must be at least 1.', 'Гостите трябва да са поне 1.')
      const old = sel.guests
      // Per-person menus follow the headcount when they were at the old headcount.
      const menus = (sel.menus ?? []).map((m) => (m.qty === old ? { ...m, qty: action.guests } : m))
      const pkg = sel.packageId ? catalog.packages?.find((p) => p.id === sel.packageId) : undefined
      const items = (sel.items ?? []).map((i) => {
        const per = pkg?.items.find((x) => x.itemId === i.itemId)?.qtyPerGuest
        return per && i.qty === Math.ceil(per * old - 1e-9) ? { ...i, qty: Math.ceil(per * action.guests - 1e-9) } : i
      })
      const next = { ...state, selection: { ...sel, guests: action.guests, menus, items } }
      return { state: state.step === 'space' ? enterStep(catalog, next, 'space') : next }
    }
    case 'set_date':
      if (!isDate(action.date)) return err(state, 'Invalid date.', 'Невалидна дата.')
      return { state: { ...state, selection: { ...sel, date: action.date } } }
    case 'set_time': {
      if (!isTime(action.startTime) || !isTime(action.endTime)) return err(state, 'Invalid time.', 'Невалиден час.')
      const next = { ...state, selection: { ...sel, startTime: action.startTime, endTime: action.endTime } }
      return { state: state.step === 'space' ? enterStep(catalog, next, 'space') : next }
    }

    case 'choose_space': {
      const space = catalog.spaces.find((s) => s.id === action.spaceId && s.active)
      if (!space) return err(state, 'That space is not available.', 'Това пространство не е налично.')
      const cand = state.candidates?.find((c) => c.spaceId === space.id)
      const setupStyleId =
        space.setups.length === 1 ? space.setups[0].setupStyleId : (cand?.setupStyleId ?? (space.setups.some((s) => s.setupStyleId === state.brief?.setupStyleId) ? state.brief?.setupStyleId : undefined))
      // Drop anything not offered in the new space.
      const extras = (sel.extras ?? []).filter((x) => extrasFor(catalog, space.id).some((e) => e.id === x.extraId))
      const items = (sel.items ?? []).filter((i) => servesCategory(space, catalog.fnbItems.find((x) => x.id === i.itemId)?.categoryId ?? ''))
      const menus = (sel.menus ?? []).filter((m) => servesCategory(space, catalog.presetMenus.find((x) => x.id === m.menuId)?.categoryId ?? ''))
      const keepPkg = sel.packageId && packagesFor(catalog, space.id).some((p) => p.id === sel.packageId)
      const base: Selection = { ...sel, spaceId: space.id, setupStyleId, extras, items, menus, overtimeHours: 0 }
      const next: FlowState = { ...state, selection: keepPkg ? base : withoutPackage(catalog, base) }
      return { state: enterStep(catalog, next, nextStep(catalog, next, 'space')) }
    }

    case 'choose_setup': {
      const space = catalog.spaces.find((s) => s.id === sel.spaceId)
      if (!space?.setups.some((s) => s.setupStyleId === action.setupStyleId)) return err(state, 'That setup is not offered here.', 'Тази подредба не се предлага тук.')
      const next = { ...state, selection: { ...sel, setupStyleId: action.setupStyleId } }
      return { state: state.step === 'setup' ? enterStep(catalog, next, nextStep(catalog, next, 'setup')) : next }
    }

    case 'set_package': {
      if (action.packageId === null) return { state: { ...state, selection: withoutPackage(catalog, sel) } }
      const pkg = packagesNow(catalog, state).find((p) => p.id === action.packageId)
      if (!pkg) return err(state, 'That package is not available for this booking.', 'Този пакет не е наличен за това събитие.')
      const cleared = withoutPackage(catalog, sel)
      const g = cleared.guests
      // Add the package's components so the offer, kitchen and ops sheets list them (priced at zero).
      const menus = [...(cleared.menus ?? []).filter((m) => !pkg.menuIds.includes(m.menuId)), ...pkg.menuIds.filter((id) => catalog.presetMenus.some((m) => m.id === id)).map((menuId) => ({ menuId, qty: g }))]
      const items = [...(cleared.items ?? []).filter((i) => !pkg.items.some((x) => x.itemId === i.itemId)), ...pkg.items.map((x) => ({ itemId: x.itemId, qty: Math.ceil(x.qtyPerGuest * g - 1e-9) })).filter((x) => x.qty > 0)]
      const extras = [...(cleared.extras ?? []).filter((e) => !pkg.extraIds.includes(e.extraId)), ...pkg.extraIds.filter((id) => extrasFor(catalog, sel.spaceId).some((x) => x.id === id)).map((extraId) => ({ extraId, qty: 1 }))]
      return { state: { ...state, selection: { ...cleared, packageId: pkg.id, menus, items, extras } } }
    }

    case 'set_item': {
      const item = catalog.fnbItems.find((i) => i.id === action.itemId)
      if (!item) return err(state, 'Unknown item.', 'Непознат продукт.')
      const qty = Math.max(0, Math.floor(action.qty))
      return { state: { ...state, selection: { ...sel, items: upsert(sel.items, 'itemId', { itemId: item.id, qty }, qty > 0) } } }
    }

    case 'set_menu': {
      const menu = catalog.presetMenus.find((m) => m.id === action.menuId)
      if (!menu) return err(state, 'Unknown menu.', 'Непознато меню.')
      const qty = Math.max(0, Math.floor(action.qty))
      const dishIds = action.dishIds?.filter((id) => menu.courses.some((c) => c.dishes.some((d) => d.id === id)))
      return { state: { ...state, selection: { ...sel, menus: upsert(sel.menus, 'menuId', { menuId: menu.id, qty, dishIds }, qty > 0) } } }
    }

    case 'set_extra': {
      const extra = extrasFor(catalog, sel.spaceId).find((x) => x.id === action.extraId)
      if (!extra) return err(state, 'That extra is not available here.', 'Тази услуга не е налична тук.')
      const qty = Math.min(extra.maxQty, Math.max(0, Math.floor(action.qty)))
      const optionId = extra.options.some((o) => o.id === action.optionId) ? action.optionId : extra.options[0]?.id
      return { state: { ...state, selection: { ...sel, extras: upsert(sel.extras, 'extraId', { extraId: extra.id, qty, optionId }, qty > 0) } } }
    }

    case 'set_rooms': {
      const rooms = action.rooms.filter((r) => catalog.roomTypes.some((t) => t.id === r.roomTypeId) && r.rooms > 0 && r.nights > 0)
      return { state: { ...state, selection: { ...sel, rooms } } }
    }

    case 'set_overtime': {
      const space = catalog.spaces.find((s) => s.id === sel.spaceId)
      if (!space?.overtime) return err(state, 'Overtime is not offered here.', 'Удължаване не се предлага тук.')
      const hours = Math.min(space.overtime.maxHours, Math.max(0, Math.floor(action.hours)))
      return { state: { ...state, selection: { ...sel, overtimeHours: hours } } }
    }

    case 'goto': {
      if (action.step === 'submitted') return err(state, 'Use submit.', 'Използвайте „Изпрати“.')
      if (!stepApplies(catalog, state, action.step)) return err(state, 'That step is not available.', 'Тази стъпка не е налична.')
      const idx = STEPS.indexOf(action.step)
      for (const s of STEPS.slice(0, idx)) {
        if (stepApplies(catalog, state, s) && !stepComplete(state, s)) return err(state, 'Please complete the earlier steps first.', 'Моля, първо завършете предишните стъпки.')
      }
      return { state: enterStep(catalog, state, action.step) }
    }

    case 'continue': {
      if (!stepComplete(state, state.step)) return err(state, 'Please complete this step first.', 'Моля, първо завършете тази стъпка.')
      return { state: enterStep(catalog, state, nextStep(catalog, state)) }
    }
  }
}

/** The selection as the engine prices it: plus the event type from the brief and today's date. */
export function selectionOf(state: FlowState, today = new Date().toISOString().slice(0, 10)): Selection {
  return { ...state.selection, eventTypeId: state.brief?.eventTypeId, today: state.selection.today ?? today }
}

/** Price the current state; `blocking` = issues that prevent submitting. */
export function quote(catalog: Catalog, state: FlowState) {
  const offer = priceSelection(catalog, selectionOf(state))
  return { ...offer, blocking: offer.issues }
}

export function canSubmit(catalog: Catalog, state: FlowState): { ok: boolean; reasons: string[] } {
  const reasons: string[] = []
  for (const s of STEPS.slice(0, STEPS.indexOf('review'))) {
    if (stepApplies(catalog, state, s) && !stepComplete(state, s)) reasons.push(`incomplete:${s}`)
  }
  const q = quote(catalog, state)
  for (const i of q.blocking) reasons.push(`${i.code}:${i.ref ?? ''}`)
  if (q.lines.length === 0) reasons.push('empty')
  return { ok: reasons.length === 0, reasons }
}

// ─────────────────────────────── Client links ───────────────────────────────

const day = (d: string, locale: Locale) => {
  const t = Date.parse(`${d}T12:00:00Z`)
  return Number.isFinite(t) ? new Date(t).toLocaleDateString(locale === 'bg' ? 'bg-BG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' }) : d
}

/**
 * The opening line of a link the team sent: who invited the client, to do what, for which event.
 * Undefined for the venue's public page and for links that plan the whole event without a sender.
 */
export function linkGreeting(catalog: Catalog, state: FlowState): Localized | undefined {
  const o = state.linkOptions
  if (!o?.invitedBy && !o?.purpose?.length && !o?.parentInquiryId) return undefined
  const venue = catalog.tenant.name
  const who = { en: o.invitedBy ? `${o.invitedBy} from ${venue}` : venue, bg: o.invitedBy ? `${o.invitedBy} от ${venue}` : venue }
  const tasks: Record<string, [string, string]> = {
    hall: ['choose the hall and its setup', 'изберете залата и подредбата'],
    fnb: ['choose the food and drinks', 'изберете храната и напитките'],
    services: ['choose services and equipment', 'изберете услуги и техника'],
    rooms: ['pick rooms', 'изберете стаи'],
  }
  const parts = (o.purpose?.length ? o.purpose : []).filter((p) => p in tasks)
  const join = (xs: string[], and: string) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}` : xs[0])
  const task = parts.length ? { en: join(parts.map((p) => tasks[p][0]), 'and'), bg: join(parts.map((p) => tasks[p][1]), 'и') } : { en: 'plan your event', bg: 'планирате събитието си' }
  const sel = state.selection
  const space = catalog.spaces.find((s) => s.id === sel.spaceId)
  const roomsOnly = parts.length === 1 && parts[0] === 'rooms'
  const facts = (l: Locale) => {
    const bits: string[] = []
    if (sel.date) bits.push(roomsOnly && o.nights ? `${l === 'bg' ? 'от' : 'from'} ${day(sel.date, l)}, ${o.nights} ${l === 'bg' ? (o.nights === 1 ? 'нощувка' : 'нощувки') : o.nights === 1 ? 'night' : 'nights'}` : `${l === 'bg' ? 'на' : 'on'} ${day(sel.date, l)}`)
    if (sel.guests && !roomsOnly) bits.push(`${sel.guests} ${l === 'bg' ? 'гости' : 'guests'}`)
    if (space && !parts.includes('hall') && !roomsOnly) bits.push(tx(space.name, l))
    if (roomsOnly) return ` ${l === 'bg' ? 'за престоя ви' : 'for your stay'}${bits.length ? ` ${bits.join(', ')}` : ''}`
    return bits.length ? ` ${l === 'bg' ? 'за събитието ви' : 'for your event'} ${bits.join(', ')}` : ''
  }
  return {
    en: `${who.en} invited you to ${task.en}${facts('en')}.`,
    bg: `${who.bg} ви кани да ${task.bg}${facts('bg')}.`,
  }
}

/**
 * A team link whose details (name, email, date, guests) are already filled in skips the details
 * form and starts at the first thing the client actually chooses.
 */
export function startAtTask(catalog: Catalog, state: FlowState): FlowState {
  if (!state.scope || state.step !== 'basics' || !stepComplete(state, 'basics')) return state
  const to = nextStep(catalog, state, 'basics')
  const r = reduce(catalog, state, { type: 'goto', step: to })
  return r.error ? state : r.state
}

/**
 * A link that adds to an existing event: the parts the client chose replace those parts of that
 * event's selection; everything else (hall, date, other choices) stays as it was.
 */
export function mergeIntoEvent(parent: FlowState['selection'], child: FlowState['selection'], purpose?: string[]): FlowState['selection'] {
  if (!purpose?.length) return { ...parent, ...child }
  const out = { ...parent }
  if (purpose.includes('hall')) Object.assign(out, { spaceId: child.spaceId, setupStyleId: child.setupStyleId })
  if (purpose.includes('fnb')) Object.assign(out, { items: child.items, menus: child.menus, packageId: child.packageId })
  if (purpose.includes('services')) Object.assign(out, { extras: child.extras, overtimeHours: child.overtimeHours })
  if (purpose.includes('rooms')) Object.assign(out, { rooms: child.rooms })
  return out
}
