/**
 * Who gets which team email, per venue (tenants.notifications). Each venue sets this in
 * Settings → Notifications; nothing here is global. Pure: the server resolves team emails.
 */
export const NOTICE_KINDS = ['new_request', 'client_response', 'change_request', 'function_sheet', 'ops_sheet'] as const
export type NoticeKind = (typeof NOTICE_KINDS)[number]

export interface NoticeRule {
  on: boolean
  /** The team member handling the request (inquiries.assigned_to). */
  handler: boolean
  /** Every team member. */
  everyone: boolean
  /** Chosen team members (user ids). */
  members: string[]
  /** Outside addresses: chef@, reception@, a shared inbox. */
  emails: string[]
}
export type Notices = Partial<Record<NoticeKind, Partial<NoticeRule>>>

export const NOTICE_INFO: Record<NoticeKind, { title: string; when: string; handler: boolean }> = {
  new_request: { title: 'New request', when: 'A client sends their request (with the offer).', handler: true },
  client_response: { title: 'Client accepted or asked for changes', when: 'A client accepts an offer or asks for changes in words.', handler: true },
  change_request: { title: 'Change request', when: 'A client asks to change a sent offer (with the proposed offer).', handler: true },
  function_sheet: { title: 'Function sheet (kitchen)', when: 'An event is confirmed, and again if it changes after that.', handler: false },
  ops_sheet: { title: 'Operations checklist', when: 'An event is confirmed, and again if it changes after that.', handler: false },
}

const clean = (xs: unknown): string[] => (Array.isArray(xs) ? [...new Set(xs.map((x) => String(x).trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))] : [])

/** The rule for one kind, with a venue's old email lists as the starting point. */
export function noticeRule(n: Notices | null | undefined, kind: NoticeKind, legacy: { notify?: string[]; kitchen?: string[]; ops?: string[] } = {}): NoticeRule {
  const base: NoticeRule =
    kind === 'new_request' ? { on: true, handler: true, everyone: true, members: [], emails: clean(legacy.notify) }
    : kind === 'client_response' || kind === 'change_request' ? { on: true, handler: true, everyone: false, members: [], emails: clean(legacy.notify) }
    : kind === 'function_sheet' ? { on: true, handler: false, everyone: false, members: [], emails: clean(legacy.kitchen) }
    : { on: true, handler: false, everyone: false, members: [], emails: clean(legacy.ops) }
  const s = n?.[kind]
  if (!s) return base
  return {
    on: s.on ?? base.on,
    handler: NOTICE_INFO[kind].handler && (s.handler ?? base.handler),
    everyone: s.everyone ?? base.everyone,
    members: Array.isArray(s.members) ? s.members.map(String) : base.members,
    emails: s.emails ? clean(s.emails) : base.emails,
  }
}

/**
 * The addresses for one email. A request nobody handles yet goes to the whole team, so a
 * "handler only" rule never drops a new client on the floor.
 */
export function recipientsFor(rule: NoticeRule, team: { userId: string; email?: string | null }[], handlerId?: string | null): string[] {
  if (!rule.on) return []
  const byId = new Map(team.map((m) => [m.userId, m.email?.toLowerCase() ?? '']))
  const out = new Set<string>(rule.emails)
  if (rule.everyone) team.forEach((m) => m.email && out.add(m.email.toLowerCase()))
  rule.members.forEach((id) => byId.get(id) && out.add(byId.get(id)!))
  if (rule.handler) {
    if (handlerId && byId.get(handlerId)) out.add(byId.get(handlerId)!)
    else if (!rule.everyone && !rule.members.length) team.forEach((m) => m.email && out.add(m.email.toLowerCase()))
  }
  return [...out].filter(Boolean)
}
