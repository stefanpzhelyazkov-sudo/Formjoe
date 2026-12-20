import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Label, PageHead } from '../ui/fields'
import { useCatalog, useSession } from './session'

const list = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)

export function Settings() {
  const { tenant, refreshTenants } = useSession()
  const { tenantRow, reload } = useCatalog()
  // deno-lint-ignore no-explicit-any
  const [f, setF] = useState<any>(null)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    if (!tenantRow) return
    const t = tenantRow as Record<string, unknown> & { branding: Record<string, string>; vat: { standard: number; accommodation: number } }
    setF({
      name: t.name, currency: t.currency, default_locale: t.default_locale, timezone: t.timezone,
      vatStandard: t.vat?.standard ?? 20, vatAccommodation: t.vat?.accommodation ?? 9,
      notify: (t.notify_emails as string[]).join(', '), kitchen: (t.kitchen_emails as string[]).join(', '), ops: (t.ops_emails as string[]).join(', '),
      offerDays: t.offer_validity_days ?? 14, linkDays: t.link_validity_days ?? 30,
      origins: (t.embed_origins as string[]).join('\n'), logo: t.branding?.logoUrl ?? '', hero: t.branding?.heroImageUrl ?? '',
    })
  }, [tenantRow])
  if (!f || !tenant) return null
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const save = async () => {
    await supabase.from('tenants').update({
      name: f.name, currency: f.currency, default_locale: f.default_locale, timezone: f.timezone,
      vat: { standard: Number(f.vatStandard), accommodation: Number(f.vatAccommodation) },
      offer_validity_days: Math.min(365, Math.max(1, Number(f.offerDays) || 14)),
      link_validity_days: Math.min(365, Math.max(1, Number(f.linkDays) || 30)),
      notify_emails: list(f.notify), kitchen_emails: list(f.kitchen), ops_emails: list(f.ops),
      embed_origins: list(f.origins).map((o) => { try { return new URL(o).origin } catch { return o } }),
      branding: { logoUrl: f.logo || undefined, heroImageUrl: f.hero || undefined },
    }).eq('id', tenant.id)
    await Promise.all([reload(), refreshTenants()])
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }
  const disabled = tenant.role === 'sales'
  return (
    <div className="max-w-2xl">
      <PageHead title="Settings" actions={<button className="btn btn-primary" disabled={disabled} onClick={save}>{saved ? 'Saved ✓' : 'Save'}</button>} />
      <div className="card p-6 grid grid-cols-2 gap-4">
        <label className="col-span-2"><Label>Venue name</Label><input className="field" value={f.name} onChange={set('name')} /></label>
        <label><Label>Currency</Label><input className="field" value={f.currency} onChange={set('currency')} /></label>
        <label><Label>Default language</Label><select className="field" value={f.default_locale} onChange={set('default_locale')}><option value="en">English</option><option value="bg">Български</option></select></label>
        <label><Label>Standard VAT %</Label><input className="field" value={f.vatStandard} onChange={set('vatStandard')} /></label>
        <label><Label>Accommodation VAT %</Label><input className="field" value={f.vatAccommodation} onChange={set('vatAccommodation')} /></label>
        <label><Label hint="clients can accept until then">Offers valid for (days)</Label><input className="field" type="number" min={1} max={365} value={f.offerDays} onChange={set('offerDays')} /></label>
        <label><Label hint="default for new client links">Client links valid for (days)</Label><input className="field" type="number" min={1} max={365} value={f.linkDays} onChange={set('linkDays')} /></label>
        <label className="col-span-2"><Label hint="new inquiries and submitted offers">Notify emails</Label><input className="field" value={f.notify} onChange={set('notify')} /></label>
        <label className="col-span-2"><Label hint="receive the kitchen function sheet">Kitchen emails</Label><input className="field" value={f.kitchen} onChange={set('kitchen')} /></label>
        <label className="col-span-2"><Label hint="receive the operations checklist">Operations emails</Label><input className="field" value={f.ops} onChange={set('ops')} /></label>
        <label className="col-span-2"><Label hint="one per line, e.g. https://lumen-house.example">Allowed websites for the embed</Label><textarea className="field min-h-20" value={f.origins} onChange={set('origins')} /></label>
        <label className="col-span-2"><Label>Logo URL</Label><input className="field" value={f.logo} onChange={set('logo')} /></label>
        <label className="col-span-2"><Label>Welcome image URL</Label><input className="field" value={f.hero} onChange={set('hero')} /></label>
      </div>
    </div>
  )
}
