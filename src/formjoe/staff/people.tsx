/**
 * The team, as everyone sees it: names, emails and who handles what. No hierarchy; the account
 * owner only manages the team itself (removing people, handing the account over).
 */
import { useEffect, useState } from 'react'
import { fn } from '../lib/api'
import { useSession } from './session'

export interface Member {
  userId: string
  name: string
  email: string
  owner: boolean
  role?: 'owner' | 'manager' | 'sales'
  joinedAt?: string
  lastActiveAt?: string | null
}
export interface TeamData {
  me: string
  iAmOwner: boolean
  myRole?: 'owner' | 'manager' | 'sales'
  members: Member[]
  invites: { id: string; email: string; token: string; role?: 'manager' | 'sales'; created_at: string; expires_at?: string }[]
}

let cache: { tenantId: string; data: TeamData } | null = null
const listeners = new Set<(d: TeamData) => void>()

export async function loadTeam(tenantId: string, fresh = false): Promise<TeamData> {
  if (!fresh && cache?.tenantId === tenantId) return cache.data
  const data = await fn<TeamData>('staff', 'team', { body: { tenantId } })
  cache = { tenantId, data }
  listeners.forEach((l) => l(data))
  return data
}

export function useTeam() {
  const { tenant } = useSession()
  const [data, setData] = useState<TeamData | null>(cache?.tenantId === tenant?.id ? cache!.data : null)
  useEffect(() => {
    if (!tenant) return
    listeners.add(setData)
    loadTeam(tenant.id).then(setData).catch(() => undefined)
    return () => {
      listeners.delete(setData)
    }
  }, [tenant])
  const byId = (id?: string | null) => (id ? data?.members.find((m) => m.userId === id) : undefined)
  return { team: data, me: data?.me, byId, reload: () => tenant && loadTeam(tenant.id, true) }
}

export const initials = (name?: string) => (name ?? '').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'

/** A small round avatar with initials; a dashed circle means nobody handles it yet. */
export function Avatar({ m, size = 28, title }: { m?: Member; size?: number; title?: string }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) }
  if (!m)
    return <span title={title ?? 'Unassigned'} style={style} className="inline-flex shrink-0 items-center justify-center rounded-full border-2 border-dashed border-mute text-mute">?</span>
  return (
    <span title={title ?? m.name} style={style} className="inline-flex shrink-0 items-center justify-center rounded-full border-2 border-ink bg-blush font-bold text-ink">
      {initials(m.name)}
    </span>
  )
}

/** "Handled by" with the person's avatar and first name. */
export function HandledBy({ userId }: { userId?: string | null }) {
  const { byId, me } = useTeam()
  const m = byId(userId)
  return (
    <span className="inline-flex items-center gap-2 text-[13.5px]">
      <Avatar m={m} size={24} />
      <span className={m ? '' : 'text-soft'}>{m ? (m.userId === me ? 'You' : m.name.split(' ')[0]) : 'Unassigned'}</span>
    </span>
  )
}

export type PersonFilter = 'everyone' | 'mine' | 'unassigned' | string

/** Mine / Everyone / Unassigned / one person — the same filter on every list. */
export function PersonFilterSelect({ value, onChange }: { value: PersonFilter; onChange: (v: PersonFilter) => void }) {
  const { team } = useTeam()
  return (
    <select className="field !w-auto !py-1.5 !rounded-full text-sm" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Handled by">
      <option value="everyone">Everyone's</option>
      <option value="mine">Mine</option>
      <option value="unassigned">Unassigned</option>
      {(team?.members ?? []).filter((m) => m.userId !== team?.me).map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
    </select>
  )
}

export function matchesPerson(assignedTo: string | null | undefined, f: PersonFilter, me?: string) {
  if (f === 'everyone') return true
  if (f === 'mine') return !!me && assignedTo === me
  if (f === 'unassigned') return !assignedTo
  return assignedTo === f
}
