import { supabase } from './supabase'

/**
 * Google sign-in. Lovable Cloud provides managed Google OAuth; if the project exposes its own
 * helper, swap the body for it (see docs/DEPLOY.md). Falls back to Supabase's provider flow.
 */
export async function signInWithGoogle(redirectTo = `${location.origin}/app`) {
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
  if (error) throw error
}
