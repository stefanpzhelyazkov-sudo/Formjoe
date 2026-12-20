/**
 * "See an example" for packages: what a package is, how clients see it, and a one-tap start
 * that pre-fills a draft from the venue's own catalog where it can.
 */
import { useState } from 'react'
import { tx } from '@domain/i18n.ts'
import type { Catalog, Package } from '@domain/types.ts'
import { CatIcon } from '../ui/icons'

const n = (l?: Record<string, string | undefined>) => tx(l ?? {}, 'en')

/** A conference-day package built from what the venue already sells, where names match. */
export function examplePackage(catalog: Catalog, id: string): Package {
  const coffee = catalog.presetMenus.find((m) => m.pricing === 'per_person' && /coffee|кафе|break|пауз/i.test(n(m.name)))
  const lunch = catalog.presetMenus.find((m) => m.pricing === 'per_person' && /lunch|обяд/i.test(n(m.name)))
  const av = catalog.extras.filter((x) => /projector|screen|проектор|екран|flipchart|флипчарт/i.test(n(x.name))).slice(0, 2)
  return {
    id,
    tenantId: catalog.tenant.id,
    name: { en: 'Conference day', bg: 'Конферентен ден' },
    description: { en: 'Hall for the day, two coffee breaks, lunch and a projector, per person.', bg: 'Зала за деня, две кафе паузи, обяд и проектор, на човек.' },
    pricing: 'per_person',
    price: { amount: 6500, vatRate: catalog.tenant.vat.standard, includesVat: true },
    minGuests: 10,
    spaceIds: [],
    includesSpaceRent: true,
    waivesMinDrinkSpend: false,
    menuIds: [coffee?.id, lunch?.id].filter((x): x is string => !!x),
    items: [],
    extraIds: av.map((x) => x.id),
    sort: catalog.packages.length,
    active: false,
  }
}

export function PackageExample({ catalog, onStart }: { catalog: Catalog; onStart: (p: Package) => void }) {
  const [open, setOpen] = useState(false)
  if (!open)
    return (
      <button type="button" className="text-sm text-accent-deep underline" onClick={() => setOpen(true)}>
        What is a package? See an example
      </button>
    )
  return (
    <div className="rounded-[16px] border border-line bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-lg">An example: “Conference day”</h3>
        <button type="button" className="text-sm text-soft underline" onClick={() => setOpen(false)}>Close</button>
      </div>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div className="text-sm space-y-2">
          <p>A package sells several things together at one price, so clients don't have to put the day together themselves.</p>
          <ul className="space-y-1.5">
            <li className="flex gap-2"><CatIcon value="presentation" size={18} /> Hall hire for the day</li>
            <li className="flex gap-2"><CatIcon value="coffee" size={18} /> Two coffee breaks</li>
            <li className="flex gap-2"><CatIcon value="plate" size={18} /> Business lunch</li>
            <li className="flex gap-2"><CatIcon value="projector" size={18} /> Projector and screen</li>
          </ul>
          <p className="text-soft">€65 per person, from 10 guests. On the offer every part is still listed (at €0), so the kitchen and set-up sheets stay complete.</p>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.1em] text-soft mb-2">What clients see</div>
          <div className="rounded-[14px] border-2 border-ink p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">Conference day</span>
              <span className="tabular-nums">€65 <span className="text-sm text-soft">per person</span></span>
            </div>
            <p className="text-sm text-soft mt-1">Hall for the day, two coffee breaks, lunch and a projector.</p>
            <span className="chip mt-2 inline-block !bg-ok/10 !text-ok">saves €14 per person</span>
          </div>
          <p className="text-xs text-soft mt-2">The saving is worked out from your own prices for the same things booked one by one.</p>
        </div>
      </div>
      <button type="button" className="btn btn-primary mt-4" onClick={() => onStart(examplePackage(catalog, `pkg_${Date.now().toString(36)}`))}>Start from this example</button>
      <span className="text-sm text-soft ml-3">Opens a draft you can change. It stays hidden from clients until you switch it on.</span>
    </div>
  )
}
