// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isPublicUrl, parseHtml, readSite, siteDigest } from '../site-reader.ts'
import { venueFromWebsite } from '../setup-brain.ts'

const HOME = `<html><head><title>Hotel Vitosha | Sofia</title><meta name="description" content="Boutique hotel with rooftop events.">
<meta property="og:image" content="/img/hero.jpg"></head><body>
<img src="/img/logo.png"><img src="/img/halls/green.jpg" width="1200"><img src="data:image/gif;base64,xx">
<img src="/i/tiny.jpg" width="40"><div style="background-image:url('/img/roof.webp')"></div>
<a href="/en/events">Events &amp; Conferences</a><a href="/en/rooms">Rooms</a><a href="https://other.com/menu">Menu elsewhere</a><a href="/blog">Blog</a>
<p>Call +359 888 123 456 or write to events@vitosha.bg</p><script>var x = "noise@track.io"</script></body></html>`
const EVENTS = `<html><head><title>Events</title></head><body><h1>Green Room</h1><p>Up to 40 guests theatre.</p><img src="/img/halls/roof-2.jpg"></body></html>`

afterEach(() => vi.unstubAllGlobals())

describe('site reader', () => {
  it('only fetches public websites', () => {
    expect(isPublicUrl('https://kitchen59.bg/events')).toBe(true)
    for (const bad of ['http://localhost:3000', 'http://127.0.0.1', 'http://10.0.0.5/x', 'http://192.168.1.1', 'http://169.254.169.254/latest', 'file:///etc/passwd', 'http://intranet', 'http://[::1]/'])
      expect(isPublicUrl(bad), bad).toBe(false)
  })

  it('pulls text, photos, links, emails and phones out of a page', () => {
    const p = parseHtml(HOME, 'https://vitosha.bg/')
    expect(p.title).toBe('Hotel Vitosha | Sofia')
    expect(p.description).toBe('Boutique hotel with rooftop events.')
    expect(p.images).toEqual(['https://vitosha.bg/img/hero.jpg', 'https://vitosha.bg/img/halls/green.jpg', 'https://vitosha.bg/img/roof.webp'])
    expect(p.links.map((l) => l.label)).toContain('Events & Conferences')
    expect(p.emails).toContain('events@vitosha.bg')
    expect(p.phones).toEqual(['+359 888 123 456'])
    expect(p.text).not.toContain('noise')
  })

  it('follows relevant same-site pages only', async () => {
    const fetched: string[] = []
    vi.stubGlobal('fetch', async (u: string) => {
      fetched.push(u)
      const body = u.endsWith('/en/events') ? EVENTS : HOME
      return new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
    })
    const s = await readSite('vitosha.bg')
    expect(fetched).toEqual(['https://vitosha.bg', 'https://vitosha.bg/en/events', 'https://vitosha.bg/en/rooms'])
    expect(s.pages.map((p) => p.title)).toEqual(['Hotel Vitosha | Sofia', 'Events', 'Hotel Vitosha | Sofia'])
    expect(s.images).toContain('https://vitosha.bg/img/halls/roof-2.jpg')
    expect(siteDigest(s)).toContain('Images found on the site')
  })

  it('prefills the venue step without AI', async () => {
    vi.stubGlobal('fetch', async () => new Response(HOME, { status: 200, headers: { 'content-type': 'text/html' } }))
    const v = await venueFromWebsite('https://vitosha.bg')
    expect(v).toMatchObject({ name: 'Hotel Vitosha', phone: '+359 888 123 456', eventsEmail: 'events@vitosha.bg', summary: 'Boutique hotel with rooftop events.' })
    expect(v.images.length).toBeGreaterThan(0)
  })

  it('explains an unreachable site', async () => {
    vi.stubGlobal('fetch', async () => new Response('nope', { status: 404 }))
    expect((await venueFromWebsite('https://down.example.org')).error).toBe('Could not open that website.')
    expect((await venueFromWebsite('http://localhost')).error).toBe('That address is not a public website.')
  })
})
