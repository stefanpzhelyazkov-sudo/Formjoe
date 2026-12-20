/**
 * Uploads for the setup assistant, onboarding and house rules.
 *
 * Every file is read on its own, right after it is picked, and turned into plain text:
 *  - text and CSV files as they are;
 *  - PDFs with a text layer are read in the browser (nothing is sent until the proposal);
 *  - photos and scanned PDFs are shrunk to page images and read one file per request.
 * Small requests stay well under hosting limits, and each file shows its own result,
 * so one unreadable file never sinks the others.
 */
import { useEffect, useRef, useState } from 'react'
import { fn } from '../lib/api'
import type { Attachment } from './Setup'

export interface Upload {
  id: number
  name: string
  state: 'reading' | 'ok' | 'error'
  /** Shown next to the name: "3 pages", or why it could not be read. */
  note: string
  attachment?: Attachment
  /** What each onboarding step picked out of this file, by step (so re-reading is instant). */
  extracts?: Record<string, string>
}

const MAX_MB = 25
const MAX_FILES = 6
const PAGE_PX = 1600
const SCAN_PAGES = 4

function toJpeg(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, srcW: number, srcH: number): string {
  const k = Math.min(1, PAGE_PX / Math.max(srcW, srcH))
  const w = Math.max(1, Math.round(srcW * k))
  const h = Math.max(1, Math.round(srcH * k))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  draw(ctx, w, h)
  return c.toDataURL('image/jpeg', 0.85)
}

async function imageToJpeg(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  try {
    return toJpeg((ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h), bmp.width, bmp.height)
  } finally {
    bmp.close()
  }
}

async function loadPdf(file: File) {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
}

/** Text of a PDF, or page images when it is a scan without a text layer. */
async function readPdf(file: File): Promise<{ text: string; pages: number } | { images: string[]; pages: number }> {
  const doc = await loadPdf(file)
  const pages = doc.numPages
  const chunks: string[] = []
  for (let i = 1; i <= Math.min(pages, 60); i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    chunks.push(content.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join(''))
  }
  const text = chunks.map((c, i) => `--- page ${i + 1} ---\n${c.trim()}`).join('\n')
  if (text.replace(/--- page \d+ ---|\s/g, '').length >= 80 * Math.min(pages, 3)) return { text, pages }
  const images: string[] = []
  for (let i = 1; i <= Math.min(pages, SCAN_PAGES); i++) {
    const page = await doc.getPage(i)
    const base = page.getViewport({ scale: 1 })
    const scale = PAGE_PX / Math.max(base.width, base.height)
    const vp = page.getViewport({ scale })
    images.push(
      await new Promise<string>((res, rej) => {
        const c = document.createElement('canvas')
        c.width = Math.round(vp.width)
        c.height = Math.round(vp.height)
        const ctx = c.getContext('2d')!
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, c.width, c.height)
        page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise.then(() => res(c.toDataURL('image/jpeg', 0.85)), rej)
      }),
    )
  }
  return { images, pages }
}

async function readImages(tenantId: string, name: string, images: string[]): Promise<string> {
  const r = await fn<{ text: string } | { error: string }>('staff', 'setup/read', { body: { tenantId, name, images } })
  if ('error' in r) throw new Error(r.error)
  return r.text
}

/** Read one file into a text attachment. Throws an Error whose message staff can act on. */
export async function readUpload(tenantId: string, file: File): Promise<{ attachment: Attachment; note: string }> {
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`Too large (over ${MAX_MB} MB). Split it or export a smaller PDF.`)
  const name = file.name
  if (file.type.startsWith('text/') || /\.(csv|txt|md)$/i.test(name)) {
    const text = (await file.text()).trim()
    if (!text) throw new Error('The file is empty.')
    return { attachment: { kind: 'text', value: text, name }, note: 'text' }
  }
  if (file.type === 'application/pdf' || /\.pdf$/i.test(name)) {
    let pdf
    try {
      pdf = await readPdf(file)
    } catch {
      throw new Error('This PDF could not be opened. It may be damaged or password-protected.')
    }
    const pages = `${pdf.pages} page${pdf.pages === 1 ? '' : 's'}`
    if ('text' in pdf) return { attachment: { kind: 'text', value: pdf.text, name }, note: pages }
    const text = await readImages(tenantId, name, pdf.images)
    return { attachment: { kind: 'text', value: text, name }, note: `scan, ${pdf.pages > SCAN_PAGES ? `first ${SCAN_PAGES} of ${pages}` : pages}` }
  }
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|gif)$/i.test(name)) {
    let jpeg: string
    try {
      jpeg = await imageToJpeg(file)
    } catch {
      throw new Error('This image format could not be opened. Try JPG or PNG.')
    }
    const text = await readImages(tenantId, name, [jpeg])
    return { attachment: { kind: 'text', value: text, name }, note: 'photo' }
  }
  throw new Error('Unsupported file. Use PDF, JPG, PNG, CSV or TXT.')
}

/** Files picked in one place, each read as soon as it is added. */
export function useUploads(tenantId: string | undefined, opts: { remember?: string } = {}) {
  // With `remember`, read files stay available on this device (e.g. across onboarding steps), so
  // a price list added in one step can be used again in the next without uploading it twice.
  const key = opts.remember && tenantId ? `formjoe:${tenantId}:files:${opts.remember}` : null
  const [items, setItems] = useState<Upload[]>(() => {
    if (!key) return []
    try {
      return (JSON.parse(localStorage.getItem(key) ?? '[]') as Upload[]).filter((x) => x.state === 'ok' && x.attachment)
    } catch {
      return []
    }
  })
  const seq = useRef(items.reduce((m, x) => Math.max(m, x.id), 0))
  useEffect(() => {
    if (!key) return
    try {
      localStorage.setItem(key, JSON.stringify(items.filter((x) => x.state === 'ok')))
    } catch {
      /* storage full or blocked: files simply aren't remembered */
    }
  }, [key, items])
  const add = async (list: FileList | File[] | null) => {
    if (!tenantId || !list) return
    const room = MAX_FILES - items.length
    const files = [...list].slice(0, Math.max(0, room))
    const fresh = files.map((f) => ({ id: ++seq.current, name: f.name, state: 'reading' as const, note: 'reading…' }))
    setItems((cur) => [...cur, ...fresh])
    // One at a time keeps every request small.
    for (const [i, f] of files.entries()) {
      const id = fresh[i].id
      try {
        const { attachment, note } = await readUpload(tenantId, f)
        setItems((cur) => cur.map((x) => (x.id === id ? { ...x, state: 'ok', note, attachment } : x)))
      } catch (e) {
        setItems((cur) => cur.map((x) => (x.id === id ? { ...x, state: 'error', note: (e as Error).message || 'Could not be read.' } : x)))
      }
    }
  }
  const remove = (id: number) => setItems((cur) => cur.filter((x) => x.id !== id))
  const setExtract = (id: number, key: string, text: string) => setItems((cur) => cur.map((x) => (x.id === id ? { ...x, extracts: { ...x.extracts, [key]: text } } : x)))
  const clear = () => setItems([])
  return {
    items,
    add,
    remove,
    clear,
    setExtract,
    reading: items.some((x) => x.state === 'reading'),
    ready: items.filter((x) => x.state === 'ok' && x.attachment).map((x) => x.attachment!),
    readyItems: items.filter((x) => x.state === 'ok' && x.attachment),
    full: items.length >= MAX_FILES,
  }
}

export function UploadChips({ items, onRemove }: { items: Upload[]; onRemove: (id: number) => void }) {
  if (!items.length) return null
  return (
    <ul className="mt-3 space-y-1.5 text-sm">
      {items.map((f) => (
        <li key={f.id} className="flex items-start gap-2">
          <span className={`mt-0.5 shrink-0 w-5 text-center font-bold ${f.state === 'ok' ? 'text-ok' : f.state === 'error' ? 'text-bad' : 'text-mute'}`}>{f.state === 'ok' ? '✓' : f.state === 'error' ? '✕' : '…'}</span>
          <span className="min-w-0 flex-1">
            <span className="font-medium break-all">{f.name}</span>
            <span className={f.state === 'error' ? 'text-bad' : 'text-soft'}> · {f.note}</span>
          </span>
          <button type="button" className="text-mute hover:text-ink px-1" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.id)}>✕</button>
        </li>
      ))}
    </ul>
  )
}

export const UPLOAD_ACCEPT = 'image/*,application/pdf,.pdf,.csv,.txt,.md'
export const UPLOAD_LIMITS = `PDF, JPG, PNG, CSV or TXT · up to ${MAX_FILES} files, ${MAX_MB} MB each`
