/**
 * Links, offers and the sales pipeline: pure state rules shared by the server, the staff app
 * and the client pages. Dates are ISO strings; `now` is passed in so the rules are testable.
 */

export type InquiryStatus = 'draft' | 'in_progress' | 'submitted' | 'payment_pending' | 'confirmed' | 'declined' | 'expired'
export type OfferStatus = 'sent' | 'viewed' | 'accepted' | 'changes_requested' | 'superseded' | 'expired'

/** The fields of an inquiry row these rules read (snake_case, as stored). */
export interface LinkRow {
  status: InquiryStatus
  expires_at?: string | null
  revoked_at?: string | null
  archived_at?: string | null
  opened_at?: string | null
  submitted_at?: string | null
  accepted_at?: string | null
}

export interface OfferRow {
  status: OfferStatus
  expires_at?: string | null
  viewed_at?: string | null
}

export type LinkState = 'not_opened' | 'opened' | 'in_progress' | 'submitted' | 'accepted' | 'confirmed' | 'declined' | 'expired' | 'revoked' | 'archived'

/** What a link is doing right now, for the links list. Revoked and archived win over everything. */
export function linkState(i: LinkRow, now: string): LinkState {
  if (i.archived_at) return 'archived'
  if (i.revoked_at) return 'revoked'
  if (i.status === 'confirmed' || i.status === 'payment_pending') return 'confirmed'
  if (i.status === 'declined') return 'declined'
  if (i.accepted_at) return 'accepted'
  if (i.status === 'submitted') return 'submitted'
  if (i.status === 'expired' || linkExpired(i, now)) return 'expired'
  if (i.status === 'in_progress') return 'in_progress'
  return i.opened_at ? 'opened' : 'not_opened'
}

/** A link expires only while the client hasn't submitted yet. */
export function linkExpired(i: LinkRow, now: string): boolean {
  return !!i.expires_at && i.expires_at < now && (i.status === 'draft' || i.status === 'in_progress')
}

/** Can the client use this link now? Gives the reason when not. */
export function linkUsable(i: LinkRow, now: string): { ok: true } | { ok: false; reason: 'revoked' | 'expired' | 'archived' } {
  if (i.revoked_at) return { ok: false, reason: 'revoked' }
  if (i.archived_at && (i.status === 'draft' || i.status === 'in_progress')) return { ok: false, reason: 'archived' }
  if (linkExpired(i, now)) return { ok: false, reason: 'expired' }
  return { ok: true }
}

/** An offer's status as the client and staff should see it (expiry applies until it is answered). */
export function offerState(o: OfferRow, now: string): OfferStatus {
  if ((o.status === 'sent' || o.status === 'viewed') && o.expires_at && o.expires_at < now) return 'expired'
  return o.status
}

export const canRespond = (o: OfferRow, now: string) => ['sent', 'viewed'].includes(offerState(o, now))

export const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString()

// ─────────────────────────────── Pipeline ───────────────────────────────

export const STAGES = ['lead', 'offer_sent', 'changes', 'accepted', 'won', 'lost'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABEL: Record<Stage, string> = {
  lead: 'New',
  offer_sent: 'Offer sent',
  changes: 'Changes requested',
  accepted: 'Accepted by client',
  won: 'Confirmed',
  lost: 'Lost',
}

/** Where an inquiry sits in the sales pipeline, from its status and its latest offer. */
export function stageOf(i: LinkRow, latest: OfferRow | null | undefined, now: string): Stage {
  if (i.status === 'confirmed' || i.status === 'payment_pending') return 'won'
  if (i.status === 'declined' || i.status === 'expired' || i.revoked_at) return 'lost'
  if (i.accepted_at || latest?.status === 'accepted') return 'accepted'
  if (latest?.status === 'changes_requested') return 'changes'
  if (i.status === 'submitted') return latest && offerState(latest, now) === 'expired' ? 'lost' : 'offer_sent'
  if (linkExpired(i, now)) return 'lost'
  return 'lead'
}

/** Reasons offered when a deal is marked lost; staff can also type their own. */
export const LOST_REASONS = ['Price', 'Date not available', 'Chose another venue', 'Event cancelled', 'No response', 'Capacity', 'Other'] as const

export interface PipelineItem {
  stage: Stage
  valueGross: number
}

/** Count and value per stage. */
export function pipelineTotals(items: PipelineItem[]): Record<Stage, { count: number; value: number }> {
  const out = Object.fromEntries(STAGES.map((s) => [s, { count: 0, value: 0 }])) as Record<Stage, { count: number; value: number }>
  for (const it of items) {
    out[it.stage].count++
    out[it.stage].value += it.valueGross || 0
  }
  return out
}

/** Win rate among decided deals (won / (won + lost)); null when nothing is decided. */
export function winRate(t: Record<Stage, { count: number }>): number | null {
  const decided = t.won.count + t.lost.count
  return decided ? Math.round((t.won.count / decided) * 100) : null
}

// ─────────────────────────────── Contacts ───────────────────────────────

export const normEmail = (e?: string | null) => (e ?? '').trim().toLowerCase() || null
export const fullName = (c: { first_name?: string | null; last_name?: string | null; email?: string | null }) =>
  [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || c.email || 'Unnamed'
