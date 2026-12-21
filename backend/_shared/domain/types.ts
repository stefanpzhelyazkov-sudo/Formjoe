/**
 * FormJoe domain model — the single source of truth for catalog and offer shapes.
 *
 * Rules (enforced across the codebase):
 *  - Money is ALWAYS integer minor units (cents). Never floats.
 *  - Every price carries its VAT rate and whether the entered figure is gross or net.
 *  - Every client-facing string is Localized (one entry per tenant locale).
 *  - This folder is pure TypeScript: no React, no Node, no Deno APIs, so it runs
 *    in the browser, in Vitest and in Supabase edge functions unchanged.
 */

export type Locale = 'en' | 'bg'
export const LOCALES: readonly Locale[] = ['en', 'bg'] as const

/** A string in every supported locale. Missing locales fall back to the tenant default. */
export type Localized = Partial<Record<Locale, string>>

export type Cents = number

export interface Price {
  amount: Cents
  /** VAT rate in percent, e.g. 20 or 9 (Bulgarian standard / reduced). */
  vatRate: number
  /** true = `amount` already includes VAT (gross); false = net. */
  includesVat: boolean
}

export type Id = string

// ─────────────────────────────── Tenant ───────────────────────────────

export interface Tenant {
  id: Id
  slug: string // public link: formjoe.com/{slug}
  name: string
  /** Days the date is held for the client after they send a request (shown to them). */
  dateHoldDays?: number
  /** How quickly the team answers, in hours (shown to the client after sending). */
  responseHours?: number
  currency: string // ISO 4217, e.g. EUR
  locales: Locale[]
  defaultLocale: Locale
  timezone: string // IANA, e.g. Europe/Sofia — weekday pricing is evaluated here
  /** VAT policy in percent. Bulgaria: standard 20, accommodation 9 (breakfast is standard). */
  vat: { standard: number; accommodation: number }
  /** Legal entity issuing offers: printed on offers and sheets. */
  legal?: { legalName?: string; companyId?: string; vatNumber?: string; address?: string; representative?: string }
  branding: {
    logoUrl?: string
    accentColor?: string
    heroImageUrl?: string
  }
}

// ─────────────────────────────── Locations ───────────────────────────────

/**
 * A physical site of the business (a hotel, a venue, a restaurant). A tenant with one
 * site may have zero or one location; spaces without a location belong to the business.
 */
export interface Location {
  id: Id
  tenantId: Id
  name: Localized
  description: Localized
  address?: string
  city?: string
  country?: string
  /** Defaults to the tenant timezone. */
  timezone?: string
  images: string[]
  sort: number
  active: boolean
}

// ─────────────────────────────── Spaces (halls) ───────────────────────────────

export interface SetupStyle {
  id: Id
  key: string // stable slug: theater, cocktail, u_shape, cabaret...
  name: Localized
  /** What the layout looks like, shown to clients: "Rows of chairs facing a stage". */
  description?: Localized
}

export interface SpaceSetup {
  setupStyleId: Id
  capacity: number
  imageUrl?: string
  /** Fewest guests this hall takes in this setup (e.g. a banquet from 40). */
  minGuests?: number
  /** Shown to the client and on the team sheets: "stage and two microphones included". */
  note?: Localized
}

export interface TimeWindow {
  from: string // "HH:MM"
  to: string // "HH:MM"; "00:00" means midnight (end of day)
}

export interface HourDiscountTier {
  minHours: number
  percentOff: number // 0–100
}

/** Weekday 0=Sunday … 6=Saturday, in the tenant timezone. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export interface WeekdayRule {
  rent?: Price
  minDrinkSpend?: Price
}

export type SpacePricing =
  | { mode: 'flat'; rent: Price }
  | {
      mode: 'hourly'
      hourly: Price
      /** Floor: the rent is never below this (implies a minimum number of hours). */
      minimumCharge?: Price
      discountTiers: HourDiscountTier[]
    }

export interface Space {
  id: Id
  tenantId: Id
  /** Location (site) this space is in; undefined = the business itself. */
  locationId?: Id
  /** Floor area in square metres. */
  areaSqm?: number
  /** Features shown to the client: natural light, projector, stage… */
  features: Localized[]
  floorPlanUrl?: string
  name: Localized
  description: Localized
  /** Max people in the most generous setup. */
  capacity: number
  images: string[]
  setups: SpaceSetup[]
  eventTypeIds: Id[]
  fnbCategoryIds: Id[]
  availability: TimeWindow[]
  overtime?: { feePerHour: Price; maxHours: number }
  pricing: SpacePricing
  /** Per-weekday overrides of rent and minimum beverage spend. Min spend is charged as a shortfall top-up only. */
  weekdayRules?: Partial<Record<Weekday, WeekdayRule>>
  /** Default minimum beverage spend if no weekday rule applies. */
  minDrinkSpend?: Price
  /** Other spaces that can be added on to this one (e.g. a terrace), with an optional add-on price. */
  addOnSpaces: { spaceId: Id; price?: Price }[]
  exclusivity: 'exclusive' | 'shared' | 'unspecified'
  tags: string[]
  sort: number
  active: boolean
}

// ─────────────────────────────── Event types ───────────────────────────────

export interface EventType {
  id: Id
  tenantId: Id
  name: Localized
  icon?: string
  fnbCategoryIds: Id[]
  policyId?: Id
}

// ─────────────────────────────── Food & beverage ───────────────────────────────

/**
 * How the client picks inside a category:
 *  - per_item: choose items and quantities (bites, pastries)
 *  - preset_menu: choose one fixed menu at a price per person
 *  - build_your_own: course-structured; everyone shares a base menu, dietary groups get alternates
 */
export type PresentationMode = 'per_item' | 'preset_menu' | 'build_your_own'

/** 'pack': a fixed set sold as one, e.g. "10 mini burgers"; portionQty = pieces in it. */
export type PriceUnit = 'piece' | 'person' | 'portion' | 'event' | 'hour' | 'bottle' | 'pack'

/**
 * Categories are entirely tenant-defined: names, number and order are data.
 * Nothing in the code knows about "lunch", "coffee break" or any other preset —
 * behaviour comes only from `presentation` and the flags below.
 */
export interface FnbCategory {
  id: Id
  tenantId: Id
  name: Localized
  description: Localized
  icon?: string
  /** Items here count toward a space's minimum beverage spend. */
  countsTowardMinDrinkSpend: boolean
  presentation: PresentationMode
  /** Minimum quantity for each selected item (per_item), e.g. 10 croissants. */
  minQtyPerItem?: number
  /** Minimum spend for the whole category, e.g. Lunch on the Go EUR 150. */
  minSpend?: Price
  /** Free-text shown for à-la-carte style categories. */
  note?: Localized
  sort: number
}

export interface FnbItem {
  id: Id
  categoryId: Id
  name: Localized
  description: Localized
  price: Price
  unit: PriceUnit
  /** Serving size shown to the client, e.g. "50ml", "400g". */
  serving?: string
  /** Pieces per portion (unit 'portion') or per pack (unit 'pack'). */
  portionQty?: number
  imageUrl?: string
  dietary: string[] // vegetarian, vegan, gluten_free...
  /** Course key for build_your_own categories (starter, main, dessert). */
  course?: string
  sort: number
}

export interface MenuDish {
  id: Id
  name: Localized
  dietary: string[]
  /** Set when dishes are priced individually (build-your-own course menus). */
  price?: Price
}

/**
 * A fixed menu inside a category, priced per person (coffee break, set lunch: price × guests).
 * 'per_pack' is legacy: packs are now items with unit 'pack' (see domain/packs.ts).
 */
export interface PresetMenu {
  id: Id
  categoryId: Id
  name: Localized
  description: Localized
  pricing: 'per_person' | 'per_pack'
  price: Price
  minPeople?: number
  courses: { id: Id; name: Localized; dishes: MenuDish[] }[]
  /** For packs: which items and how many of each are included. */
  includes: { itemId: Id; qty: number }[]
  promoLabel?: Localized
  imageUrl?: string
  sort: number
}

// ─────────────────────────────── Services (extras) ───────────────────────────────

/**
 * Tenant-defined groups of services beyond food & drinks: AV, entertainment, decor,
 * staffing, transport… Names, number and order are data, never presets.
 */
export interface ServiceCategory {
  id: Id
  tenantId: Id
  name: Localized
  description: Localized
  icon?: string
  sort: number
}

// ─────────────────────────────── Extras & rooms ───────────────────────────────

export interface ExtraOption {
  id: Id
  name: Localized
  description: Localized
  price: Price
}

export interface Extra {
  id: Id
  tenantId: Id
  /** Service category; undefined = shown under a general "Other services" group. */
  categoryId?: Id
  name: Localized
  description?: Localized
  imageUrl?: string
  price: Price
  unit: 'unit' | 'event' | 'hour' | 'person'
  maxQty: number
  options: ExtraOption[]
  /** Which spaces may offer it; empty = all. */
  spaceIds: Id[]
  /** Spaces where it's included free. */
  complimentaryInSpaceIds: Id[]
  sort: number
}

// ─────────────────────────────── Fees ───────────────────────────────

/** What a percentage fee is calculated on (net, before other fees). */
export type PercentBase = 'fnb' | 'space' | 'extras' | 'rooms' | 'all'

/**
 * A charge the venue decides on (a service fee, a late-night fee, a weekend surcharge, a
 * discount when negative). Clients never choose fees; they only see them as lines on the offer.
 * A venue may have none. `auto` fees are added whenever `when` matches the event (an empty
 * `when` = every event); the others are added by the team on a specific event. The team can
 * also waive an automatic fee on one event.
 */
export interface Fee {
  id: Id
  tenantId: Id
  name: Localized
  description?: Localized
  charge:
    | { kind: 'percent'; value: number; of: PercentBase; vatRate: number }
    | { kind: 'fixed'; price: Price; per: 'event' | 'guest' | 'hour' | 'hour_after' }
  auto: boolean
  when: RuleScope
  active: boolean
  sort: number
}

// ─────────────────────────────── Site overrides ───────────────────────────────

/** Catalog items that a site can re-price or hide. */
export type OverrideKind = 'fnb_item' | 'preset_menu' | 'extra' | 'package' | 'room'

/**
 * The catalog is shared by all sites of a business; a site can change one item's price or
 * hide it there. Items only one site sells are hidden at the others.
 */
export interface LocationOverride {
  id: Id
  tenantId: Id
  locationId: Id
  kind: OverrideKind
  itemId: Id
  /** Replaces the item's price at this site (for rooms: the single-use price). */
  price?: Price
  /** Rooms only: the double-use price at this site. */
  priceDouble?: Price
  hidden: boolean
}

export interface RoomType {
  id: Id
  tenantId: Id
  name: Localized
  amenities: Localized
  images: string[]
  /** Group rate per night. */
  priceSingle: Price
  priceDouble: Price
  /** Rack rate shown struck-through, optional. */
  rackSingle?: Price
  rackDouble?: Price
  breakfastPerPerson?: Price
  sort: number
}

// ─────────────────────────────── Packages ───────────────────────────────

/**
 * A bundle across categories sold at one price, e.g. a day-delegate package:
 * hall hire + two coffee breaks + lunch + projector, per person.
 * Included components still appear on the offer (at zero) so the kitchen and ops sheets
 * stay complete; only the package line carries money.
 */
export interface Package {
  id: Id
  tenantId: Id
  name: Localized
  description: Localized
  pricing: 'per_person' | 'flat'
  /** One price, one VAT rate (packages are sold at the standard rate unless set otherwise). */
  price: Price
  minGuests?: number
  maxGuests?: number
  /** Spaces it can be booked in; empty = all. */
  spaceIds: Id[]
  /** Hall hire for the booked space is included. */
  includesSpaceRent: boolean
  /** Waives the space's minimum beverage spend. */
  waivesMinDrinkSpend: boolean
  /** Per-person menus included (served to every guest). */
  menuIds: Id[]
  /** Items included, quantity per guest (e.g. 2 pastries per person). */
  items: { itemId: Id; qtyPerGuest: number }[]
  /** Services included, one each. */
  extraIds: Id[]
  imageUrl?: string
  sort: number
  active: boolean
}

// ─────────────────────────────── Rate calendar ───────────────────────────────

/**
 * A dated price rule for hall hire. Later in the list wins when several apply.
 *  - percent: rent × (1 + value/100); e.g. +20 for December, −15 for August.
 *  - fixed:   rent replaced by `rent` for the period.
 */
export interface RateSeason {
  id: Id
  tenantId: Id
  name: Localized
  from: string // YYYY-MM-DD inclusive
  to: string // YYYY-MM-DD inclusive
  /** Restrict to weekdays (0=Sunday); empty = every day. */
  weekdays: Weekday[]
  /** Spaces it applies to; empty = all. */
  spaceIds: Id[]
  adjust: { kind: 'percent'; value: number } | { kind: 'fixed'; rent: Price }
  sort: number
}

/** Dates a space cannot be booked (closures, renovations, buy-outs). */
export interface Blackout {
  id: Id
  tenantId: Id
  from: string // YYYY-MM-DD inclusive
  to: string // YYYY-MM-DD inclusive
  /** Spaces affected; empty = the whole business. */
  spaceIds: Id[]
  /** Shown to the client when set; otherwise "Not available on this date". */
  reason?: Localized
}

// ─────────────────────────────── Policies ───────────────────────────────

export interface Policy {
  id: Id
  tenantId: Id
  name: string
  /** Sanitised HTML / markdown body. */
  body: Localized
  eventTypeIds: Id[]
  /** Default deposit for offers under these terms (a deposit rule can override it). */
  depositPercent?: number
  /** Days after acceptance the deposit is due; empty or 0 = on acceptance. */
  depositDueDays?: number
  /** The balance is due this many days before the event; empty = not stated. */
  balanceDaysBefore?: number
  /** Where the wording came from, shown to staff. */
  source?: { kind: 'starter' | 'typed' | 'document'; name?: string; at?: string }
}

/** The deposit printed on an offer. */
export interface DepositTerms {
  percent: number
  /** Gross amount due as deposit, in cents. */
  amount: number
  /** Gross balance, in cents. */
  balance: number
  dueDays?: number
  balanceDaysBefore?: number
  /** The rule that set it, when it isn't the default from the terms. */
  ruleId?: Id
}

// ─────────────────────────────── Rules & memory ───────────────────────────────

/**
 * A venue rule, written by staff in their own words and structured by the AI.
 * Only `active` rules affect offers. The engine evaluates them deterministically;
 * the AI never decides whether a rule applies.
 */
export interface Rule {
  id: Id
  tenantId: Id
  /** Short name staff see in lists, e.g. "Late-night surcharge". */
  title: Localized
  /**
   * The rule in plain language. Clients see it for availability, requirements,
   * suggestions and terms; for guidance it is an internal instruction to the AI.
   */
  statement: Localized
  scope: RuleScope
  effect: RuleEffect
  status: 'draft' | 'active' | 'paused'
  /** Where it came from: the words staff typed or the document it was read from. */
  source?: { kind: 'typed' | 'document' | 'guided'; text?: string; name?: string }
  sort: number
}

/** When a rule applies. Empty lists and missing values mean "no restriction". */
export interface RuleScope {
  locationIds: Id[]
  spaceIds: Id[]
  eventTypeIds: Id[]
  weekdays: Weekday[]
  dateFrom?: string // YYYY-MM-DD inclusive
  dateTo?: string // YYYY-MM-DD inclusive
  minGuests?: number
  maxGuests?: number
  /** The event ends after this time ("23:00"; an end past midnight counts as later). */
  endsAfter?: string
  /** The event starts before this time ("08:00"). */
  startsBefore?: string
}

export type RuleEffect =
  // Pricing (charges and surcharges are Fees, not rules)
  | { type: 'min_spend'; target: 'fnb' | 'total'; amount: Price }
  // Availability (the booking can't be submitted)
  | { type: 'block' }
  | { type: 'lead_time'; days: number }
  | { type: 'latest_end'; time: string }
  // Requirements
  | { type: 'require_extra'; extraId: Id; perGuests?: number }
  | { type: 'require_fnb'; categoryId: Id }
  // Recommendations shown to the client
  | { type: 'suggest'; extraIds: Id[]; menuIds: Id[]; packageIds: Id[] }
  // Text
  | { type: 'terms' }
  /** A deposit that replaces the default from the terms when the scope matches. */
  | { type: 'deposit'; percent: number; dueDays?: number; balanceDaysBefore?: number }
  | { type: 'guidance' }

export type RuleKind = 'pricing' | 'availability' | 'requirement' | 'upsell' | 'terms' | 'guidance'

// ─────────────────────────────── Catalog bundle ───────────────────────────────

/** Everything the AI and the pricing engine need about one tenant. */
export interface Catalog {
  tenant: Tenant
  locations: Location[]
  spaces: Space[]
  setupStyles: SetupStyle[]
  eventTypes: EventType[]
  fnbCategories: FnbCategory[]
  fnbItems: FnbItem[]
  presetMenus: PresetMenu[]
  serviceCategories: ServiceCategory[]
  extras: Extra[]
  packages: Package[]
  roomTypes: RoomType[]
  policies: Policy[]
  rateSeasons: RateSeason[]
  blackouts: Blackout[]
  /** Active rules only for clients; staff also see drafts and paused rules. */
  rules: Rule[]
  /** Per-site price changes and hidden items on the shared catalog. */
  locationOverrides: LocationOverride[]
  /** Venue-side charges; empty for a venue that charges none. */
  fees: Fee[]
}
