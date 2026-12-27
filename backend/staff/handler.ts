/**
 * Staff actions that need the server (AI, email, multi-row writes). Auth: Supabase JWT.
 *   POST /staff/account/close-unused   { early? } → { closed, invite? } (before launch: removes a login with no venue and no invite)
 *   POST /staff/setup/extract         { tenantId, name, text, focus } → { text } | { error } (one file, only one step's part)
 *   POST /staff/setup/read            { tenantId, name, images[] } → { text } | { error } (one uploaded file, nothing saved)
 *   POST /staff/setup/turn            { tenantId, message, attachments[] } → proposed patch (saved, not applied)
 *   POST /staff/setup/apply           { tenantId, messageId }  → apply an approved patch
 *   POST /staff/setup/dismiss         { tenantId, messageId }
 *   POST /staff/links                 { tenantId, contactId? | firstName, lastName, email, company?, label?, expiresInDays? (0 = never),
 *                                       date?, startTime?, endTime?, guests?, options?: {note, spaceIds, packageId}, scope?, locale?, send? }
 *   POST /staff/links/:id/{revoke|restore|archive|extend|send|duplicate}
 *   POST /staff/inquiries/:id/status  { action: confirm|decline|payment_pending|deposit_received|final_paid|reopen }
 *   POST /staff/inquiries/:id/send-link
 *   POST /staff/inquiries/:id/reissue  (after staff edits on a confirmed event)
 *   POST /staff/inquiries/:id/fees  { feeId, on } (add a fee to one event, or waive an automatic one)
 *   POST /staff/preview               { tenantId } → token for "test as a client"
 *   POST /staff/import/venue          { url } → venue basics read from a website (before a venue exists)
 *   POST /staff/rules/parse           { tenantId, text, attachments[] } → rule drafts (saved as drafts, never active)
 */
import { applyPatch, applyUndo, undoFor, withEdits, type CatalogPatch } from '../_shared/domain/catalog-patch.ts'
import { writeApplied } from '../_shared/catalog-writer.ts'
import { body, HttpError, json, segments, wrap } from '../_shared/http.ts'
import { extractFor, readUpload, setupTurn, venueFromWebsite, type SetupAttachment } from '../_shared/setup-brain.ts'
import { rulesTurn, termsFromFiles } from '../_shared/rules-brain.ts'
import { ruleToRow, feeToRow } from '../_shared/domain/db.ts'
import { activity, upsertContact } from '../_shared/crm-store.ts'
import { appUrl, db, latestOffer, loadCatalog, requireRole, requireUser } from '../_shared/store.ts'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>
import { approveChange, closeChange, docContext, proposedInquiry, reissueConfirmed, setEventFee, sendClientLink, setStatus } from '../_shared/workflows.ts'
import { renderOffer } from '../_shared/domain/documents.ts'
import { inviteEmail } from '../_shared/domain/emails.ts'
import { sendMail } from '../_shared/email.ts'

// Everyone on the team can do everything day to day; only the account owner manages the team itself.
/** Editors change the venue's setup (catalog, rules, terms, settings). Sales run inquiries and offers. */
const EDITORS = ['owner', 'manager']
const OWNER = ['owner']
const ALL = ['owner', 'manager', 'sales']

/** Emails an invite in the venue's language. `sent: false` when email isn't set up yet (no Resend key): the team copies the link instead. */
async function mailInvite(tenantId: string, inv: { id: string; email: string; token: string; role: string; expires_at?: string }, by: string): Promise<boolean> {
  const { data: t } = await db().from('tenants').select('name, default_locale').eq('id', tenantId).single()
  let invitedBy: string | null = null
  try {
    const { data } = await db().auth.admin.getUserById(by)
    const m = (data?.user?.user_metadata ?? {}) as Record<string, string>
    invitedBy = m.full_name || m.name || [m.first_name, m.last_name].filter(Boolean).join(' ') || null
  } catch { /* the email says "Your team" */ }
  const mail = inviteEmail(t?.default_locale === 'bg' ? 'bg' : 'en', {
    venue: t?.name ?? 'your venue', invitedBy, email: inv.email, role: inv.role === 'sales' ? 'sales' : 'editor',
    url: appUrl(`/app/onboarding?invite=${inv.token}`), expiresAt: inv.expires_at ?? new Date(Date.now() + 14 * 86_400_000).toISOString(),
  })
  const r = await sendMail({ to: [inv.email], subject: mail.subject, html: mail.html, idempotencyKey: `invite:${inv.id}:${inv.expires_at ?? ''}:${inv.role}` })
  return r.ok && !r.skipped
}

export const handler = wrap(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only.')
  const { userId } = await requireUser(req)
  const [a, b, c] = segments(req, 'staff')
  // deno-lint-ignore no-explicit-any
  const input = await body<Record<string, any>>(req)

  // Before launch: a login nobody invited (e.g. "Continue with Google" by a stranger) is removed again,
  // so the only accounts are the team's. Never touches anyone with a venue or a pending invite.
  if (a === 'account' && b === 'close-unused') {
    if (input.early === true) return json({ closed: false })
    // Read real rows (not a count) and stop at any doubt: an error never deletes.
    const { data: mem, error: e1 } = await db().from('tenant_members').select('user_id').eq('user_id', userId).limit(1)
    if (e1 || !Array.isArray(mem) || mem.length) return json({ closed: false })
    const { data: who } = await db().auth.admin.getUserById(userId)
    const email = who?.user?.email?.toLowerCase()
    if (!email) return json({ closed: false })
    const { data: inv, error: e2 } = await db().from('tenant_invites').select('id, token, expires_at').ilike('email', email).is('accepted_at', null).limit(1)
    if (e2 || !Array.isArray(inv)) return json({ closed: false })
    // Invited: never closed. Send them to their invite even if the link got lost on the way (e.g. Google sign-in).
    if (inv.length) return json({ closed: false, invite: !inv[0].expires_at || new Date(inv[0].expires_at) > new Date() ? inv[0].token : null })
    const { error } = await db().auth.admin.deleteUser(userId)
    if (error) throw new HttpError(500, 'Could not close the account.')
    return json({ closed: true })
  }

  if (a === 'import' && b === 'venue') {
    const url = String(input.url ?? '').trim().slice(0, 500)
    if (!url) throw new HttpError(400, 'Paste your website address.', 'empty')
    return json(await venueFromWebsite(url))
  }

  if (a === 'rules' && b === 'parse') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, EDITORS)
    const text = String(input.text ?? '').slice(0, 20000)
    const attachments = (Array.isArray(input.attachments) ? input.attachments : []).slice(0, 6) as SetupAttachment[]
    if (!text.trim() && !attachments.length) throw new HttpError(400, 'Write or upload your rules first.', 'empty')
    const catalog = await loadCatalog({ id: tenantId })
    const stamp = Date.now().toString(36)
    const turn = await rulesTurn(catalog, text, attachments, (i) => `rule_${stamp}_${i}`)
    if (turn.drafts.length) {
      const { error } = await db().from('rules').insert(turn.drafts.map((r) => ({ ...ruleToRow(r), created_by: userId })))
      if (error) throw new HttpError(500, error.message)
    }
    if (turn.feeDrafts.length) {
      const { error } = await db().from('fees').insert(turn.feeDrafts.map(feeToRow))
      if (error) throw new HttpError(500, error.message)
    }
    return json(turn)
  }

  // Draft the standard terms from the venue's files (not saved: staff check and edit first).
  if (a === 'rules' && b === 'terms') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, EDITORS)
    const attachments = (Array.isArray(input.attachments) ? input.attachments : []).slice(0, 6) as SetupAttachment[]
    if (!attachments.length) throw new HttpError(400, 'Upload a past offer or your T&Cs first.', 'empty')
    const r = await termsFromFiles(await loadCatalog({ id: tenantId }), attachments)
    if ('error' in r) throw new HttpError(502, r.error, 'ai_failed')
    return json(r)
  }

  // Reading one uploaded file is used by setup, onboarding and house rules, so any team member may do it.
  // Pick out of one file only what an onboarding step needs (nothing saved).
  if (a === 'setup' && b === 'extract') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, EDITORS)
    const text = String(input.text ?? '').slice(0, 200000)
    if (!text.trim()) throw new HttpError(400, 'Nothing to read.', 'no_text')
    return json(await extractFor(String(input.name ?? 'file').slice(0, 200), text, String(input.focus ?? 'the venue offer').slice(0, 400)))
  }

  if (a === 'setup' && b === 'read') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, EDITORS)
    const images = (Array.isArray(input.images) ? input.images : []).filter((x: unknown): x is string => typeof x === 'string' && x.startsWith('data:image/')).slice(0, 4)
    if (!images.length) throw new HttpError(400, 'No images to read.', 'no_images')
    return json(await readUpload(String(input.name ?? 'file').slice(0, 200), images))
  }

  if (a === 'setup') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, EDITORS)
    const catalog = await loadCatalog({ id: tenantId })

    if (b === 'turn') {
      const message = String(input.message ?? '').slice(0, 8000)
      const attachments = ((input.attachments ?? []) as SetupAttachment[]).slice(0, 6)
      // Dismissed exchanges are forgotten: Joe doesn't build on a suggestion that was thrown away.
      const { data: rows } = await db().from('setup_messages').select('role, content, patch_status').eq('tenant_id', tenantId).order('id', { ascending: false }).limit(16)
      const hist: { role: 'user' | 'assistant'; content: string }[] = []
      let skipUser = false
      for (const r of (rows ?? []) as { role: string; content: string; patch_status: string | null }[]) {
        if (r.role === 'assistant' && r.patch_status === 'dismissed') { skipUser = true; continue }
        if (r.role === 'user' && skipUser) { skipUser = false; continue }
        skipUser = false
        hist.push({ role: r.role as 'user' | 'assistant', content: r.content })
        if (hist.length === 8) break
      }
      await db().from('setup_messages').insert({ tenant_id: tenantId, user_id: userId, role: 'user', content: message, attachments: attachments.map((x) => ({ kind: x.kind, name: x.name ?? (x.kind === 'url' ? x.value : x.kind) })) })
      const turn = await setupTurn(catalog, message, attachments, hist.reverse())
      const { data: saved } = await db()
        .from('setup_messages')
        .insert({ tenant_id: tenantId, user_id: userId, role: 'assistant', content: [turn.reply, ...turn.questions.map((q) => `• ${q}`)].filter(Boolean).join('\n'), patch: turn.patch, patch_status: turn.patch ? 'proposed' : null })
        .select('id')
        .single()
      return json({ messageId: saved?.id, ...turn })
    }

    if (b === 'apply' || b === 'dismiss') {
      const { data: msg } = await db().from('setup_messages').select('*').eq('id', input.messageId).eq('tenant_id', tenantId).single()
      if (!msg?.patch || msg.patch_status !== 'proposed') throw new HttpError(409, 'Nothing to apply.', 'not_proposed')
      if (b === 'dismiss') {
        await db().from('setup_messages').update({ patch_status: 'dismissed' }).eq('id', msg.id)
        return json({ ok: true })
      }
      // Optionally apply only the ops staff kept ticked.
      const keep: number[] | undefined = input.keep
      const patch: CatalogPatch = keep ? { ...msg.patch, ops: (msg.patch as CatalogPatch).ops.filter((_, i) => keep.includes(i)) } : msg.patch
      // Items staff corrected in the editor before saving, by their index in the kept list.
      const edits = (Array.isArray(input.edits) ? input.edits : []) as { index: number; value: unknown }[]
      const result = withEdits(applyPatch(catalog, patch), edits)
      const undo = undoFor(catalog, result.applied)
      await writeApplied(result.catalog, result.applied)
      await db().from('setup_messages').update({ patch_status: 'applied', patch: { ...msg.patch, undo } }).eq('id', msg.id)
      return json({ applied: result.applied, errors: result.errors, undo })
    }

    // Put back what one applied import changed.
    if (b === 'undo') {
      const { data: msg } = await db().from('setup_messages').select('*').eq('id', input.messageId).eq('tenant_id', tenantId).single()
      const undo = (msg?.patch as CatalogPatch | null)?.undo
      if (!msg || msg.patch_status !== 'applied' || !undo || undo.undone) throw new HttpError(409, 'Nothing to undo.', 'not_applied')
      const r = applyUndo(catalog, undo)
      await writeApplied(r.catalog, r.applied)
      await db().from('setup_messages').update({ patch: { ...msg.patch, undo: { ...undo, undone: true } } }).eq('id', msg.id)
      return json({ undone: r.applied.length })
    }
  }

  if (a === 'preview') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, ALL)
    const { data } = await db().from('inquiries').insert({ tenant_id: tenantId, is_preview: true, source: 'public', created_by: userId }).select('token').single()
    const { data: t } = await db().from('tenants').select('slug').eq('id', tenantId).single()
    return json({ token: data!.token, url: appUrl(`/${t!.slug}/i/${data!.token}`) })
  }

  // ── Client links (each link is an inquiry with link settings) ──
  if (a === 'links' && !b) {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, ALL)
    const catalog = await loadCatalog({ id: tenantId })
    const { data: t } = await db().from('tenants').select('link_validity_days').eq('id', tenantId).single()
    // Client: an existing contact, or the details typed in (which become a contact).
    let contact: Row | null = null
    if (input.contactId) {
      const { data } = await db().from('contacts').select('*, companies(name)').eq('id', input.contactId).eq('tenant_id', tenantId).maybeSingle()
      contact = data
    }
    const first = contact?.first_name ?? input.firstName
    const last = contact?.last_name ?? input.lastName
    const email = contact?.email ?? input.email
    const company = contact?.companies?.name ?? input.company
    const crm = contact ? { contactId: contact.id, companyId: contact.company_id } : email ? await upsertContact(tenantId, { firstName: first, lastName: last, email, phone: input.phone, company, ownerId: userId }) : { contactId: null, companyId: null }
    const days = input.expiresInDays === 0 ? null : Number(input.expiresInDays ?? t?.link_validity_days ?? 30)
    const opts = input.options ?? {}
    // What the client may choose on this link. Everything ticked (or nothing said) = the whole event.
    const PARTS: Record<string, string[]> = { hall: ['space', 'setup'], fnb: ['fnb'], services: ['extras'], rooms: ['rooms'] }
    const purpose = (Array.isArray(input.purpose) ? input.purpose : []).filter((p: string) => p in PARTS) as string[]
    const whole = !purpose.length || Object.keys(PARTS).every((p) => purpose.includes(p))
    const scope = whole ? (input.scope?.length ? input.scope : null) : ['basics', ...purpose.flatMap((p) => PARTS[p]), 'review']
    // Adding to an event the client already has: start from that event's details.
    let parent: Row | null = null
    if (input.parentInquiryId) {
      const { data } = await db().from('inquiries').select('*').eq('id', input.parentInquiryId).eq('tenant_id', tenantId).maybeSingle()
      parent = data
      if (!parent) throw new HttpError(404, 'That event was not found.', 'not_found')
    }
    // The staff member's first name, for the client's greeting ("Maria from Kitchen59 invited you…").
    let invitedBy = ''
    try {
      const { data: who } = await db().auth.admin.getUserById(userId)
      const meta = (who?.user?.user_metadata ?? {}) as Record<string, string>
      const raw = meta.full_name || meta.name || meta.first_name || ''
      invitedBy = raw.split(' ')[0] || ''
    } catch {
      /* no name: the greeting names the venue only */
    }
    const spaceId = parent?.selection?.spaceId ?? input.spaceId ?? (opts.spaceIds?.length === 1 ? opts.spaceIds[0] : undefined)
    const { data: inq, error } = await db()
      .from('inquiries')
      .insert({
        tenant_id: tenantId,
        source: 'link',
        created_by: userId,
        assigned_to: input.assignedTo ?? userId,
        first_name: first,
        last_name: last,
        email,
        phone: contact?.phone ?? input.phone,
        company,
        contact_id: crm.contactId,
        company_id: crm.companyId,
        label: input.label?.slice(0, 120) || null,
        event_date: input.date || parent?.event_date || null,
        start_time: input.startTime || parent?.start_time || null,
        end_time: input.endTime || parent?.end_time || null,
        guests: input.guests || parent?.guests || null,
        locale: input.locale ?? parent?.locale ?? catalog.tenant.defaultLocale,
        scope,
        selection: spaceId ? { spaceId, ...(parent?.selection?.setupStyleId ? { setupStyleId: parent.selection.setupStyleId } : {}) } : {},
        link_options: {
          note: opts.note?.slice(0, 1000) || undefined,
          spaceIds: opts.spaceIds?.length ? opts.spaceIds : undefined,
          packageId: opts.packageId || undefined,
          purpose: whole ? undefined : purpose,
          parentInquiryId: parent?.id,
          invitedBy: invitedBy || undefined,
          nights: Number(input.nights) > 0 ? Math.min(60, Math.round(Number(input.nights))) : undefined,
        },
        expires_at: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
      })
      .select('*')
      .single()
    if (error) throw new HttpError(400, error.message, 'bad_input')
    await activity({ tenantId, inquiryId: inq.id, contactId: inq.contact_id, kind: 'link_created', body: `Link created${inq.label ? `: ${inq.label}` : ''}`, createdBy: userId })
    const url = input.send && email ? await sendClientLink(inq, catalog) : appUrl(`/${catalog.tenant.slug}/i/${inq.token}`)
    return json({ id: inq.id, token: inq.token, url }, 201)
  }

  if (a === 'links' && b && c) {
    const { data: inq } = await db().from('inquiries').select('*').eq('id', b).single()
    if (!inq) throw new HttpError(404, 'Not found.')
    const role = await requireRole(userId, inq.tenant_id, ALL)
    const now = new Date().toISOString()
    const catalog = await loadCatalog({ id: inq.tenant_id })
    const url = (row: Row) => appUrl(`/${catalog.tenant.slug}/i/${row.token}`)
    switch (c) {
      case 'revoke':
        await db().from('inquiries').update({ revoked_at: now }).eq('id', inq.id)
        await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'link_revoked', body: 'Link revoked', createdBy: userId })
        return json({ ok: true })
      case 'restore':
        await db().from('inquiries').update({ revoked_at: null, archived_at: null }).eq('id', inq.id)
        return json({ ok: true })
      case 'archive':
        await db().from('inquiries').update({ archived_at: now }).eq('id', inq.id)
        return json({ ok: true })
      case 'extend': {
        const days = Math.min(365, Math.max(1, Number(input.days ?? 14)))
        const base = inq.expires_at && inq.expires_at > now ? Date.parse(inq.expires_at) : Date.now()
        const expires_at = new Date(base + days * 86_400_000).toISOString()
        await db().from('inquiries').update({ expires_at, ...(inq.status === 'expired' ? { status: inq.flow?.step ? 'in_progress' : 'draft' } : {}) }).eq('id', inq.id)
        return json({ ok: true, expiresAt: expires_at })
      }
      case 'send':
        return json({ url: await sendClientLink(inq, catalog) })
      case 'duplicate': {
        // Same client and settings, a fresh link: e.g. "Option B" with another hall.
        const keep = ['tenant_id', 'contact_id', 'company_id', 'first_name', 'last_name', 'email', 'phone', 'company', 'event_date', 'start_time', 'end_time', 'guests', 'locale', 'scope', 'selection', 'link_options']
        const copy: Row = Object.fromEntries(keep.map((k) => [k, inq[k]]))
        Object.assign(copy, { source: 'link', created_by: userId, assigned_to: inq.assigned_to ?? userId, label: input.label ?? (inq.label ? `${inq.label} (copy)` : 'Copy'), expires_at: inq.expires_at && inq.expires_at > now ? inq.expires_at : new Date(Date.now() + 30 * 86_400_000).toISOString() })
        if (input.options) copy.link_options = { ...(inq.link_options ?? {}), ...input.options }
        const { data: dup, error } = await db().from('inquiries').insert(copy).select('*').single()
        if (error) throw new HttpError(400, error.message)
        await activity({ tenantId: inq.tenant_id, inquiryId: dup.id, contactId: dup.contact_id, kind: 'link_created', body: `Link created from "${inq.label ?? 'link'}"`, createdBy: userId })
        return json({ id: dup.id, token: dup.token, url: url(dup) }, 201)
      }
    }
  }

  // ── Team: real names and emails (from sign-in accounts), invites, and the account owner ──
  if (a === 'team') {
    const tenantId = String(input.tenantId)
    const myRole = await requireRole(userId, tenantId, ALL)
    if (!b) {
      const { data: m } = await db().from('tenant_members').select('user_id, role, created_at').eq('tenant_id', tenantId)
      const people = await Promise.all((m ?? []).map(async (r: Row) => ({ userId: r.user_id, owner: r.role === 'owner', role: r.role, joinedAt: r.created_at, ...(await person(r.user_id)) })))
      const { data: inv } = await db().from('tenant_invites').select('id, email, token, role, created_at, expires_at').eq('tenant_id', tenantId).is('accepted_at', null)
      return json({ me: userId, myRole, iAmOwner: myRole === 'owner', members: people, invites: inv ?? [] })
    }
    // Inviting and cancelling invites: editors and the owner. Sales can't add people.
    if (b === 'invite' || b === 'cancel-invite') {
      if (myRole === 'sales') throw new HttpError(403, 'Ask the account owner or an editor to invite people.', 'editors_only')
    }
    if (b === 'invite') {
      const email = String(input.email ?? '').trim().toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email.', 'bad_email')
      const role = input.role === 'sales' ? 'sales' : 'manager'
      const { data: already } = await db().from('tenant_invites').select('id, email, token, role').eq('tenant_id', tenantId).ilike('email', email).is('accepted_at', null).limit(1)
      const { data: member } = await db().from('tenant_members').select('user_id').eq('tenant_id', tenantId)
      for (const m of member ?? []) {
        const { data: u } = await db().auth.admin.getUserById(m.user_id).catch(() => ({ data: null }))
        if (u?.user?.email?.toLowerCase() === email) throw new HttpError(400, `${email} is already on the team.`, 'already_member')
      }
      if (already?.length) {
        const { data } = await db().from('tenant_invites').update({ role, expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString() }).eq('id', already[0].id).select('id, email, token, role, expires_at').single()
        if (!data) throw new HttpError(500, 'Could not update the invite.')
        return json({ ...data, emailed: await mailInvite(tenantId, data, userId) }, 200)
      }
      const { data, error } = await db().from('tenant_invites').insert({ tenant_id: tenantId, email, role, invited_by: userId }).select('id, email, token, role, expires_at').single()
      if (error) throw new HttpError(400, error.message, 'bad_input')
      return json({ ...data, emailed: await mailInvite(tenantId, data, userId) }, 201)
    }
    if (b === 'resend-invite') {
      if (myRole === 'sales') throw new HttpError(403, 'Ask the account owner or an editor to invite people.', 'editors_only')
      const { data } = await db().from('tenant_invites').update({ expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString() }).eq('id', input.inviteId).eq('tenant_id', tenantId).is('accepted_at', null).select('id, email, token, role, expires_at').single()
      if (!data) throw new HttpError(404, 'That invite is no longer open.', 'not_found')
      return json({ ...data, emailed: await mailInvite(tenantId, data, userId) })
    }
    if (b === 'cancel-invite') {
      await db().from('tenant_invites').delete().eq('id', input.inviteId).eq('tenant_id', tenantId).is('accepted_at', null)
      return json({ ok: true })
    }
    // Only the account owner removes people or hands the account over.
    if (myRole !== 'owner') throw new HttpError(403, 'Only the account owner can do that.', 'owner_only')
    if (b === 'role') {
      if (input.userId === userId) throw new HttpError(400, 'You are the account owner. Hand the account over to change your own access.', 'owner_self')
      const role = input.role === 'sales' ? 'sales' : 'manager'
      await requireRole(String(input.userId), tenantId, ALL)
      await db().from('tenant_members').update({ role }).eq('tenant_id', tenantId).eq('user_id', input.userId).neq('role', 'owner')
      return json({ ok: true })
    }
    if (b === 'remove') {
      if (input.userId === userId) throw new HttpError(400, 'Hand the account to someone else before leaving.', 'owner_leaving')
      await db().from('tenant_members').delete().eq('tenant_id', tenantId).eq('user_id', input.userId)
      await db().from('inquiries').update({ assigned_to: null }).eq('tenant_id', tenantId).eq('assigned_to', input.userId)
      return json({ ok: true })
    }
    if (b === 'transfer') {
      await requireRole(String(input.userId), tenantId, ALL)
      await db().from('tenant_members').update({ role: 'owner' }).eq('tenant_id', tenantId).eq('user_id', input.userId)
      await db().from('tenant_members').update({ role: 'manager' }).eq('tenant_id', tenantId).eq('user_id', userId)
      return json({ ok: true })
    }
  }

  if (a === 'inquiries' && b) {
    const { data: inq } = await db().from('inquiries').select('*').eq('id', b).single()
    if (!inq) throw new HttpError(404, 'Not found.')
    await requireRole(userId, inq.tenant_id, ALL)
    // Take over (no userId = me) or hand to a colleague; logged on the timeline.
    if (c === 'assign') {
      const to = input.userId === null ? null : String(input.userId ?? userId)
      if (to) await requireRole(to, inq.tenant_id, ALL).catch(() => { throw new HttpError(400, 'That person is not on the team.', 'not_member') })
      const names = await teamNames(inq.tenant_id)
      await db().from('inquiries').update({ assigned_to: to }).eq('id', inq.id)
      const by = names.get(userId) ?? 'Someone'
      const body = !to ? `${by} unassigned this request` : to === userId ? `${by} took this over` : `${by} handed this to ${names.get(to) ?? 'a colleague'}`
      await activity({ tenantId: inq.tenant_id, inquiryId: inq.id, contactId: inq.contact_id, kind: 'note', body, createdBy: userId })
      return json({ assignedTo: to })
    }
    if (c === 'status') return json({ inquiry: await setStatus(inq.id, input.action, { lostReason: input.lostReason, by: userId }) })
    if (c === 'send-link') return json({ url: await sendClientLink(inq, await loadCatalog({ id: inq.tenant_id })) })
    if (c === 'reissue') return json({ offer: await reissueConfirmed(await loadCatalog({ id: inq.tenant_id }), inq) })
    // A client's change request: approve it as the next version, or mark it answered.
    if (c === 'change') {
      if (input.decision === 'approve') return json({ offer: await approveChange(await loadCatalog({ id: inq.tenant_id }), inq, userId) })
      return json(await closeChange(inq, userId))
    }
    // The offer as the client proposed it, printable.
    if (c === 'proposal') {
      const offer = await latestOffer(inq.id)
      const p = offer?.client_response?.proposal
      if (!offer || !p) throw new HttpError(404, 'No proposed change.', 'not_found')
      const cat = await loadCatalog({ id: inq.tenant_id })
      return json({ html: renderOffer(docContext(cat, proposedInquiry(inq, p.selection), { version: offer.version + 1, lines: p.lines, totals: p.totals }, cat.tenant.defaultLocale)) })
    }
    if (c === 'fees') return json(await setEventFee(await loadCatalog({ id: inq.tenant_id }), inq, String(input.feeId), !!input.on, userId))
  }

  throw new HttpError(404, 'Not found.', 'not_found')
})

/** Name and email of a team member, from their sign-in account. */
async function person(id: string): Promise<{ name: string; email: string; lastActiveAt: string | null }> {
  try {
    const { data } = await db().auth.admin.getUserById(id)
    const u = data?.user
    const meta = (u?.user_metadata ?? {}) as Record<string, string>
    const email = u?.email ?? ''
    const name = meta.full_name || meta.name || [meta.first_name, meta.last_name].filter(Boolean).join(' ') || email.split('@')[0] || 'Team member'
    return { name, email, lastActiveAt: u?.last_sign_in_at ?? null }
  } catch {
    return { name: 'Team member', email: '', lastActiveAt: null }
  }
}

async function teamNames(tenantId: string): Promise<Map<string, string>> {
  const { data } = await db().from('tenant_members').select('user_id').eq('tenant_id', tenantId)
  const out = new Map<string, string>()
  for (const r of data ?? []) out.set(r.user_id, (await person(r.user_id)).name.split(' ')[0])
  return out
}
