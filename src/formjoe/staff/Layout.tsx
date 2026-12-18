import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSession } from './session'
import { TrialNote } from './Billing'

const NAV = [
  { to: '/app', label: 'Inquiries', end: true },
  { to: '/app/pipeline', label: 'Pipeline' },
  { to: '/app/clients', label: 'Clients' },
  { to: '/app/links', label: 'Client links' },
  { to: '/app/setup', label: 'Setup assistant' },
  { to: '/app/catalog', label: 'Catalog' },
  { to: '/app/rules', label: 'Rules & memory' },
  { to: '/app/team', label: 'Team' },
  { to: '/app/developers', label: 'API, MCP and embed' },
  { to: '/app/settings', label: 'Settings' },
  { to: '/app/billing', label: 'Plan and billing' },
]

export function StaffLayout() {
  const { session, tenants, tenant, setTenant, ready } = useSession()
  const loc = useLocation()
  const [onboardingStep, setOnboardingStep] = useState<string | null>(null)
  const [me, setMe] = useState<{ name: string; email: string } | null>(null)
  useEffect(() => {
    if (!tenant) return
    supabase.from('tenants').select('onboarding').eq('id', tenant.id).single().then(({ data }) => setOnboardingStep((data?.onboarding as { step?: string } | null)?.step ?? null))
  }, [tenant, loc.pathname])
  useEffect(() => {
    if (!session) return
    supabase.from('profiles').select('full_name').eq('user_id', session.user.id).maybeSingle().then(({ data }) => setMe({ name: data?.full_name ?? '', email: session.user.email ?? '' }))
  }, [session])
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
          <TrialNote />
          {tenant && <a className="text-soft hover:text-ink" href={`/${tenant.slug}`} target="_blank" rel="noreferrer">Open public page ↗</a>}
          {me && <div className="text-xs text-soft truncate" title={me.email}>{me.name || me.email}</div>}
          <button className="text-left text-soft hover:text-ink" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </aside>
      <main className="p-5 lg:p-10 max-w-6xl w-full">
        {onboardingStep && onboardingStep !== 'done' && loc.pathname !== '/app/onboarding' && (
          <div className="mb-6 rounded-2xl bg-accent-soft text-accent px-5 py-3 flex items-center justify-between gap-3">
            <span>Your venue setup isn't finished yet.</span>
            <Link to="/app/onboarding" className="btn btn-primary !py-1.5">Continue setup →</Link>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  )
}
