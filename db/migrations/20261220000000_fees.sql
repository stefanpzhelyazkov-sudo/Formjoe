-- FormJoe: venue Fees, schema only. Charges the venue decides on (a service fee, a late-night fee,
-- a weekend surcharge) are their own table, separate from services the client picks. A venue may
-- have none. Run on an empty database (after db/reset.sql): no data is moved or converted.
-- Idempotent.

create table if not exists public.fees (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  description jsonb,
  -- {"kind":"percent","value":n,"of":"fnb|space|extras|rooms|all","vatRate":n}
  -- {"kind":"fixed","price":{amount,vatRate,includesVat},"per":"event|guest|hour|hour_after"}
  charge jsonb not null check (charge->>'kind' in ('percent','fixed')),
  -- true: added automatically when the conditions match; false: the team adds it to an event
  auto boolean not null default true,
  conditions jsonb not null default '{"locationIds":[],"spaceIds":[],"eventTypeIds":[],"weekdays":[]}',
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fees_tenant on public.fees (tenant_id);

alter table public.fees enable row level security;
drop policy if exists fees_read on public.fees;
drop policy if exists fees_write on public.fees;
create policy fees_read on public.fees for select using (public.is_member(tenant_id));
create policy fees_write on public.fees for all using (public.is_member(tenant_id)) with check (public.is_member(tenant_id));

-- Columns no longer used: fees are not services, and halls no longer carry a service fee.
alter table public.extras drop constraint if exists extras_percent_check;
alter table public.extras drop constraint if exists extras_added_by_check;
alter table public.extras drop column if exists percent;
alter table public.extras drop column if exists added_by;
alter table public.spaces drop column if exists service_fee_percent;

-- Rules no longer charge money (that is what fees are for).
alter table public.rules drop constraint if exists rules_effect_check;
alter table public.rules add constraint rules_effect_check check (effect ? 'type' and effect->>'type' in (
  'min_spend','block','lead_time','latest_end','require_extra','require_fnb','suggest','terms','guidance'));
