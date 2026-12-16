-- FormJoe v2 — Phase 7: locations, service categories, packages, price periods, closed dates.
-- Shapes mirror backend/_shared/domain/types.ts (Location, ServiceCategory, Package, RateSeason, Blackout).
-- Idempotent: safe to run twice.

set search_path = public, extensions;

-- ───────────────────────── locations (sites of a business) ─────────────────────────

create table if not exists public.locations (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  description jsonb not null default '{}',
  address text,
  city text,
  country text,
  timezone text,
  images text[] not null default '{}',
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists locations_tenant on public.locations (tenant_id);

alter table public.spaces add column if not exists location_id text references public.locations(id) on delete set null;
alter table public.spaces add column if not exists area_sqm numeric(8,2) check (area_sqm is null or area_sqm > 0);
alter table public.spaces add column if not exists features jsonb not null default '[]';
alter table public.spaces add column if not exists floor_plan_url text;
create index if not exists spaces_location on public.spaces (location_id);

-- ───────────────────────── service categories (groups of extras) ─────────────────────────

create table if not exists public.service_categories (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  description jsonb not null default '{}',
  icon text,
  sort int not null default 0
);
create index if not exists service_categories_tenant on public.service_categories (tenant_id);

alter table public.extras add column if not exists category_id text references public.service_categories(id) on delete set null;
alter table public.extras add column if not exists description jsonb;
alter table public.extras add column if not exists image_url text;

-- ───────────────────────── packages ─────────────────────────

create table if not exists public.packages (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  description jsonb not null default '{}',
  pricing text not null default 'per_person' check (pricing in ('per_person', 'flat')),
  price jsonb not null check (public.is_valid_price(price)),
  min_guests int check (min_guests is null or min_guests > 0),
  max_guests int check (max_guests is null or max_guests > 0),
  space_ids text[] not null default '{}',
  includes_space_rent boolean not null default false,
  waives_min_drink_spend boolean not null default false,
  menu_ids text[] not null default '{}',
  items jsonb not null default '[]',      -- [{itemId, qtyPerGuest}]
  extra_ids text[] not null default '{}',
  image_url text,
  sort int not null default 0,
  active boolean not null default true
);
create index if not exists packages_tenant on public.packages (tenant_id);

-- ───────────────────────── rate calendar ─────────────────────────

create table if not exists public.rate_seasons (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  date_from date not null,
  date_to date not null,
  weekdays int[] not null default '{}',   -- 0=Sunday … 6=Saturday; empty = every day
  space_ids text[] not null default '{}', -- empty = every space
  adjust jsonb not null check (
    (adjust->>'kind' = 'percent' and jsonb_typeof(adjust->'value') = 'number')
    or (adjust->>'kind' = 'fixed' and public.is_valid_price(adjust->'rent') and adjust ? 'rent')
  ),
  sort int not null default 0,
  check (date_from <= date_to)
);
create index if not exists rate_seasons_tenant on public.rate_seasons (tenant_id);

create table if not exists public.blackouts (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  date_from date not null,
  date_to date not null,
  space_ids text[] not null default '{}', -- empty = the whole business
  reason jsonb,
  check (date_from <= date_to)
);
create index if not exists blackouts_tenant on public.blackouts (tenant_id);

-- ───────────────────────── RLS: same model as the rest of the catalog ─────────────────────────

do $$
declare t text;
begin
  foreach t in array array['locations','service_categories','packages','rate_seasons','blackouts']
  loop
    execute format('alter table public.%1$s enable row level security', t);
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('drop policy if exists %1$s_write on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select using (public.is_member(tenant_id))', t);
    execute format($p$create policy %1$s_write on public.%1$s for all
      using (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))
      with check (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))$p$, t);
  end loop;
end $$;
