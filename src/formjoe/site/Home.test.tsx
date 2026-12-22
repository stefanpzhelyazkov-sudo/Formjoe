import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EVENTS, IMG } from './data'
import { Home } from './Home'

const html = renderToString(<Home />)
const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1])

describe('homepage', () => {
  it('renders on the server with its headline', () => {
    expect(html).toContain('Sell events without the endless emails')
  })

  it('sends visitors to the real sign-up, sign-in and legal pages', () => {
    for (const path of ['/app/signup', '/app/login', '/terms', '/privacy']) expect(hrefs).toContain(path)
  })

  it('has a section for every link inside the page', () => {
    for (const id of hrefs.filter((h) => h.startsWith('#')).map((h) => h.slice(1))) expect(html).toContain(`id="${id}"`)
  })

  it('has every photo it uses', () => {
    expect(html).not.toContain('src="undefined"')
    for (const e of EVENTS) expect(IMG(e.img)).toBeTruthy()
  })
})
