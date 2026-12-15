/**
 * Usage: node scripts/import-legacy.ts <legacy-config.json> <tenant-slug> <tenant-name> > catalog.json
 * Converts a legacy FormJoe config into a v2 Catalog and prints warnings to stderr.
 */
import { readFileSync } from 'node:fs'
import { importLegacyConfig } from '../supabase/functions/_shared/domain/legacy-import.ts'

const [file, slug, name] = process.argv.slice(2)
if (!file || !slug) {
  console.error('usage: node scripts/import-legacy.ts <file> <slug> [name]')
  process.exit(1)
}
const config = JSON.parse(readFileSync(file, 'utf8'))
const { catalog, warnings } = importLegacyConfig(config, {
  id: `t_${slug}`,
  slug,
  name: name || config.hotelName || slug,
  currency: 'EUR',
  locales: ['en', 'bg'],
  defaultLocale: 'en',
  timezone: 'Europe/Sofia',
  vat: { standard: 20, accommodation: 9 },
  branding: {},
})
for (const w of warnings) console.error('⚠', w)
console.log(JSON.stringify(catalog, null, 2))
