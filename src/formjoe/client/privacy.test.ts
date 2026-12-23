import { describe, expect, it } from 'vitest'
import { PRIVACY } from './privacy'

const shape = (l: 'en' | 'bg') => PRIVACY[l].map((s) => s.body.map((b) => (Array.isArray(b) ? b.length : 0)))

describe('privacy policy', () => {
  it('says the same things in both languages', () => {
    expect(shape('bg')).toEqual(shape('en'))
    for (const l of ['en', 'bg'] as const) expect(JSON.stringify(PRIVACY[l])).toContain('hello@formjoe.com')
  })
})
