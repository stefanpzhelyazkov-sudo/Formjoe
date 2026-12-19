import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSession } from './session'
import { TrialNote } from './Billing'
import { Wordmark } from '../ui/brand'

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
      <aside className="border-b lg:border-b-0 lg:border-r border-line bg-paper lg:min-h-screen p-4 lg:p-5 flex lg:flex-col gap-4">
        <div className="flex lg:flex-col gap-1">
          <Wordmark size={28} />
        {tenants.length > 1 ? (
          <select className="field !py-2 text-sm" value={tenant?.id} onChange={(e) => setTenant(e.target.value)}>
            {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        ) : (
          <div className="eyebrow text-soft mt-1">{tenant?.name}</div>
        )}
        </div>
        <nav className="flex lg:flex-col gap-1 overflow-x-auto">
          {NAV.filter((n) => tenant?.role !== 'sales' || ['/app', '/app/team'].includes(n.to)).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `whitespace-nowrap rounded-[10px] px-3 py-2 text-[15px] border-2 ${isActive ? 'bg-white border-ink font-bold' : 'border-transparent text-ink hover:bg-white/60'}`}>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="lg:mt-auto flex lg:flex-col gap-2 text-sm">
          <TrialNote />
          {tenant && <a className="text-soft hover:text-ink" href={`/${tenant.slug}`} target="_blank" rel="noreferrer">Open public page ↗</a>}
          {me && (
            <div className="flex items-center gap-2 min-w-0" title={me.email}>
              <span className="h-8 w-8 shrink-0 rounded-full border-2 border-ink bg-blush grid place-items-center text-[12px] font-bold">{initials(me.name || me.email)}</span>
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{me.name || me.email}</span>
                {tenant?.role && <span className="block text-[13px] text-soft capitalize">{tenant.role}</span>}
              </span>
            </div>
          )}
          <button className="text-left text-soft hover:text-ink" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </aside>
      <main className="p-5 lg:p-10 max-w-6xl w-full">
        {onboardingStep && onboardingStep !== 'done' && loc.pathname !== '/app/onboarding' && (
          <div className="mb-6 rounded-[14px] bg-accent-soft text-ink px-5 py-3 flex items-center justify-between gap-3">
            <span>Your venue setup isn't finished yet.</span>
            <Link to="/app/onboarding" className="btn btn-primary !py-1.5">Continue setup →</Link>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  )
}

const initials = (s: string) => s.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '•'
