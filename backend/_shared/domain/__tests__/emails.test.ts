// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { acceptedClientEmail, confirmedClientEmail, layout, linkEmail, longDate, responseStaffEmail } from '../emails.ts'
import type { Catalog } from '../types.ts'

const catalog: Catalog = JSON.parse(readFileSync(new URL('../../../../db/seed/kitchen59.catalog.json', import.meta.url), 'utf8'))

describe('email templates', () => {
  it('link email is in the client language with note, expiry and button', () => {
    const en = linkEmail(catalog, 'en', { who: { firstName: 'Lena' }, url: 'https://x/i/abc', note: 'Rooftop <option>', expiresAt: '2027-01-15T10:00:00Z' })
    expect(en.subject).toContain('Plan your event')
    expect(en.html).toContain('Hello Lena,')
    expect(en.html).toContain('Rooftop &lt;option&gt;')
    expect(en.html).toContain('15 January 2027')
    expect(en.html).toContain('href="https://x/i/abc"')
    const bg = linkEmail(catalog, 'bg', { who: { firstName: 'Лена' }, url: 'https://x/i/abc' })
    expect(bg.subject).toContain('Планирайте')
    expect(bg.html).toContain('Здравейте, Лена,')
    expect(bg.html).toContain('Започнете')
    expect(bg.html).not.toContain('valid until')
  })
  it('escapes names and uses the venue accent only when it is a colour', () => {
    const c = { ...catalog, tenant: { ...catalog.tenant, branding: { accentColor: 'red;background:url(x)' } } }
    const html = layout({ catalog: c, locale: 'en', heading: 'Hi', body: '', cta: { label: 'Go', url: 'https://x' } })
    expect(html).not.toContain('url(x)')
    const c2 = { ...catalog, tenant: { ...catalog.tenant, branding: { accentColor: '#8a5a2b' } } }
    expect(layout({ catalog: c2, locale: 'en', heading: 'Hi', body: '', cta: { label: 'Go', url: 'https://x' } })).toContain('background:#8a5a2b')
    const e = acceptedClientEmail(catalog, 'en', { who: { firstName: '<b>Eve</b>' }, version: 2, total: '1,000.00 EUR', date: '2027-03-12', offerUrl: 'https://x/o/1' })
    expect(e.html).toContain('&lt;b&gt;Eve')
    expect(e.html).toContain('12 March 2027')
  })
  it('confirmation lists only the details it has', () => {
    const e = confirmedClientEmail(catalog, 'bg', { who: { firstName: 'Ана' }, date: '2027-03-12', startTime: '10:00', endTime: '14:00', guests: 25, offerUrl: 'https://x/o/1' })
    expect(e.subject).toContain('потвърдено')
    expect(e.html).toContain('10:00–14:00')
    expect(e.html).toContain('Гости')
    expect(e.html).not.toContain('Зала')
  })
  it('staff notice carries the client note and admin link', () => {
    const e = responseStaffEmail(catalog, 'en', { who: { firstName: 'Ana', lastName: 'K', company: 'Acme' }, action: 'changes', note: 'Can we start at 9?', version: 1, total: '500.00 EUR', date: '2027-03-12', adminUrl: 'https://x/app/inquiries/1' })
    expect(e.subject).toBe('Changes requested: Acme · Ana K · 2027-03-12')
    expect(e.html).toContain('Can we start at 9?')
    expect(e.html).toContain('https://x/app/inquiries/1')
  })
  it('formats dates in both languages', () => {
    expect(longDate('2027-03-12', 'en')).toBe('12 March 2027')
    expect(longDate('2027-03-12', 'bg')).toMatch(/12 март 2027/)
  })
})
