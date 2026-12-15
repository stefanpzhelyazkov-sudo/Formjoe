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
  currency: string // ISO 4217, e.g. EUR
  locales: Locale[]
  defaultLocale: Locale
  timezone: string // IANA, e.g. Europe/Sofia — weekday pricing is evaluated here
  /** VAT policy in percent. Kitchen59 / Bulgaria: standard 20, accommodation 9 (breakfast is standard). */
  vat: { standard: number; accommodation: number }
  /** Legal entity issuing offers: printed on offers and sheets. */
  legal?: { legalName?: string; companyId?: string; vatNumber?: string; address?: string; representative?: string }
  branding: {
    logoUrl?: string
    accentColor?: string
    heroImageUrl?: string
  }
}

// ─────────────────────────────── Spaces (halls) ───────────────────────────────

export interface SetupStyle {
  id: Id
  key: string // stable slug: theater, cocktail, u_shape, cabaret...
  name: Localized
}

export interface SpaceSetup {
  setupStyleId: Id
  capacity: number
  imageUrl?: string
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
  /** Percent service fee applied to F&B turnover (e.g. 7). */
  serviceFeePercent?: number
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

export type PriceUnit = 'piece' | 'person' | 'portion' | 'event' | 'hour' | 'bottle'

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
  /** Pieces per portion when unit is 'portion'. */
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
 * A fixed menu or package inside a category:
 *  - per_person: coffee break, set lunch (price × guests)
 *  - per_pack: "Pack of 10 cocktail bites" (price × packs)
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
  name: Localized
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

// ─────────────────────────────── Policies ───────────────────────────────

export interface Policy {
  id: Id
  tenantId: Id
  name: string
  /** Sanitised HTML / markdown body. */
  body: Localized
  eventTypeIds: Id[]
  depositPercent?: number
}

// ─────────────────────────────── Catalog bundle ───────────────────────────────

/** Everything the AI and the pricing engine need about one tenant. */
export interface Catalog {
  tenant: Tenant
  spaces: Space[]
  setupStyles: SetupStyle[]
  eventTypes: EventType[]
  fnbCategories: FnbCategory[]
  fnbItems: FnbItem[]
  presetMenus: PresetMenu[]
  extras: Extra[]
  roomTypes: RoomType[]
  policies: Policy[]
}
