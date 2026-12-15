import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSession } from './session'

const NAV = [
  { to: '/app', label: 'Inquiries', end: true },
  { to: '/app/setup', label: 'Setup assistant' },
  { to: '/app/catalog', label: 'Catalog' },
  { to: '/app/team', label: 'Team' },
  { to: '/app/developers', label: 'API, MCP and embed' },
  { to: '/app/settings', label: 'Settings' },
]

export function StaffLayout() {
  const { session, tenants, tenant, setTenant, ready } = useSession()
  const loc = useLocation()
  if (!ready) return null
  if (!session) return <Navigate to={`/app/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  if (!tenants.length && loc.pathname !== '/app/onboarding') return <Navigate to="/app/onboarding" replace />
  return (
    <div className="min-h-full lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="border-b lg:border-b-0 lg:border-r border-line bg-cream/50 lg:min-h-screen p-4 lg:p-5 flex lg:flex-col gap-4">
        <div className="font-display text-2xl">FormJoe</div>
        {tenants.length > 1 ? (
          <select className="field !py-2 text-sm" value={tenant?.id} onChange={(e) => setTenant(e.target.value)}>
            {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        ) : (
          <div className="text-sm text-soft">{tenant?.name}</div>
        )}
        <nav className="flex lg:flex-col gap-1 overflow-x-auto">
          {NAV.filter((n) => tenant?.role !== 'sales' || ['/app', '/app/team'].includes(n.to)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-white border border-line font-medium' : 'text-soft hover:text-ink'}`}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="lg:mt-auto flex lg:flex-col gap-2 text-sm">
          {tenant && <a className="text-soft hover:text-ink" href={`/${tenant.slug}`} target="_blank" rel="noreferrer">Open public page ↗</a>}
          <button className="text-left text-soft hover:text-ink" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </aside>
      <main className="p-5 lg:p-10 max-w-6xl w-full">
        <Outlet />
      </main>
    </div>
  )
}
