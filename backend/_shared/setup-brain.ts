/**
 * Venue setup assistant. Reads what the venue already has (menu PDFs, photos of
 * printed cards, a website link, pasted price lists) and proposes a CatalogPatch.
 * The patch is validated by domain/catalog-patch.ts and only applied after staff approve.
 */
import { aiEnabled, chatJson, chatText, parseJsonLoose, type ChatMessage } from './ai.ts'
import { applyPatch, scopePatch, type CatalogPatch, type PatchResult } from './domain/catalog-patch.ts'
import { tx } from './domain/i18n.ts'
import { readSite, siteDigest } from './site-reader.ts'
import type { Catalog } from './domain/types.ts'

export interface SetupAttachment {
  kind: 'image' | 'pdf' | 'url' | 'text'
  /** data: URL or https URL for image/pdf; the URL for url; raw text for text. */
  value: string
  name?: string
}

export interface SetupTurn {
  reply: string
  questions: string[]
  patch: CatalogPatch | null
  preview: Pick<PatchResult, 'applied' | 'errors'> | null
}

function digest(c: Catalog) {
  const n = (x: Record<string, string | undefined>) => tx(x, c.tenant.defaultLocale)
  const p = (x?: { amount: number; includesVat: boolean; vatRate: number }) => (x ? `${(x.amount / 100).toFixed(2)} ${x.includesVat ? 'gross' : 'net'} ${x.vatRate}%` : null)
  return {
    venue: c.tenant.name,
    currency: c.tenant.currency,
    vat: c.tenant.vat,
    setupStyles: c.setupStyles.map((s) => ({ id: s.id, key: s.key, name: s.name, description: s.description })),
    eventTypes: c.eventTypes.map((e) => ({ id: e.id, name: e.name, fnbCategoryIds: e.fnbCategoryIds })),
    spaces: c.spaces.map((s) => ({ id: s.id, name: s.name, active: s.active, capacity: s.capacity, setups: s.setups.map((x) => `${x.setupStyleId}:${x.capacity}${x.minGuests ? ` min ${x.minGuests}` : ''}`), pricing: s.pricing.mode, fnbCategoryIds: s.fnbCategoryIds, eventTypeIds: s.eventTypeIds })),
    fnbCategories: c.fnbCategories.map((f) => ({
      id: f.id,
      name: f.name,
      presentation: f.presentation,
      countsTowardMinDrinkSpend: f.countsTowardMinDrinkSpend,
      items: c.fnbItems.filter((i) => i.categoryId === f.id).map((i) => ({ id: i.id, name: n(i.name), price: p(i.price) })),
      menus: c.presetMenus.filter((m) => m.categoryId === f.id).map((m) => ({ id: m.id, name: n(m.name), pricing: m.pricing, price: p(m.price) })),
    })),
    extras: c.extras.map((x) => ({ id: x.id, name: n(x.name), price: p(x.price), spaceIds: x.spaceIds, complimentaryInSpaceIds: x.complimentaryInSpaceIds})),
    fees: (c.fees ?? []).map((f) => ({ id: f.id, name: n(f.name), charge: f.charge, auto: f.auto, when: f.when, active: f.active })),
    rooms: c.roomTypes.map((r) => ({ id: r.id, name: n(r.name), single: p(r.priceSingle), double: p(r.priceDouble) })),
    locations: c.locations.map((l) => ({ id: l.id, name: n(l.name), city: l.city })),
    serviceCategories: c.serviceCategories.map((x) => ({ id: x.id, name: n(x.name), services: c.extras.filter((e) => e.categoryId === x.id).map((e) => e.id) })),
    packages: c.packages.map((x) => ({ id: x.id, name: n(x.name), pricing: x.pricing, price: p(x.price), spaceIds: x.spaceIds, menuIds: x.menuIds, extraIds: x.extraIds, includesSpaceRent: x.includesSpaceRent })),
    pricePeriods: c.rateSeasons.map((r) => ({ id: r.id, name: n(r.name), from: r.from, to: r.to, adjust: r.adjust, spaceIds: r.spaceIds })),
    closedDates: c.blackouts.map((b) => ({ id: b.id, from: b.from, to: b.to, spaceIds: b.spaceIds })),
  }
}

const SYSTEM = `You are the FormJoe setup assistant. You help a hotel or event venue build its event catalog from material they already have.
Return JSON: {"reply": string, "questions": string[], "patch": {"summary": {"en": string, "bg": string}, "ops": Op[]} | null}.
Op is one of:
 {"op":"upsert_category","value":{"id"?, "name":{"en","bg"}, "presentation":"per_item"|"preset_menu"|"build_your_own", "countsTowardMinDrinkSpend"?: bool, "minQtyPerItem"?: int}}
 {"op":"upsert_item","value":{"id"?, "categoryId", "name":{"en","bg"}, "description"?:{"en","bg"}, "price":{"eur":number,"vatIncluded":bool}, "unit":"piece"|"portion"|"person"|"bottle"|"pack", "portionQty"?: int (pieces in a portion or pack), "serving"?: "330ml", "dietary"?: ["vegetarian","vegan","gluten_free"]}}
 {"op":"upsert_menu","value":{"id"?, "categoryId", "name":{...}, "pricing":"per_person", "price":{"eur":number,"vatIncluded":bool}, "minPeople"?: int, "courses"?: [{"name":{...},"dishes":[{"name":{...},"price"?:{"eur":..}}]}]}}
 A fixed set sold as one ("pack of 10 mini burgers", "platter for 6") is an upsert_item with unit "pack" and its contents in the description, NOT a menu. Menus are priced per person.
 {"op":"upsert_space","value":{"id"?, "locationId"?, "areaSqm"?: number, "features"?: [{"en","bg"}], "name":{...}, "description"?:{...}, "setups":[{"setupStyleId","capacity","minGuests"?: int,"note"?:{"en","bg"}}], "pricing":{"mode":"flat","rent":{"eur":..}} | {"mode":"hourly","hourly":{"eur":..},"minimumCharge"?:{"eur":..}}, "availability"?:[{"from":"HH:MM","to":"HH:MM"}], "fnbCategoryIds"?: [], "eventTypeIds"?: []}}
 {"op":"upsert_extra","value":{"id"?, "categoryId"?, "name":{...}, "description"?:{...}, "price":{"eur":..}, "unit":"unit"|"event"|"hour"|"person", "maxQty": int, "spaceIds"?: [], "complimentaryInSpaceIds"?: []}}
   Extras are services the client chooses. A charge the venue decides on (service fee, late-night fee, surcharge) is NOT an extra; use upsert_fee.
 {"op":"upsert_fee","value":{"id"?, "name":{...}, "description"?:{...}, "charge": {"kind":"percent","value":n,"of":"fnb"|"space"|"extras"|"rooms"|"all"} | {"kind":"fixed","price":{"eur":n,"vatIncluded":bool},"per":"event"|"guest"|"hour"|"hour_after"}, "auto": bool (true = added automatically when "when" matches), "when"?: {"spaceIds"?, "locationIds"?, "eventTypeIds"?, "weekdays"?, "dateFrom"?, "dateTo"?, "minGuests"?, "maxGuests"?, "endsAfter"?, "startsBefore"?}}}
   Only add a fee if the venue's material says it charges one.
 {"op":"upsert_service_category","value":{"id"?, "name":{...}, "description"?:{...}}}   (groups of services: AV, entertainment, decor, staffing… whatever the venue uses)
 {"op":"upsert_location","value":{"id"?, "name":{...}, "address"?, "city"?, "country"?}}   (a site of the business; spaces point to it with "locationId")
 {"op":"upsert_package","value":{"id"?, "name":{...}, "description"?:{...}, "pricing":"per_person"|"flat", "price":{"eur":..}, "minGuests"?, "maxGuests"?, "spaceIds":[], "includesSpaceRent": bool, "waivesMinDrinkSpend": bool, "menuIds":[], "items":[{"itemId","qtyPerGuest"}], "extraIds":[]}}
 {"op":"upsert_rate_season","value":{"id"?, "name":{...}, "from":"YYYY-MM-DD", "to":"YYYY-MM-DD", "weekdays"?:[0-6, 0=Sunday], "spaceIds"?: [], "adjust":{"kind":"percent","value":20} | {"kind":"fixed","rent":{"eur":..}}}}   (dated hall-hire prices)
 {"op":"upsert_blackout","value":{"id"?, "from":"YYYY-MM-DD", "to":"YYYY-MM-DD", "spaceIds"?: [], "reason"?:{...}}}   (closed dates; empty spaceIds = whole venue)
 {"op":"upsert_room","value":{"id"?, "name":{...}, "priceSingle":{"eur":..,"vatIncluded":bool}, "priceDouble":{...}, "breakfastPerPerson"?:{...}}}
 {"op":"upsert_event_type","value":{"id"?, "name":{...}, "fnbCategoryIds": []}}
 {"op":"upsert_setup_style","value":{"id"?, "key", "name":{...}, "description"?:{...}}}   (a room layout: theatre, banquet, cocktail… or the venue's own; create it before a space uses it, with an explicit id such as "setup_theater")
 {"op":"delete","entity":"category"|"item"|"menu"|"space"|"extra"|"room"|"event_type"|"setup_style"|"location"|"service_category"|"package"|"rate_season"|"blackout","id"}
Rules:
- Nothing is a preset: categories, setups and event types are whatever the venue says. Reuse existing ids to update; omit id to create. A new item may reference a category created earlier in the same patch only if you give that category an explicit id (e.g. "cat_beer").
- Always fill both "en" and "bg" names (translate faithfully; keep brand names).
- Prices exactly as written in the source. Menus in this market usually show gross prices (vatIncluded true) unless the source says otherwise.
- Ask in "questions" only about genuine ambiguities (e.g. per platter or per guest?) and leave those items out of the patch until answered.
- If the user only asks a question, answer in "reply" and return "patch": null.
- Photos from a website: put image URLs in a space's "images" (and a setup's "imageUrl") only when the page clearly shows that hall; use only URLs from the "Images found" list, never invent one.
- From a website, take only what the site actually states (names, capacities, sizes, prices). Leave out anything you would have to guess, and list it in "questions".
- A new fee read from a document is saved switched off ("active": false) so the venue decides when it applies.
- Keep "reply" short. Write "reply" and "questions" in the language of the user's own message, not the language of the documents.`

/** What the venue step can prefill from a website. */
export interface VenueFacts {
  name?: string
  venueType?: string
  address?: string
  city?: string
  country?: string
  phone?: string
  eventsEmail?: string
  eventTypes: string[]
  summary?: string
  images: string[]
  error?: string
}

const VENUE_TYPES = ['Hotel', 'Conference hall', 'Conference centre', 'Wedding hall', 'Wedding venue', 'Banquet hall', 'Reception hall / lobby', 'Restaurant', 'Rooftop / bar', 'Event venue', 'Other']
const COUNTRY_CODES = ['BG', 'RO', 'GR', 'NL', 'DE']

/** Read a venue's website and pull out the basics for the first setup step. Works without AI too. */
export async function venueFromWebsite(url: string): Promise<VenueFacts> {
  const site = await readSite(url)
  if (site.error) return { eventTypes: [], images: [], error: site.error }
  const first = site.pages[0]
  const guess: VenueFacts = {
    name: first?.title.split(/\s[|–—-]\s/)[0]?.trim() || undefined,
    phone: site.phones[0],
    eventsEmail: site.emails.find((e) => /event|sales|mice|banquet|info|office|reserv/.test(e)) ?? site.emails[0],
    eventTypes: [],
    images: site.images.slice(0, 12),
    summary: first?.description || undefined,
  }
  if (!aiEnabled()) return guess
  const r = await chatJson<Partial<VenueFacts>>(
    [
      {
        role: 'system',
        content:
          'Extract the basics of an event venue from its website. Return JSON {"name", "venueType": one of ' + JSON.stringify(VENUE_TYPES) +
          ', "address" (street and number only), "city", "country": ISO code (one of ' + JSON.stringify(COUNTRY_CODES) + ' or "XX"), "phone", "eventsEmail" (prefer an events/sales address), ' +
          '"eventTypes": English names of event types the venue says it hosts (e.g. Conference, Meeting, Wedding, Corporate party, Private party, Product launch, Dinner), ' +
          '"summary": one sentence describing the venue}. Use only what the site states; null when unknown.',
      },
      { role: 'user', content: siteDigest({ ...site, images: [] }, 25000) },
    ],
    { timeoutMs: 45000, temperature: 0 },
  )
  if (!r) return guess
  const clean = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
  return {
    name: clean(r.name) ?? guess.name,
    venueType: VENUE_TYPES.includes(r.venueType as string) ? (r.venueType as string) : undefined,
    address: clean(r.address),
    city: clean(r.city),
    country: COUNTRY_CODES.includes(r.country as string) ? (r.country as string) : undefined,
    phone: clean(r.phone) ?? guess.phone,
    eventsEmail: clean(r.eventsEmail) ?? guess.eventsEmail,
    eventTypes: Array.isArray(r.eventTypes) ? r.eventTypes.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 10) : [],
    summary: clean(r.summary) ?? guess.summary,
    images: guess.images,
  }
}

export async function setupTurn(c: Catalog, message: string, attachments: SetupAttachment[], history: { role: 'user' | 'assistant'; content: string }[]): Promise<SetupTurn> {
  if (!aiEnabled()) {
    return { reply: 'The setup assistant needs an AI key (LOVABLE_API_KEY or AI_API_KEY). You can still edit everything in the catalog editor.', questions: [], patch: null, preview: null }
  }
  const parts: Exclude<ChatMessage, { role: 'system' | 'assistant' }>['content'] = [{ type: 'text', text: JSON.stringify({ catalog: digest(c), request: message }) }]
  for (const a of attachments.slice(0, 6)) {
    if (a.kind === 'image' || a.kind === 'pdf') parts.push({ type: 'image_url', image_url: { url: a.value } })
    else if (a.kind === 'text') parts.push({ type: 'text', text: `Attached ${a.name ?? 'text'}:\n${a.value.slice(0, 30000)}` })
    else if (a.kind === 'url') parts.push({ type: 'text', text: `Website ${a.value} (this page and related pages of the same site):\n${siteDigest(await readSite(a.value))}` })
  }
  const msgs: ChatMessage[] = [{ role: 'system', content: SYSTEM }, ...history.slice(-8).map((h) => ({ role: h.role, content: h.content }) as ChatMessage), { role: 'user', content: parts }]
  const raw = await chatText(msgs, { timeoutMs: 90000, temperature: 0.1 })
  if ('error' in raw) return { reply: `I couldn't work through that. ${raw.error}`, questions: [], patch: null, preview: null }
  const r = parseJsonLoose<{ reply?: string; questions?: string[]; patch?: CatalogPatch | null }>(raw.text)
  if (!r) return { reply: "I couldn't make sense of that. Try again, or upload fewer files at once.", questions: [], patch: null, preview: null }
  const patch = r.patch && Array.isArray(r.patch.ops) && r.patch.ops.length ? r.patch : null
  const scoped = patch ? scopePatch(c, patch) : null
  const preview = scoped ? applyPatch(c, scoped) : null
  return { reply: r.reply ?? '', questions: (r.questions ?? []).slice(0, 8), patch: scoped, preview: preview ? { applied: preview.applied, errors: preview.errors } : null }
}

const READER = `You read one document a hotel or event venue uploaded (a price list, past offer, brochure, menu or photo of a hall).
Transcribe everything useful for building its event catalog as plain text: halls and spaces (names, sizes in m², capacities per setup, features, availability), prices and what they include and whether VAT is included, menus and dishes with prices, services and equipment, packages, room rates, fees and conditions, terms.
Keep the original wording, numbers and language. Leave out client names, personal details and anything not about the venue's offer.
Return JSON {"text": string}. If nothing useful is visible, return {"text": ""}.`

/**
 * Read one uploaded file (as up to 4 page images) into plain text. Files are read one at a
 * time so a large upload never exceeds request limits, and each gets its own clear result.
 */
export async function readUpload(name: string, images: string[]): Promise<{ text: string } | { error: string }> {
  if (!aiEnabled()) return { error: 'Reading photos and scans needs an AI key. Text PDFs still work.' }
  const parts: Exclude<ChatMessage, { role: 'system' | 'assistant' }>['content'] = [{ type: 'text', text: `File: ${name}` }]
  for (const url of images.slice(0, 4)) parts.push({ type: 'image_url', image_url: { url } })
  const r = await chatText([{ role: 'system', content: READER }, { role: 'user', content: parts }], { timeoutMs: 60000, temperature: 0 })
  if ('error' in r) return r
  const j = parseJsonLoose<{ text?: string }>(r.text)
  const text = (j?.text ?? '').trim()
  return text ? { text: text.slice(0, 30000) } : { error: 'Nothing readable about your venue was found in this file.' }
}

const EXTRACT = `You get part of a document a hotel or event venue uploaded (a price list, past offer, brochure or menu).
Copy out ONLY what concerns: {focus}.
Keep the original wording, language, names, numbers, prices and VAT notes exactly. Keep the structure (headings, lists, which price belongs to what). Leave out everything else, and leave out client names and personal details.
Return JSON {"text": string}; {"text": ""} if this part has nothing about it.`

/**
 * Pick out of one file only the part one onboarding step needs (halls, food, services or terms).
 * Long files are cut into pieces read side by side, so even a 60-page offer takes about one AI call,
 * and the proposal that follows works from a short text.
 */
export async function extractFor(name: string, text: string, focus: string): Promise<{ text: string } | { error: string }> {
  if (!aiEnabled()) return { error: 'Reading files needs an AI key.' }
  const SIZE = 24000
  const pieces: string[] = []
  for (let i = 0; i < text.length && pieces.length < 8; i += SIZE) pieces.push(text.slice(i, i + SIZE))
  const results = await Promise.all(
    pieces.map((piece, i) =>
      chatText(
        [
          { role: 'system', content: EXTRACT.replace('{focus}', focus) },
          { role: 'user', content: `File: ${name}${pieces.length > 1 ? ` (part ${i + 1} of ${pieces.length})` : ''}\n\n${piece}` },
        ],
        { timeoutMs: 75000, temperature: 0 },
      ),
    ),
  )
  const failed = results.find((r): r is { error: string } => 'error' in r)
  const ok = results.filter((r): r is { text: string } => 'text' in r).map((r) => (parseJsonLoose<{ text?: string }>(r.text)?.text ?? '').trim()).filter(Boolean)
  if (!ok.length && failed) return failed
  return { text: ok.join('\n\n').slice(0, 30000) }
}
