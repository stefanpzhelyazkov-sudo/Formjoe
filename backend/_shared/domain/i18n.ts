import type { Locale, Localized } from './types.ts'

/** Read a Localized value with fallback to any available locale. */
export function tx(value: Localized | undefined, locale: Locale, fallback: Locale = 'en'): string {
  if (!value) return ''
  return value[locale] ?? value[fallback] ?? Object.values(value).find(Boolean) ?? ''
}

/** Both-language literal for engine/system strings. */
export const L = (en: string, bg: string): Localized => ({ en, bg })
