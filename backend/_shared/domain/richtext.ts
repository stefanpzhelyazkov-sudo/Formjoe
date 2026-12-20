/**
 * Rich text for terms: a small, safe subset of HTML. Staff format with the editor; offers print it.
 * Everything outside the allowlist is dropped, so pasted Word or web content can't break an offer.
 */

/** The only text colours offered: readable on white, in the FormJoe palette. */
export const TEXT_COLORS = [
  { name: 'Ink', value: '#111111' },
  { name: 'Grey', value: '#4a4f5c' },
  { name: 'Azure', value: '#2f6bff' },
  { name: 'Red', value: '#c0352b' },
  { name: 'Green', value: '#1f7a4d' },
] as const

const TAGS = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'h3', 'h4', 'ul', 'ol', 'li', 'span', 'a', 'div'])
const COLORS = new Set(TEXT_COLORS.map((c) => c.value))
const rgbToHex = (s: string) => {
  const m = s.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/)
  return m ? `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')}` : s.trim().toLowerCase()
}

const escText = (s: string) => s.replace(/&(?!(amp|lt|gt|quot|#\d+|#x[0-9a-f]+|nbsp);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Keep only safe tags; allowed colours survive as `style="color:…"`, links only as http(s)/mailto. */
export function sanitizeHtml(html: string | undefined): string {
  if (!html) return ''
  let s = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|embed|head|title)[\s\S]*?<\/\1>/gi, '')
  s = s.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (whole, rawTag: string, attrs: string) => {
    let tag = rawTag.toLowerCase()
    const closing = whole.startsWith('</')
    if (tag === 'font') tag = 'span'
    if (tag === 'h1' || tag === 'h2') tag = 'h3'
    if (tag === 'h5' || tag === 'h6') tag = 'h4'
    if (!TAGS.has(tag)) return tag === 'br' ? '<br>' : ''
    if (closing) return tag === 'br' ? '' : `</${tag}>`
    if (tag === 'br') return '<br>'
    if (tag === 'a') {
      const href = attrs.match(/href\s*=\s*"([^"]*)"|href\s*=\s*'([^']*)'/i)
      const url = (href?.[1] ?? href?.[2] ?? '').trim()
      return /^(https?:|mailto:)/i.test(url) ? `<a href="${url.replace(/"/g, '%22')}" target="_blank" rel="noopener">` : '<a>'
    }
    if (tag === 'span' || tag === 'div' || tag === 'p') {
      const color = attrs.match(/color\s*[:=]\s*"?\s*(#[0-9a-f]{6}|rgb\([^)]*\))/i)?.[1]
      const hex = color ? rgbToHex(color) : ''
      if (COLORS.has(hex as never)) return `<${tag} style="color:${hex}">`
    }
    return `<${tag === 'div' ? 'p' : tag}>`
  })
  // Text outside tags is escaped once; existing entities are kept.
  s = s.replace(/>([^<]*)</g, (_m, t: string) => `>${escText(t)}<`)
  s = s.replace(/<\/div>/g, '</p>').replace(/<span>([\s\S]*?)<\/span>/g, '$1')
  return s.replace(/(<p>\s*(<br>)?\s*<\/p>\s*){2,}/g, '<p><br></p>').trim()
}

/** Plain text to simple paragraphs (for drafts written as text). */
export function textToHtml(t?: string): string {
  if (!t?.trim()) return ''
  if (/<\/?(p|ul|ol|li|b|strong|h3|br)\b/i.test(t)) return sanitizeHtml(t)
  const blocks = t.trim().split(/\n{2,}/)
  return blocks
    .map((b) => {
      const lines = b.split('\n').map((x) => x.trim()).filter(Boolean)
      if (lines.length > 1 && lines.every((l) => /^[-•*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${escText(l.replace(/^[-•*]\s+/, ''))}</li>`).join('')}</ul>`
      return `<p>${lines.map(escText).join('<br>')}</p>`
    })
    .join('')
}

export const htmlToText = (h?: string) => (h ?? '').replace(/<\/(p|li|h3|h4)>/gi, '\n').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\n{3,}/g, '\n\n').trim()
