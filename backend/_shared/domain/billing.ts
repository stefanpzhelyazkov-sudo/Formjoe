/**
 * Plan and trial state of a venue. Payment collection (Stripe) is not connected yet, so this
 * only reports where the venue stands; nothing is locked when a trial ends.
 */
export type Plan = 'trial' | 'starter' | 'pro' | 'enterprise' | 'paused'

export const PLAN_LABEL: Record<Plan, string> = { trial: 'Free trial', starter: 'Starter', pro: 'Pro', enterprise: 'Enterprise', paused: 'Paused' }

export interface PlanState {
  plan: Plan
  label: string
  status: 'trial' | 'trial_ending' | 'trial_ended' | 'active' | 'paused'
  daysLeft: number | null
}

export function planState(plan: string | null | undefined, trialEndsAt: string | null | undefined, now: string): PlanState {
  const p = (plan && plan in PLAN_LABEL ? plan : 'trial') as Plan
  if (p === 'paused') return { plan: p, label: PLAN_LABEL[p], status: 'paused', daysLeft: null }
  if (p !== 'trial') return { plan: p, label: PLAN_LABEL[p], status: 'active', daysLeft: null }
  if (!trialEndsAt) return { plan: p, label: PLAN_LABEL[p], status: 'trial', daysLeft: null }
  const daysLeft = Math.ceil((Date.parse(trialEndsAt) - Date.parse(now)) / 86_400_000)
  return { plan: p, label: PLAN_LABEL[p], status: daysLeft <= 0 ? 'trial_ended' : daysLeft <= 7 ? 'trial_ending' : 'trial', daysLeft: Math.max(0, daysLeft) }
}
