/**
 * The client-facing concierge: turns a client turn (a UI action or free text)
 * into validated state changes plus the assistant's words.
 *
 * Division of labour:
 *  - domain/flow.ts decides state and steps (deterministic, tested).
 *  - domain/pricing.ts decides money.
 *  - The LLM only (a) reads the brief, (b) maps free-text requests onto
 *    FlowActions, (c) writes warm, short copy. It never sees prices and any
 *    sentence it writes that mentions money is dropped.
 * Without an AI key everything still works with rule-based extraction and templates.
 */
import { catalogAt, siteOfSpace } from './domain/sites.ts'
import { aiEnabled, chatJson, stripMoney, type ChatMessage } from './ai.ts'
import { extractBriefHeuristic, reduce, type Brief, type FlowAction, type FlowState, type Step } from './domain/flow.ts'
import { L, tx } from './domain/i18n.ts'
import { guidanceFor } from './domain/rules.ts'
import { servesCategory } from './domain/pricing.ts'
import type { Catalog, Locale, Localized } from './domain/types.ts'

export interface TurnMessage {
  role: 'client' | 'assistant'
  content: string
  ui?: { step: Step; why?: Record<string, string> }
}

export interface TurnResult {
  state: FlowState
  messages: TurnMessage[]
  error?: Localized
}

const STEP_COPY: Record<Step, (c: Catalog, s: FlowState) => Localized> = {
  basics: (_c, s) =>
    s.brief
      ? L("Lovely. Just confirm a few details so I can check availability and prices.", 'Чудесно. Потвърдете няколко детайла, за да проверя наличност и цени.')
      : L("Let's start with a few details about you and your event.", 'Нека започнем с няколко детайла за вас и събитието.'),
  brief: (c, s) =>
    s.contact?.firstName
      ? L(`Hello ${s.contact.firstName}. Tell me about the event in your own words: what kind of event, how many people, food and drinks, anything that matters to you.`, `Здравейте, ${s.contact.firstName}. Разкажете ми за събитието със свои думи: какво събитие, колко души, храна и напитки, всичко важно за вас.`)
      : L(`Welcome to ${c.tenant.name}. I'm the events assistant. What would you like to organise?`, `Добре дошли в ${c.tenant.name}. Аз съм асистентът за събития. Какво бихте искали да организирате?`),
  space: (_c, s) =>
    s.candidates?.some((x) => x.fits)
      ? L(`Here are the spaces that suit ${s.selection.guests} guests on ${s.selection.date}. Choose the one you like.`, `Ето пространствата, подходящи за ${s.selection.guests} гости на ${s.selection.date}. Изберете това, което ви харесва.`)
      : L(`Nothing fits every detail exactly, so here are the closest options — you can adjust the time or guest count.`, `Нищо не отговаря точно на всички детайли, ето най-близките варианти — можете да промените часа или броя гости.`),
  setup: () => L('How would you like the room arranged?', 'Как да бъде подредена залата?'),
  fnb: (c, s) => {
    const picked = (s.selection.menus ?? []).map((m) => c.presetMenus.find((x) => x.id === m.menuId)).filter(Boolean)
    if (picked.length) {
      const names = picked.map((m) => tx(m!.name, s.locale)).join(', ')
      return L(`You mentioned food and drinks, so I've added ${names} for ${s.selection.guests} guests. Change or remove anything below, and see what else fits your event.`, `Споменахте храна и напитки, затова добавих ${names} за ${s.selection.guests} гости. Променете или премахнете каквото желаете по-долу и вижте какво още подхожда на събитието.`)
    }
    return L(`Now the food and drinks. Here's what suits ${s.selection.guests} guests; add what you'd like, or skip if you don't need catering.`, `Сега храната и напитките. Ето какво подхожда за ${s.selection.guests} гости; добавете каквото желаете или пропуснете, ако нямате нужда.`)
  },
  extras: () => L('Do you need any equipment or services? Here is what other events like yours usually add.', 'Нужно ли ви е оборудване или услуги? Ето какво обикновено добавят събития като вашето.'),
  rooms: (_c, s) =>
    s.linkOptions?.purpose?.length === 1 && s.linkOptions.purpose[0] === 'rooms'
      ? L('Choose your rooms below: how many of each, single or double use, and the number of nights.', 'Изберете стаите по-долу: колко от всеки вид, единично или двойно настаняване и броя нощувки.')
      : L('Will any of your guests stay overnight?', 'Ще има ли гости с нощувка?'),
  review: () => L("Here's your offer so far. Is there anything else you'd like to add? When it looks right, add a note for the team and send it.", 'Ето офертата ви досега. Искате ли да добавите още нещо? Когато всичко е наред, добавете бележка за екипа и я изпратете.'),
  submitted: () => L("Sent. You'll receive the offer by email, and the team will be in touch shortly.", 'Изпратено. Ще получите офертата по имейл, а екипът ще се свърже с вас скоро.'),
}

function catalogDigest(c: Catalog, locale: Locale) {
  const n = (x: Localized) => tx(x, locale)
  return {
    venue: c.tenant.name,
    eventTypes: c.eventTypes.map((e) => ({ id: e.id, name: n(e.name) })),
    setups: c.setupStyles.map((s) => ({ id: s.id, name: n(s.name), ...(s.description ? { description: n(s.description) } : {}) })),
    fnbCategories: c.fnbCategories.map((f) => ({ id: f.id, name: n(f.name) })),
    locations: c.locations.filter((l) => l.active).map((l) => ({ id: l.id, name: n(l.name), city: l.city })),
    spaces: c.spaces.filter((s) => s.active).map((s) => ({ id: s.id, name: n(s.name), capacity: s.capacity, locationId: s.locationId })),
  }
}

async function aiBrief(c: Catalog, s: FlowState, text: string): Promise<Brief | null> {
  if (!aiEnabled()) return null
  const msgs: ChatMessage[] = [
    {
      role: 'system',
      content:
        'You extract structured event requirements for a venue booking assistant. Use ONLY ids from the catalog. ' +
        'Return JSON: {"locationId": string|null, "eventTypeId": string|null, "setupStyleId": string|null, "fnbCategoryIds": string[], "wantsRooms": boolean, "notes": string|null, "guests": number|null, "date": "YYYY-MM-DD"|null, "startTime": "HH:MM"|null, "endTime": "HH:MM"|null}. ' +
        '"date" only when the brief names a specific day (resolve "next Friday" from "today"); null for vague periods like "next spring". "guests": the upper number of a range. ' +
        '"notes" = dietary needs, timing, special wishes worth passing to the team, in the client\'s language. Never invent ids.',
    },
    { role: 'user', content: JSON.stringify({ catalog: catalogDigest(c, s.locale), today: new Date().toISOString().slice(0, 10), current: { guests: s.selection.guests, startTime: s.selection.startTime, endTime: s.selection.endTime }, brief: text }) },
  ]
  const r = await chatJson<{ locationId?: string; eventTypeId?: string; setupStyleId?: string; fnbCategoryIds?: string[]; wantsRooms?: boolean; notes?: string; guests?: number; date?: string; startTime?: string; endTime?: string }>(msgs)
  if (!r) return null
  const facts = { guests: r.guests ?? undefined, date: r.date ?? undefined, startTime: r.startTime ?? undefined, endTime: r.endTime ?? undefined }
  return { text, locationId: r.locationId ?? undefined, eventTypeId: r.eventTypeId ?? undefined, setupStyleId: r.setupStyleId ?? undefined, fnbCategoryIds: r.fnbCategoryIds ?? [], wantsRooms: !!r.wantsRooms, notes: r.notes ?? undefined, facts }
}

async function aiSpaceCopy(c: Catalog, s: FlowState): Promise<{ intro?: string; why: Record<string, string> } | null> {
  if (!aiEnabled() || !s.candidates?.length) return null
  const lang = s.locale === 'bg' ? 'Bulgarian' : 'English'
  const r = await chatJson<{ intro?: string; why?: Record<string, string> }>([
    {
      role: 'system',
      content:
        `You are the warm, concise event concierge of ${c.tenant.name}. Write in ${lang}. ` +
        'Given the client brief and candidate spaces with factual reasons/problems, return JSON {"intro": one sentence, "why": {spaceId: one line, max 16 words, why it suits THIS brief}}. ' +
        'Use only the facts given. Never mention prices, money or discounts.' + venueGuidance(c),
    },
    {
      role: 'user',
      content: JSON.stringify({
        brief: s.brief?.text,
        guests: s.selection.guests,
        candidates: s.candidates.map((x) => {
          const sp = c.spaces.find((y) => y.id === x.spaceId)!
          return { spaceId: x.spaceId, name: tx(sp.name, s.locale), description: tx(sp.description, s.locale).slice(0, 400), reasons: x.reasons.map((r) => tx(r, s.locale)), problems: x.problems.map((p) => tx(p, s.locale)), fits: x.fits }
        }),
      }),
    },
  ])
  if (!r) return null
  const why: Record<string, string> = {}
  for (const [k, v] of Object.entries(r.why ?? {})) if (s.candidates.some((x) => x.spaceId === k) && typeof v === 'string') why[k] = stripMoney(v).slice(0, 160)
  return { intro: r.intro ? stripMoney(r.intro) : undefined, why }
}

/** The venue's own instructions for the concierge (Rules & memory → guidance). Never overrides prices or safety. */
function venueGuidance(c: Catalog): string {
  const g = guidanceFor(c).filter(Boolean).slice(0, 30)
  return g.length ? ` The venue's house rules for how you talk to clients (follow them unless they ask you to state prices): ${g.map((x) => `- ${x.slice(0, 300)}`).join(' ')}` : ''
}

const ALLOWED = new Set(['set_guests', 'set_date', 'set_time', 'choose_space', 'choose_setup', 'set_item', 'set_menu', 'set_extra', 'set_overtime', 'goto', 'continue'])

async function aiInterpret(c: Catalog, s: FlowState, message: string): Promise<{ reply?: string; actions: FlowAction[] } | null> {
  if (!aiEnabled()) return null
  const n = (x: Localized) => tx(x, s.locale)
  const space = c.spaces.find((x) => x.id === s.selection.spaceId)
  const lang = s.locale === 'bg' ? 'Bulgarian' : 'English'
  const r = await chatJson<{ reply?: string; actions?: FlowAction[] }>([
    {
      role: 'system',
      content:
        `You are the event concierge of ${c.tenant.name}, replying in ${lang}. The client is at step "${s.step}". ` +
        'Map the client message to actions from this list, using only ids from the catalog: ' +
        'set_guests{guests}, set_date{date YYYY-MM-DD}, set_time{startTime,endTime}, choose_space{spaceId}, choose_setup{setupStyleId}, ' +
        'set_item{itemId,qty}, set_menu{menuId,qty,dishIds?}, set_extra{extraId,qty,optionId?}, set_overtime{hours}, goto{step}, continue{}. ' +
        'If they ask a question, answer briefly from the catalog facts. Never state prices or totals (the screen shows them). ' +
        'Return JSON {"reply": short reply, "actions": [{"type": ..., ...}]}.' + venueGuidance(c),
    },
    {
      role: 'user',
      content: JSON.stringify({
        catalog: {
          ...catalogDigest(c, s.locale),
          items: c.fnbItems.filter((i) => !space || servesCategory(space, i.categoryId)).map((i) => ({ id: i.id, name: n(i.name), categoryId: i.categoryId })),
          menus: c.presetMenus.filter((m) => !space || servesCategory(space, m.categoryId)).map((m) => ({ id: m.id, name: n(m.name), categoryId: m.categoryId, dishes: m.courses.flatMap((co) => co.dishes.map((d) => ({ id: d.id, course: n(co.name), name: n(d.name) }))) })),
          extras: c.extras.filter((x) => !space || !x.spaceIds.length || x.spaceIds.includes(space.id)).map((x) => ({ id: x.id, name: n(x.name), options: x.options.map((o) => ({ id: o.id, name: n(o.name) })) })),
        },
        selection: s.selection,
        message,
      }),
    },
  ])
  if (!r) return null
  return { reply: r.reply ? stripMoney(r.reply) : undefined, actions: (r.actions ?? []).filter((a) => a && ALLOWED.has(a.type)) }
}

function heuristicActions(message: string): FlowAction[] {
  const m = message.match(/(\d{1,4})\s*(guests|people|pax|persons|гости|души|човека|участници)/i)
  return m ? [{ type: 'set_guests', guests: Number(m[1]) }] : []
}

function describeAction(c: Catalog, a: FlowAction, locale: Locale): string | null {
  const n = (x: Localized | undefined) => tx(x, locale)
  switch (a.type) {
    case 'choose_space':
      return n(c.spaces.find((s) => s.id === a.spaceId)?.name)
    case 'choose_setup':
      return n(c.setupStyles.find((s) => s.id === a.setupStyleId)?.name)
    case 'set_basics':
      return `${a.contact.firstName} ${a.contact.lastName} · ${a.date} · ${a.startTime}–${a.endTime} · ${a.guests}`
    default:
      return null
  }
}

async function stepMessage(c: Catalog, s: FlowState): Promise<TurnMessage> {
  let text = tx(STEP_COPY[s.step](c, s), s.locale)
  const ui: TurnMessage['ui'] = { step: s.step }
  if (s.step === 'space') {
    const copy = await aiSpaceCopy(c, s)
    if (copy?.intro) text = copy.intro
    if (copy?.why && Object.keys(copy.why).length) ui.why = copy.why
  }
  return { role: 'assistant', content: text, ui }
}

export async function runTurn(shared: Catalog, state: FlowState, input: { action?: FlowAction; message?: string }): Promise<TurnResult> {
  const messages: TurnMessage[] = []
  // The catalog as sold at the chosen hall's site (prices and items can differ per site).
  const at = (st: FlowState) => catalogAt(shared, siteOfSpace(shared, st.selection.spaceId))
  let s = state
  const before = s.step

  if (input.action) {
    const r = reduce(at(s), s, input.action)
    if (r.error) return { state: s, messages, error: r.error }
    const said = describeAction(at(s), input.action, s.locale)
    if (said) messages.push({ role: 'client', content: said })
    s = r.state
  } else if (input.message?.trim()) {
    const text = input.message.trim().slice(0, 4000)
    messages.push({ role: 'client', content: text })
    if (s.step === 'brief') {
      const brief = (await aiBrief(at(s), s, text)) ?? extractBriefHeuristic(at(s), text)
      const r = reduce(at(s), s, { type: 'set_brief', brief })
      if (r.error) return { state: s, messages, error: r.error }
      s = r.state
    } else if (s.step === 'basics') {
      return { state: s, messages: [], error: L('Please confirm your details first.', 'Моля, първо потвърдете данните си.') }
    } else {
      const ai = await aiInterpret(at(s), s, text)
      const actions = ai?.actions ?? heuristicActions(text)
      let changed = 0
      for (const a of actions) {
        const r = reduce(at(s), s, a)
        if (!r.error) {
          s = r.state
          changed++
        }
      }
      if (!changed && s.brief) s = { ...s, brief: { ...s.brief, notes: [s.brief.notes, text].filter(Boolean).join('\n') } }
      const reply =
        ai?.reply ||
        tx(changed ? L('Done — I updated your selection.', 'Готово — обнових избора ви.') : L("Noted — I've passed this on to the team with your request.", 'Записах — предадох това на екипа заедно със запитването ви.'), s.locale)
      messages.push({ role: 'assistant', content: reply })
    }
  }

  if (s.step !== before || (!input.action && !input.message)) messages.push(await stepMessage(at(s), s))
  return { state: s, messages }
}

export { STEP_COPY }
