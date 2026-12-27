/**
 * Two access levels on a venue's team. The server and the database enforce them; this only
 * decides what the screens show.
 *   Editor (owner + manager): everything, including the setup and inviting people.
 *   Sales: every inquiry, client, link and offer; the setup is read-only.
 */
export type Role = 'owner' | 'manager' | 'sales'
export const canEdit = (role?: Role | null) => role === 'owner' || role === 'manager'
export const levelOf = (role?: Role | null): 'editor' | 'sales' => (role === 'sales' ? 'sales' : 'editor')

export const LEVELS = {
  editor: { label: 'Editor', can: 'Everything: requests, clients and offers, plus the setup (halls, menus, prices, terms, rules, settings) and inviting people.' },
  sales: { label: 'Sales', can: 'Requests, clients, links and offers, and confirming events. Sees the catalog but can’t change the setup.' },
} as const

/** Pages only editors open. Sales who land on one are sent to Inquiries. */
export const EDITOR_PAGES = ['/app/setup', '/app/rules', '/app/settings', '/app/developers', '/app/billing', '/app/onboarding']
