import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSession } from './session'
import { TrialNote } from './Billing'
import { Wordmark } from '../ui/brand'
import { canEdit, EDITOR_PAGES } from './access'

const NAV = [
  { to: '/app', label: 'Inquiries', end: true },
  { to: '/app/pipeline', label: 'Pipeline' },
  { to: '/app/clients', label: 'Clients' },
  { to: '/app/setup', label: 'Setup assistant' },
  { to: '/app/catalog', label: 'Catalog' },
  { to: '/app/rules', label: 'Rules & memory' },
  { to: '/app/team', label: 'Team' },
  { to: '/app/developers', label: 'API, MCP and embed' },
  { to: '/app/settings', label: 'Settings' },
  { to: '/app/billing', label: 'Plan and billing' },
]

export function StaffLayout() {
  const { session, tenants, tenant, setTenant, ready, tenantsLoaded } = useSession()
  const loc = useLocation()
  const [onboardingStep, setOnboardingStep] = useState<string | null>(null)
  const [me, setMe] = useState<{ name: string; email: string } | null>(null)
  const [menu, setMenu] = useState(false)
  // Close the menu whenever the page changes.
  useEffect(() => setMenu(false), [loc.pathname, loc.search])
  useEffect(() => {
    if (!tenant) return
    supabase.from('tenants').select('onboarding').eq('id', tenant.id).single().then(({ data }) => setOnboardingStep((data?.onboarding as { step?: string } | null)?.step ?? null))
  }, [tenant, loc.pathname])
  useEffect(() => {
    if (!session) return
    supabase.from('profiles').select('full_name').eq('user_id', session.user.id).maybeSingle().then(({ data }) => setMe({ name: data?.full_name ?? '', email: session.user.email ?? '' }))
  }, [session])
  if (!ready) return null
  if (!session) return <Navigate to={`/app/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  // Right after signing in the venues are still loading: wait, don't send people back to setup.
  if (!tenantsLoaded) return <div className="grid min-h-[60vh] place-items-center text-soft">Loading…</div>
  if (!tenants.length && loc.pathname !== '/app/onboarding') return <Navigate to="/app/onboarding" replace />
  const editor = canEdit(tenant?.role)
  // Sales don't open setup pages; an invite link still reaches the join screen.
  if (tenant && !editor && EDITOR_PAGES.some((p) => loc.pathname.startsWith(p)) && !(loc.pathname === '/app/onboarding' && loc.search.includes('invite='))) return <Navigate to="/app" replace />
  // No venue yet (e.g. on the join screen): no pages to go to.
  const nav = tenants.length ? NAV.filter((n) => editor || !EDITOR_PAGES.includes(n.to)) : []
  const venuePicker = tenants.length > 1 ? (
    <select className="field !py-2 text-sm" value={tenant?.id} onChange={(e) => setTenant(e.target.value)} aria-label="Venue">
      {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  ) : (
    <div className="eyebrow text-soft mt-1 truncate">{tenant?.name}</div>
  )
  const navList = (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {nav.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `rounded-[10px] px-3 py-2.5 lg:py-2 text-[16px] lg:text-[15px] border-2 ${isActive ? 'bg-white border-ink font-bold' : 'border-transparent text-ink hover:bg-white/60'}`}>
          {n.label}
        </NavLink>
      ))}
    </nav>
  )
  const footer = (
    <div className="flex flex-col gap-3 text-sm">
      <TrialNote />
      {tenant && <a className="text-soft hover:text-ink" href={`/${tenant.slug}`} target="_blank" rel="noreferrer">Open public page ↗</a>}
      {me && (
        <div className="flex items-center gap-2 min-w-0" title={me.email}>
          <span className="h-8 w-8 shrink-0 rounded-full border-2 border-ink bg-blush grid place-items-center text-[12px] font-bold">{initials(me.name || me.email)}</span>
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-semibold">{me.name || me.email}</span>
            {tenant?.role && <span className="block text-[13px] text-soft">{tenant.role === 'owner' ? 'Account owner' : tenant.role === 'sales' ? 'Sales' : 'Editor'}</span>}
          </span>
        </div>
      )}
      <button className="text-left text-soft hover:text-ink py-1" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div>
  )
  return (
    <div className="min-h-full lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* Phone and tablet: a top bar with the logo (home) and a menu button. */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-paper/95 backdrop-blur px-4 py-2.5">
        <Link to="/app" className="flex min-w-0 items-center gap-3" aria-label="Home">
          <Wordmark size={24} />
          <span className="eyebrow text-soft truncate">{tenant?.name}</span>
        </Link>
        <button type="button" onClick={() => setMenu(true)} className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border-2 border-ink bg-white" aria-label="Open menu" aria-expanded={menu}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
      </header>
      {menu && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setMenu(false)} />
          <div className="relative ml-auto flex h-full w-[86%] max-w-[340px] flex-col gap-5 overflow-y-auto bg-paper p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <Link to="/app" onClick={() => setMenu(false)} aria-label="Home"><Wordmark size={26} /></Link>
                <div className="mt-1">{venuePicker}</div>
              </div>
              <button type="button" onClick={() => setMenu(false)} className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] border border-line bg-white text-xl" aria-label="Close menu">✕</button>
            </div>
            {navList}
            <div className="mt-auto border-t border-line pt-4">{footer}</div>
          </div>
        </div>
      )}
      {/* Desktop: the sidebar. */}
      <aside className="hidden lg:flex lg:flex-col gap-4 border-r border-line bg-paper min-h-screen p-5 sticky top-0 h-screen overflow-y-auto">
        <div className="flex flex-col gap-1">
          <Link to="/app" aria-label="Home"><Wordmark size={28} /></Link>
          {venuePicker}
        </div>
        {navList}
        <div className="mt-auto">{footer}</div>
      </aside>
      <main className="min-w-0 p-4 sm:p-6 lg:p-10 max-w-6xl w-full">
        {editor && onboardingStep && onboardingStep !== 'done' && loc.pathname !== '/app/onboarding' && (
          <div className="mb-6 rounded-[14px] bg-accent-soft text-ink px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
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
