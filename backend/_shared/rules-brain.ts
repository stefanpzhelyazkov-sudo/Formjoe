/**
 * Rules & memory: turns what a venue writes, pastes or uploads (house rules, price lists,
 * contracts, past offers) into structured rule drafts. Nothing is saved as active here:
 * staff review every draft and approve it. The AI proposes; domain/rules.ts validates and
 * the pricing engine applies.
 */
import { aiEnabled, chatText, parseJsonLoose, type ChatMessage } from './ai.ts'
import { tx } from './domain/i18n.ts'
import { checkRules, normalizeRule, type RuleProblem } from './domain/rules.ts'
import type { Catalog, Fee, Rule } from './domain/types.ts'
import { feeInputFromRule, normalizeFee } from './domain/fees.ts'
import type { SetupAttachment } from './setup-brain.ts'

export interface RulesTurn {
  /** Short reply to staff, in their language. */
  reply: string
  drafts: Rule[]
  /** Charges and surcharges found in the text, saved as fees that are switched off until the team turns them on. */
  feeDrafts: Fee[]
  /** Sentences that could not become a rule, with the reason. */
  skipped: { text: string; reason: string }[]
  /** Things only staff can answer before a rule can be made. */
  questions: string[]
  /** Conflicts of the drafts with each other and with active rules. */
  problems: RuleProblem[]
  /** True when no AI was available and drafts are plain guidance notes. */
  fallback?: boolean
}

function digest(c: Catalog) {
  const n = (x: Record<string, string | undefined>) => tx(x, c.tenant.defaultLocale)
  return {
    venue: c.tenant.name,
    currency: c.tenant.currency,
    vat: c.tenant.vat,
    locations: (c.locations ?? []).map((l) => ({ id: l.id, name: n(l.name) })),
    spaces: c.spaces.map((s) => ({ id: s.id, name: n(s.name), locationId: s.locationId })),
    eventTypes: c.eventTypes.map((e) => ({ id: e.id, name: n(e.name) })),
    fnbCategories: c.fnbCategories.map((f) => ({ id: f.id, name: n(f.name) })),
    menus: c.presetMenus.map((m) => ({ id: m.id, name: n(m.name) })),
    services: c.extras.map((x) => ({ id: x.id, name: n(x.name) })),
    packages: (c.packages ?? []).map((p) => ({ id: p.id, name: n(p.name) })),
    existingRules: (c.rules ?? []).map((r) => ({ id: r.id, status: r.status, title: n(r.title), statement: n(r.statement), effect: r.effect.type })),
    existingFees: (c.fees ?? []).map((f) => ({ id: f.id, name: n(f.name), active: f.active })),
  }
}

const SYSTEM = `You help an event venue turn its house rules into precise, machine-checkable rules.
Read the venue's text and attachments. Split them into single rules. For each, return:
{"title": {"en","bg"} (max 6 words), "statement": {"en","bg"} (one clear sentence, as the client should read it; for guidance: an instruction to the booking assistant),
 "scope": {"spaceIds"?, "locationIds"?, "eventTypeIds"?, "weekdays"? (0=Sunday … 6=Saturday), "dateFrom"?, "dateTo"? (YYYY-MM-DD), "minGuests"?, "maxGuests"?, "endsAfter"?, "startsBefore"? ("HH:MM")},
 "effect": one of
   {"type":"surcharge","basis":"event"|"person"|"hour"|"hour_after","amount":{"eur":n,"vatIncluded":bool}}   (a fee the venue charges, e.g. a service fee or late-night fee; hour_after = per hour after scope.endsAfter)
   {"type":"percent","target":"space"|"fnb"|"total","value":n}   (a percentage fee or discount, e.g. "10% service fee on food", "+20% on Saturdays")
   {"type":"min_spend","target":"fnb"|"total","amount":{"eur":n,"vatIncluded":bool}}
   {"type":"block"}   (the booking is not possible when the scope matches; e.g. "no events under 30 guests on Saturdays" = block with weekdays [6], maxGuests 29)
   {"type":"lead_time","days":n}   (must be booked at least n days ahead)
   {"type":"latest_end","time":"HH:MM"}   (events must end by this time; after midnight is fine, e.g. "02:00")
   {"type":"require_extra","extraId","perGuests"?}   (a service from the catalog is mandatory; perGuests = one per N guests)
   {"type":"require_fnb","categoryId"}   (the client must choose something from this food & drinks category)
   {"type":"suggest","extraIds":[],"menuIds":[],"packageIds":[]}   (recommend to the client)
   {"type":"terms"}   (contract/offer terms: deposits, cancellation, payment, liability; printed on the offer)
   {"type":"guidance"}   (how the assistant should talk or what to point out; never shown as a price)}
Return JSON {"reply": short summary for staff in their language, "rules": [...], "skipped": [{"text","reason"}], "questions": [...]}.
Rules:
- Use ONLY ids from the catalog. If a rule needs a service, menu or category that does not exist, put it in "skipped" with the reason "add X to the catalog first".
- Amounts exactly as written. Venue prices in this market are usually gross (vatIncluded true) unless the text says "+ VAT".
- Don't duplicate an existing active rule; if the text changes one, still propose the new version and say so in "reply".
- If something is ambiguous (e.g. "late fee" with no amount or time), ask in "questions" and leave it out.
- Fill both "en" and "bg", translating faithfully.`

export async function rulesTurn(c: Catalog, text: string, attachments: SetupAttachment[], idFor: (i: number) => string): Promise<RulesTurn> {
  const source = (name?: string): Rule['source'] => (name ? { kind: 'document', name } : { kind: 'typed', text: text.slice(0, 2000) })
  const docName = attachments.find((a) => a.name)?.name
  if (!aiEnabled()) {
    // Without AI: keep every sentence as a guidance draft, so nothing staff wrote is lost.
    const sentences = text.split(/\n+|(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x.length > 3).slice(0, 30)
    const drafts = sentences.map((t, i) => ({ id: idFor(i), tenantId: c.tenant.id, title: { en: t.slice(0, 50) }, statement: { en: t }, scope: { locationIds: [], spaceIds: [], eventTypeIds: [], weekdays: [] }, effect: { type: 'guidance' as const }, status: 'draft' as const, source: source(), sort: (c.rules?.length ?? 0) + i }))
    return { feeDrafts: [], reply: 'Saved as notes for the assistant. Structured rules (prices, closures, requirements) need the AI to be switched on.', drafts, skipped: [], questions: [], problems: [], fallback: true }
  }
  const parts: Exclude<ChatMessage, { role: 'system' | 'assistant' }>['content'] = [{ type: 'text', text: JSON.stringify({ catalog: digest(c), venueText: text }) }]
  for (const a of attachments.slice(0, 6)) {
    if (a.kind === 'image' || a.kind === 'pdf') parts.push({ type: 'image_url', image_url: { url: a.value } })
    else if (a.kind === 'text') parts.push({ type: 'text', text: `Attached ${a.name ?? 'text'}:\n${a.value.slice(0, 30000)}` })
  }
  const raw = await chatText([{ role: 'system', content: SYSTEM }, { role: 'user', content: parts }], { timeoutMs: 90000, temperature: 0.1 })
  const r = 'text' in raw ? parseJsonLoose<{ reply?: string; rules?: unknown[]; skipped?: { text: string; reason: string }[]; questions?: string[] }>(raw.text) : null
  if (!r) return { reply: 'error' in raw ? `I couldn't work through that. ${raw.error}` : "I couldn't make sense of that. Try again, or upload fewer files at once.", drafts: [], feeDrafts: [], skipped: [], questions: [], problems: [] }
  const drafts: Rule[] = []
  const feeDrafts: Fee[] = []
  const skipped = [...(r.skipped ?? [])].filter((x) => x && typeof x.text === 'string').slice(0, 30)
  for (const [i, raw] of (r.rules ?? []).slice(0, 40).entries()) {
    const id = idFor(i)
    const out = normalizeRule(c, raw, { id, sort: (c.rules?.length ?? 0) + i, source: source(docName) })
    if ('rule' in out) drafts.push(out.rule)
    else if (out.isFee) {
      // Charges are fees: saved switched off, so nothing is charged until the team turns it on.
      const f = normalizeFee(c, feeInputFromRule(raw as never), { id: `fee_${id}`, sort: (c.fees?.length ?? 0) + feeDrafts.length, active: false })
      if ('fee' in f) feeDrafts.push(f.fee)
      else skipped.push({ text: tx(((raw as { statement?: Record<string, string> })?.statement ?? {}) as Record<string, string>, 'en') || '(unnamed fee)', reason: f.error })
    } else skipped.push({ text: tx(((raw as { statement?: Record<string, string> })?.statement ?? {}) as Record<string, string>, 'en') || '(unnamed rule)', reason: out.error })
  }
  // Check the drafts as if they were switched on, next to the venue's active rules.
  const asActive = drafts.map((d) => ({ ...d, status: 'active' as const }))
  const draftIds = new Set(drafts.map((d) => d.id))
  const problems = checkRules(c, [...(c.rules ?? []).filter((x) => x.status === 'active'), ...asActive]).filter((p) => draftIds.has(p.ruleId) || (p.otherId && draftIds.has(p.otherId)))
  return { reply: r.reply ?? '', drafts, feeDrafts, skipped, questions: (r.questions ?? []).slice(0, 8), problems }
}
