-- FormJoe: venue Fees. Charges the venue decides on (a service fee, a late-night fee, a weekend
-- surcharge) are their own thing, separate from services the client picks. A venue may have none.
-- Moves: percentage "add-ons" on extras (2026-12-19) and charge-type rules (surcharge / percent)
-- into fees. Idempotent: safe to run more than once.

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

-- 1. Percentage add-ons on extras become fees (only while those columns still exist).
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'extras' and column_name = 'percent') then
    execute $q$
      insert into public.fees (id, tenant_id, name, description, charge, auto, conditions, active, sort)
      select
        'fee_' || e.id, e.tenant_id, e.name, e.description,
        jsonb_build_object('kind', 'percent', 'value', (e.percent->>'value')::numeric, 'of', coalesce(e.percent->>'of', 'fnb'),
                           'vatRate', coalesce((e.price->>'vatRate')::numeric, 20)),
        e.added_by = 'auto',
        jsonb_build_object('locationIds', '[]'::jsonb, 'spaceIds', to_jsonb(coalesce(e.space_ids, '{}')), 'eventTypeIds', '[]'::jsonb, 'weekdays', '[]'::jsonb),
        true, e.sort
      from public.extras e
      where e.percent is not null
      on conflict (id) do nothing
    $q$;
    execute 'delete from public.extras where percent is not null';
    alter table public.extras drop constraint if exists extras_percent_check;
    alter table public.extras drop constraint if exists extras_added_by_check;
    alter table public.extras drop column if exists percent;
    alter table public.extras drop column if exists added_by;
  end if;
end $$;

-- 2. Charge-type rules become fees (an active rule stays charged; drafts and paused ones are switched off).
insert into public.fees (id, tenant_id, name, description, charge, auto, conditions, active, sort)
select
  'fee_' || r.id, r.tenant_id, r.title, r.statement,
  case r.effect->>'type'
    when 'percent' then jsonb_build_object('kind', 'percent', 'value', (r.effect->>'value')::numeric,
      'of', case r.effect->>'target' when 'space' then 'space' when 'fnb' then 'fnb' else 'all' end,
      'vatRate', coalesce((to_jsonb(t)->'vat'->>'standard')::numeric, 20))
    else jsonb_build_object('kind', 'fixed', 'price', r.effect->'amount',
      'per', case r.effect->>'basis' when 'person' then 'guest' when 'hour' then 'hour' when 'hour_after' then 'hour_after' else 'event' end)
  end,
  true, r.scope, r.status = 'active', 100 + r.sort
from public.rules r
join public.tenants t on t.id = r.tenant_id
where r.effect->>'type' in ('surcharge', 'percent')
on conflict (id) do nothing;

delete from public.rules where effect->>'type' in ('surcharge', 'percent');
