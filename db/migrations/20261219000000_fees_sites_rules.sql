-- FormJoe: service fee as an ordinary add-on, per-site overrides, rules editable by the whole team.
-- Idempotent: safe to run more than once.

-- ───────────────────────── 1. Percentage add-ons and who adds them ─────────────────────────
-- percent = {"value": number, "of": "fnb"|"space"|"extras"|"rooms"|"all"}; null = normal priced add-on.
alter table public.extras add column if not exists percent jsonb;
alter table public.extras add column if not exists added_by text not null default 'client';
alter table public.extras drop constraint if exists extras_added_by_check;
alter table public.extras add constraint extras_added_by_check check (added_by in ('client','staff','auto'));
alter table public.extras drop constraint if exists extras_percent_check;
alter table public.extras add constraint extras_percent_check check (
  percent is null or (jsonb_typeof(percent->'value') = 'number' and coalesce(percent->>'of','fnb') in ('fnb','space','extras','rooms','all')));

-- The old per-hall service fee becomes one always-added add-on per tenant and rate,
-- limited to the halls that charged it. Then the hall field is cleared (no longer read).
insert into public.extras (id, tenant_id, name, description, price, unit, max_qty, options, space_ids, complimentary_in_space_ids, sort, percent, added_by)
select
  'ext_service_fee_' || f.tenant_id || '_' || replace(trim_scale(f.pct)::text, '.', '_'),
  f.tenant_id,
  '{"en":"Service fee","bg":"Такса обслужване"}'::jsonb,
  '{"en":"Charged on food and drinks.","bg":"Начислява се върху храната и напитките."}'::jsonb,
  jsonb_build_object('amount', 0, 'vatRate', coalesce((to_jsonb(t)->'vat'->>'standard')::numeric, 20), 'includesVat', false),
  'event', 1, '[]'::jsonb, f.halls, '{}', 1000,
  jsonb_build_object('value', f.pct, 'of', 'fnb'),
  'auto'
from (
  select tenant_id, service_fee_percent as pct, array_agg(id order by sort) as halls
  from public.spaces
  where service_fee_percent is not null and service_fee_percent > 0
  group by tenant_id, service_fee_percent
) f
join public.tenants t on t.id = f.tenant_id
on conflict (id) do nothing;

update public.spaces set service_fee_percent = null where service_fee_percent is not null;
comment on column public.spaces.service_fee_percent is 'Deprecated: service fees are extras with percent + added_by (2026-12-19).';

-- ───────────────────────── 2. Per-site price changes / hidden items ─────────────────────────
create table if not exists public.location_overrides (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  location_id text not null references public.locations(id) on delete cascade,
  kind text not null check (kind in ('fnb_item','preset_menu','extra','package','room')),
  item_id text not null,
  price jsonb check (price is null or public.is_valid_price(price)),
  price_double jsonb check (price_double is null or public.is_valid_price(price_double)),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (location_id, kind, item_id)
);
create index if not exists location_overrides_tenant on public.location_overrides (tenant_id);

alter table public.location_overrides enable row level security;
drop policy if exists location_overrides_read on public.location_overrides;
drop policy if exists location_overrides_write on public.location_overrides;
create policy location_overrides_read on public.location_overrides for select using (public.is_member(tenant_id));
create policy location_overrides_write on public.location_overrides for all
  using (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))
  with check (public.has_role(tenant_id, array['owner','manager']::public.member_role[]));

-- ───────────────────────── 3. Rules: anyone on the team can write and approve ─────────────────────────
drop policy if exists rules_write on public.rules;
create policy rules_write on public.rules for all
  using (public.is_member(tenant_id))
  with check (public.is_member(tenant_id));
