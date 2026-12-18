import { useEffect, useState } from 'react'
import { planState } from '@domain/billing.ts'
import { table } from '../lib/supabase'
import { PageHead } from '../ui/fields'
import { useCatalog, useSession } from './session'

/** Plan and trial status. Online payment opens once Stripe is connected. */
export function Billing() {
  const { tenantRow } = useCatalog()
  if (!tenantRow) return null
  const s = planState(tenantRow.plan as string, tenantRow.trial_ends_at as string, new Date().toISOString())
  const ends = tenantRow.trial_ends_at ? new Date(tenantRow.trial_ends_at as string).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null
  return (
    <div className="max-w-2xl">
      <PageHead title="Plan and billing" />
      <div className="card p-6 space-y-3">
        <div className="flex items-baseline justify-between">
          <span className="font-display text-2xl">{s.label}</span>
          {s.status === 'active' && <span className="chip bg-ok-soft text-ok">Active</span>}
          {s.status === 'paused' && <span className="chip bg-bad-soft text-bad">Paused</span>}
          {s.status.startsWith('trial') && <span className={`chip ${s.status === 'trial' ? 'bg-accent-soft text-accent' : 'bg-warn-soft text-warn'}`}>{s.status === 'trial_ended' ? 'Trial ended' : `${s.daysLeft} days left`}</span>}
        </div>
        {s.status.startsWith('trial') && ends && <p className="text-soft">Your free trial {s.status === 'trial_ended' ? 'ended' : 'runs until'} {ends}. Everything is included during the trial.</p>}
        <p className="text-soft">Online payment for plans is being set up. To continue after your trial or to change plan, write to <a className="text-accent" href="mailto:hello@formjoe.com">hello@formjoe.com</a>.</p>
      </div>
    </div>
  )
}

/** Small sidebar note when the trial is ending or over. */
export function TrialNote() {
  const { tenant } = useSession()
  const [row, setRow] = useState<{ plan?: string; trial_ends_at?: string } | null>(null)
  useEffect(() => {
    if (tenant) table('tenants').select('plan,trial_ends_at').eq('id', tenant.id).single().then(({ data }: { data: { plan?: string; trial_ends_at?: string } | null }) => setRow(data))
  }, [tenant])
  if (!row) return null
  const s = planState(row.plan, row.trial_ends_at, new Date().toISOString())
  if (s.status !== 'trial_ending' && s.status !== 'trial_ended') return null
  return <a href="/app/billing" className="block rounded-xl bg-warn-soft text-warn text-sm px-3 py-2">{s.status === 'trial_ended' ? 'Your trial has ended' : `Trial ends in ${s.daysLeft} days`}</a>
}
