/**
 * Staff actions that need the server (AI, email, multi-row writes). Auth: Supabase JWT.
 *   POST /staff/setup/turn            { tenantId, message, attachments[] } → proposed patch (saved, not applied)
 *   POST /staff/setup/apply           { tenantId, messageId }  → apply an approved patch
 *   POST /staff/setup/dismiss         { tenantId, messageId }
 *   POST /staff/links                 { tenantId, firstName, lastName, email, company?, date?, startTime?, endTime?, guests?, spaceId?, scope?, locale?, send? }
 *   POST /staff/inquiries/:id/status  { action: confirm|decline|payment_pending|deposit_received|final_paid|reopen }
 *   POST /staff/inquiries/:id/send-link
 *   POST /staff/inquiries/:id/reissue  (after staff edits on a confirmed event)
 *   POST /staff/preview               { tenantId } → token for "test as a client"
 *   POST /staff/import/venue          { url } → venue basics read from a website (before a venue exists)
 *   POST /staff/rules/parse           { tenantId, text, attachments[] } → rule drafts (saved as drafts, never active)
 */
import { applyPatch, type CatalogPatch } from '../_shared/domain/catalog-patch.ts'
import { writeApplied } from '../_shared/catalog-writer.ts'
import { body, HttpError, json, segments, wrap } from '../_shared/http.ts'
import { setupTurn, venueFromWebsite, type SetupAttachment } from '../_shared/setup-brain.ts'
import { rulesTurn } from '../_shared/rules-brain.ts'
import { ruleToRow } from '../_shared/domain/db.ts'
import { appUrl, db, loadCatalog, requireRole, requireUser } from '../_shared/store.ts'
import { reissueConfirmed, sendClientLink, setStatus } from '../_shared/workflows.ts'

const MANAGERS = ['owner', 'manager']
const ALL = ['owner', 'manager', 'sales']

export const handler = wrap(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only.')
  const { userId } = await requireUser(req)
  const [a, b, c] = segments(req, 'staff')
  // deno-lint-ignore no-explicit-any
  const input = await body<Record<string, any>>(req)

  if (a === 'import' && b === 'venue') {
    const url = String(input.url ?? '').trim().slice(0, 500)
    if (!url) throw new HttpError(400, 'Paste your website address.', 'empty')
    return json(await venueFromWebsite(url))
  }

  if (a === 'rules' && b === 'parse') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, MANAGERS)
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
    return json(turn)
  }

  if (a === 'setup') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, MANAGERS)
    const catalog = await loadCatalog({ id: tenantId })

    if (b === 'turn') {
      const message = String(input.message ?? '').slice(0, 8000)
      const attachments = ((input.attachments ?? []) as SetupAttachment[]).slice(0, 6)
      const { data: hist } = await db().from('setup_messages').select('role, content').eq('tenant_id', tenantId).order('id', { ascending: false }).limit(8)
      await db().from('setup_messages').insert({ tenant_id: tenantId, user_id: userId, role: 'user', content: message, attachments: attachments.map((x) => ({ kind: x.kind, name: x.name ?? (x.kind === 'url' ? x.value : x.kind) })) })
      const turn = await setupTurn(catalog, message, attachments, (hist ?? []).reverse())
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
      const result = applyPatch(catalog, patch)
      await writeApplied(result.catalog, result.applied)
      await db().from('setup_messages').update({ patch_status: 'applied' }).eq('id', msg.id)
      return json({ applied: result.applied, errors: result.errors })
    }
  }

  if (a === 'preview') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, ALL)
    const { data } = await db().from('inquiries').insert({ tenant_id: tenantId, is_preview: true, source: 'public', created_by: userId }).select('token').single()
    const { data: t } = await db().from('tenants').select('slug').eq('id', tenantId).single()
    return json({ token: data!.token, url: appUrl(`/${t!.slug}/i/${data!.token}`) })
  }

  if (a === 'links') {
    const tenantId = String(input.tenantId)
    await requireRole(userId, tenantId, ALL)
    const catalog = await loadCatalog({ id: tenantId })
    const { data: inq, error } = await db()
      .from('inquiries')
      .insert({
        tenant_id: tenantId,
        source: 'link',
        created_by: userId,
        assigned_to: userId,
        first_name: input.firstName,
        last_name: input.lastName,
        email: input.email,
        phone: input.phone,
        company: input.company,
        event_date: input.date || null,
        start_time: input.startTime,
        end_time: input.endTime,
        guests: input.guests || null,
        locale: input.locale ?? catalog.tenant.defaultLocale,
        scope: input.scope?.length ? input.scope : null,
        selection: input.spaceId ? { spaceId: input.spaceId } : {},
      })
      .select('*')
      .single()
    if (error) throw new HttpError(400, error.message, 'bad_input')
    const url = input.send ? await sendClientLink(inq, catalog) : appUrl(`/${catalog.tenant.slug}/i/${inq.token}`)
    return json({ id: inq.id, token: inq.token, url }, 201)
  }

  if (a === 'inquiries' && b) {
    const { data: inq } = await db().from('inquiries').select('*').eq('id', b).single()
    if (!inq) throw new HttpError(404, 'Not found.')
    const role = await requireRole(userId, inq.tenant_id, ALL)
    if (role === 'sales' && inq.assigned_to !== userId && inq.created_by !== userId) throw new HttpError(403, 'Not your client.', 'forbidden')
    if (c === 'status') return json({ inquiry: await setStatus(inq.id, input.action) })
    if (c === 'send-link') return json({ url: await sendClientLink(inq, await loadCatalog({ id: inq.tenant_id })) })
    if (c === 'reissue') return json({ offer: await reissueConfirmed(await loadCatalog({ id: inq.tenant_id }), inq) })
  }

  throw new HttpError(404, 'Not found.', 'not_found')
})
