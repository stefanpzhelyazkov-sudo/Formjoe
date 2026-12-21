import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { CATALOG_TABLES, catalogFromRows, type CatalogTable } from '@domain/db.ts'
import type { Catalog } from '@domain/types.ts'
import { supabase, table } from '../lib/supabase'

export interface TenantRef {
  id: string
  slug: string
  name: string
  role: 'owner' | 'manager' | 'sales'
}

interface Ctx {
  session: Session | null
  tenants: TenantRef[]
  tenant: TenantRef | null
  setTenant: (id: string) => void
  refreshTenants: () => Promise<void>
  ready: boolean
  /** The signed-in person's venues have been fetched at least once for this session. */
  tenantsLoaded: boolean
}

const SessionCtx = createContext<Ctx>({ session: null, tenants: [], tenant: null, setTenant: () => {}, refreshTenants: async () => {}, ready: false, tenantsLoaded: false })
export const useSession = () => useContext(SessionCtx)

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [tenants, setTenants] = useState<TenantRef[]>([])
  const [current, setCurrent] = useState<string | null>(() => {
    try { return localStorage.getItem('formjoe:tenant') } catch { return null }
  })
  const [ready, setReady] = useState(false)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)

  const refreshTenants = useCallback(async () => {
    const { data: s } = await supabase.auth.getSession()
    const { data } = await supabase.rpc('my_tenants')
    setTenants((data as TenantRef[]) ?? [])
    setLoadedFor(s.session?.user.id ?? null)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      if (data.session) await refreshTenants()
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      if (s) refreshTenants()
      else {
        setTenants([])
        setLoadedFor(null)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [refreshTenants])

  const tenant = tenants.find((t) => t.id === current) ?? tenants[0] ?? null
  const setTenant = (id: string) => {
    setCurrent(id)
    try { localStorage.setItem('formjoe:tenant', id) } catch { /* ignore */ }
  }
  return <SessionCtx.Provider value={{ session, tenants, tenant, setTenant, refreshTenants, ready, tenantsLoaded: !!session && loadedFor === session.user.id }}>{children}</SessionCtx.Provider>
}

/** The current tenant's full catalog, read through RLS. */
export function useCatalog() {
  const { tenant } = useSession()
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [tenantRow, setTenantRow] = useState<Record<string, unknown> | null>(null)
  const load = useCallback(async () => {
    if (!tenant) return
    const [{ data: t }, ...res] = await Promise.all([
      supabase.from('tenants').select('*').eq('id', tenant.id).single(),
      ...CATALOG_TABLES.map((name) => table(name).select('*').eq('tenant_id', tenant.id) as PromiseLike<{ data: Record<string, unknown>[] | null }>),
    ])
    if (!t) {
      setTenantRow(null)
      setCatalog(null)
      return
    }
    const rows = Object.fromEntries(CATALOG_TABLES.map((n, i) => [n, res[i].data ?? []])) as unknown as Record<CatalogTable, Record<string, unknown>[]>
    setTenantRow(t)
    setCatalog(catalogFromRows(t, rows))
  }, [tenant])
  useEffect(() => {
    load()
  }, [load])
  return { catalog, tenantRow, reload: load }
}
