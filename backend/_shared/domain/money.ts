import type { Cents, Price } from './types.ts'

/** Convert a decimal amount (e.g. 2.9) to integer cents, rounding half away from zero. */
export function toCents(amount: number | string | null | undefined): Cents {
  const n = typeof amount === 'string' ? parseFloat(amount.replace(',', '.')) : Number(amount ?? 0)
  if (!Number.isFinite(n)) return 0
  return Math.sign(n) * Math.round(Math.abs(n) * 100)
}

export function fromCents(c: Cents): number {
  return c / 100
}

/** Net and gross for a price, in cents, with rounding at the cent. */
export function split(price: Price): { net: Cents; vat: Cents; gross: Cents } {
  const r = price.vatRate / 100
  if (price.includesVat) {
    const net = Math.round(price.amount / (1 + r))
    return { net, vat: price.amount - net, gross: price.amount }
  }
  const vat = Math.round(price.amount * r)
  return { net: price.amount, vat, gross: price.amount + vat }
}

/**
 * Legacy FormJoe stored VAT as strings like "incl_20", "excl_9", "excl_0".
 * Default when missing mirrors the legacy app: net, 0%.
 */
export function legacyPrice(amount: unknown, vatSetting: unknown, fallback = 'excl_0'): Price {
  const setting = typeof vatSetting === 'string' && vatSetting.includes('_') ? vatSetting : fallback
  const [mode, rate] = setting.split('_')
  return {
    amount: toCents(amount as number),
    vatRate: parseFloat(rate) || 0,
    includesVat: mode === 'incl',
  }
}

export function formatMoney(c: Cents, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(c / 100)
}
