// The Lovable Cloud client (auth storage, key handling) is generated in src/integrations/supabase.
export { supabase } from '@/integrations/supabase/client'

import { supabase as client } from '@/integrations/supabase/client'

/**
 * Untyped table access for catalog tables that may be newer than the generated
 * database types (Lovable regenerates them on its side). Rows are typed by the
 * domain mappers in backend/_shared/domain/db.ts instead.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const table = (name: string) => (client as unknown as { from: (t: string) => any }).from(name)
