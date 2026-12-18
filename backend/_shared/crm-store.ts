/**
 * CRM persistence used by the workflows: contacts and companies found or created from what
 * clients enter, and the activity timeline. All writes use the service role; staff-facing
 * reads go through RLS in the browser.
 */
import { normEmail } from './domain/crm.ts'
import { db } from './store.ts'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export type ActivityKind =
  | 'note' | 'call' | 'email' | 'task' | 'status' | 'link_created' | 'link_sent' | 'link_opened' | 'link_revoked'
  | 'offer_sent' | 'offer_viewed' | 'offer_accepted' | 'changes_requested' | 'submitted' | 'system'

/** Add a timeline entry. Never throws: the timeline must not break a client's request. */
export async function activity(a: { tenantId: string; inquiryId?: string | null; contactId?: string | null; kind: ActivityKind; body?: string; createdBy?: string | null }) {
  try {
    await db().from('activities').insert({ tenant_id: a.tenantId, inquiry_id: a.inquiryId ?? null, contact_id: a.contactId ?? null, kind: a.kind, body: a.body ?? '', created_by: a.createdBy ?? null })
  } catch {
    /* best effort */
  }
}

/** Find a company by name (case-insensitive) or create it. */
export async function upsertCompany(tenantId: string, name?: string | null, invoicing?: Row | null): Promise<string | null> {
  const n = name?.trim()
  if (!n) return null
  const { data: found } = await db().from('companies').select('id, invoicing').eq('tenant_id', tenantId).ilike('name', n.replace(/[%_]/g, '\\$&')).maybeSingle()
  if (found) {
    if (invoicing && Object.keys(invoicing).length) await db().from('companies').update({ invoicing: { ...(found.invoicing ?? {}), ...invoicing } }).eq('id', found.id)
    return found.id
  }
  const { data, error } = await db().from('companies').insert({ tenant_id: tenantId, name: n, invoicing: invoicing ?? {} }).select('id').single()
  if (error) {
    // Another request created it at the same moment.
    const { data: again } = await db().from('companies').select('id').eq('tenant_id', tenantId).ilike('name', n).maybeSingle()
    return again?.id ?? null
  }
  return data.id
}

/** Find a contact by email or create one; fills in missing details, never overwrites. */
export async function upsertContact(
  tenantId: string,
  p: { firstName?: string | null; lastName?: string | null; email?: string | null; phone?: string | null; company?: string | null; invoicing?: Row | null; ownerId?: string | null },
): Promise<{ contactId: string | null; companyId: string | null }> {
  const companyId = await upsertCompany(tenantId, p.company, p.invoicing)
  const email = normEmail(p.email)
  if (!email) return { contactId: null, companyId }
  const { data: found } = await db().from('contacts').select('*').eq('tenant_id', tenantId).ilike('email', email).maybeSingle()
  if (found) {
    const patch: Row = {}
    if (!found.first_name && p.firstName) patch.first_name = p.firstName
    if (!found.last_name && p.lastName) patch.last_name = p.lastName
    if (!found.phone && p.phone) patch.phone = p.phone
    if (!found.company_id && companyId) patch.company_id = companyId
    if (Object.keys(patch).length) await db().from('contacts').update(patch).eq('id', found.id)
    return { contactId: found.id, companyId: found.company_id ?? companyId }
  }
  const { data, error } = await db()
    .from('contacts')
    .insert({ tenant_id: tenantId, email, first_name: p.firstName ?? null, last_name: p.lastName ?? null, phone: p.phone ?? null, company_id: companyId, owner_id: p.ownerId ?? null })
    .select('id')
    .single()
  if (error) {
    const { data: again } = await db().from('contacts').select('id').eq('tenant_id', tenantId).ilike('email', email).maybeSingle()
    return { contactId: again?.id ?? null, companyId }
  }
  return { contactId: data.id, companyId }
}
