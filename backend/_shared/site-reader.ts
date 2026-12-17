/**
 * Reads a venue's public website for the setup assistant: the page itself plus a few
 * same-site pages that look relevant (events, halls, menus, weddings…), with the photos,
 * emails and phone numbers found on them. Only public http(s) addresses are fetched.
 */

export interface SitePage {
  url: string
  title: string
  description: string
  text: string
}

export interface SiteRead {
  pages: SitePage[]
  images: string[]
  emails: string[]
  phones: string[]
  error?: string
}

const RELEVANT = /(event|conference|meeting|hall|venue|room|space|banquet|wedding|party|menu|catering|food|drink|bar|rooftop|offer|package|mice|corporate|сват|събит|зал|конфер|меню|кетъринг|парти|пакет|оферт)/i
const SKIP_IMG = /(logo|icon|sprite|favicon|avatar|badge|flag|pixel|spinner|placeholder|\.svg($|\?))/i

/** Refuse addresses that point inside a private network. */
export function isPublicUrl(raw: string): boolean {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return false
  }
  if (!/^https?:$/.test(u.protocol)) return false
  const h = u.hostname.toLowerCase()
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.')) return false
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false
  if (h.startsWith('[') || h.includes(':')) return false // IPv6 literals
  return true
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))

/** Pure HTML parsing: text, title, description, images, links, emails and phones. */
export function parseHtml(html: string, base: string) {
  const abs = (href: string) => {
    try {
      return new URL(decode(href.trim()), base).toString()
    } catch {
      return ''
    }
  }
  const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim()
  const description = decode(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1] ?? /<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1] ?? '').trim()
  const images = new Set<string>()
  const og = /<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1]
  if (og) images.add(abs(og))
  for (const m of html.matchAll(/<img\b[^>]*?(?:data-src|src)=["']([^"']+)["'][^>]*>/gi)) {
    const tag = m[0]
    const src = abs(m[1])
    const w = Number(/\bwidth=["']?(\d+)/i.exec(tag)?.[1] ?? 0)
    if (src && !SKIP_IMG.test(src) && !SKIP_IMG.test(tag) && !src.startsWith('data:') && (!w || w >= 300)) images.add(src)
  }
  for (const m of html.matchAll(/srcset=["']([^"']+)["']/gi)) {
    const best = m[1].split(',').map((x) => x.trim().split(/\s+/)).sort((a, b) => parseInt(b[1] ?? '0') - parseInt(a[1] ?? '0'))[0]?.[0]
    if (best && !SKIP_IMG.test(best)) images.add(abs(best))
  }
  for (const m of html.matchAll(/background-image:\s*url\(["']?([^"')]+)["']?\)/gi)) if (!SKIP_IMG.test(m[1])) images.add(abs(m[1]))
  const links: { url: string; label: string }[] = []
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = abs(m[1])
    const label = decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
    if (url) links.push({ url, label })
  }
  const text = decode(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<(br|p|div|li|h[1-6]|tr|section)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
  const emails = [...new Set((html.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []).map((e) => e.toLowerCase()).filter((e) => !/\.(png|jpe?g|webp|gif)$/.test(e) && !/(sentry|example|wixpress|domain)\./.test(e)))]
  const phones = [...new Set((text.match(/(\+?\d[\d\s().-]{7,}\d)/g) ?? []).map((p) => p.replace(/\s+/g, ' ').trim()).filter((p) => p.replace(/\D/g, '').length >= 9 && p.replace(/\D/g, '').length <= 15))].slice(0, 5)
  return { title, description, text, images: [...images].filter(Boolean), links, emails, phones }
}

async function fetchHtml(url: string, timeoutMs = 12000): Promise<string | null> {
  if (!isPublicUrl(url)) return null
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (FormJoe venue setup)', accept: 'text/html' }, signal: ctrl.signal, redirect: 'follow' })
    if (!res.ok || !(res.headers.get('content-type') ?? 'text/html').includes('html')) return null
    return (await res.text()).slice(0, 1_500_000)
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

/** Read the page and up to `maxExtra` relevant pages of the same site. */
export async function readSite(url: string, maxExtra = 4): Promise<SiteRead> {
  const start = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`
  if (!isPublicUrl(start)) return { pages: [], images: [], emails: [], phones: [], error: 'That address is not a public website.' }
  const html = await fetchHtml(start)
  if (!html) return { pages: [], images: [], emails: [], phones: [], error: 'Could not open that website.' }
  const first = parseHtml(html, start)
  const origin = new URL(start).origin
  const seen = new Set([start.replace(/\/$/, '')])
  const extra = first.links
    .filter((l) => l.url.startsWith(origin) && !/\.(pdf|jpe?g|png|webp|zip)(\?|$)/i.test(l.url) && (RELEVANT.test(l.url) || RELEVANT.test(l.label)))
    .map((l) => l.url.replace(/#.*$/, '').replace(/\/$/, ''))
    .filter((u) => (seen.has(u) ? false : (seen.add(u), true)))
    .slice(0, maxExtra)
  const more = await Promise.all(extra.map(async (u) => ({ u, html: await fetchHtml(u) })))
  const parsed = [{ url: start, ...first }, ...more.filter((m) => m.html).map((m) => ({ url: m.u, ...parseHtml(m.html!, m.u) }))]
  return {
    pages: parsed.map((p) => ({ url: p.url, title: p.title, description: p.description, text: p.text.slice(0, 12000) })),
    images: [...new Set(parsed.flatMap((p) => p.images))].slice(0, 60),
    emails: [...new Set(parsed.flatMap((p) => p.emails))].slice(0, 5),
    phones: [...new Set(parsed.flatMap((p) => p.phones))].slice(0, 5),
  }
}

/** Plain-text digest for the AI, capped. */
export function siteDigest(s: SiteRead, cap = 40000): string {
  if (s.error) return `(${s.error})`
  const parts = s.pages.map((p) => `### ${p.title || p.url}\n${p.url}\n${p.description ? p.description + '\n' : ''}${p.text}`)
  let out = parts.join('\n\n').slice(0, cap)
  if (s.images.length) out += `\n\nImages found on the site (use only these URLs for photos):\n${s.images.join('\n')}`
  if (s.emails.length) out += `\nEmails: ${s.emails.join(', ')}`
  if (s.phones.length) out += `\nPhones: ${s.phones.join(', ')}`
  return out
}
