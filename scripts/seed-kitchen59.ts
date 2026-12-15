/**
 * Rebuilds the Kitchen59 seed from the legacy export plus Stefan's cleanup decisions.
 * Usage: npm run seed:kitchen59
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { importLegacyConfig } from '../supabase/functions/_shared/domain/legacy-import.ts'

const legacy = JSON.parse(readFileSync('supabase/seed/kitchen59.legacy.json', 'utf8'))
const { catalog, warnings } = importLegacyConfig(legacy, {
  id: 't_kitchen59',
  slug: 'kitchen59',
  name: 'Kitchen59',
  currency: 'EUR',
  locales: ['en', 'bg'],
  defaultLocale: 'en',
  timezone: 'Europe/Sofia',
  vat: { standard: 20, accommodation: 9 },
  branding: {},
})

// Decisions (2026-12-15): delete the "Jamesonh" test drink. Lunch, dinner and any
// other categories (brunch, supper…) are configured later by the venue.
const drop = new Set(catalog.fnbItems.filter((i) => /^jameson/i.test(i.name.en ?? '')).map((i) => i.id))
catalog.fnbItems = catalog.fnbItems.filter((i) => !drop.has(i.id))

for (const w of warnings) console.error('⚠', w)
console.error(`dropped ${drop.size} test item(s)`)
writeFileSync('supabase/seed/kitchen59.catalog.json', JSON.stringify(catalog, null, 2) + '\n')
