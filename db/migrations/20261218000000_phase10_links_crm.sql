-- FormJoe v2 — Phases 10–12: links manager, offer responses, CRM (companies, contacts, activities,
-- pipeline), subscription plan and trial. Idempotent: safe to run twice.

set search_path = public, extensions;

-- ───────────────────────── CRM: companies and contacts ─────────────────────────

create table if not exists public.companies (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name text not null,
  -- Invoicing details the client gives at review, or staff add: {legalName, companyId, vatNumber, address, city, country, email}
  invoicing jsonb not null default '{}',
  website text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists companies_tenant_name on public.companies (tenant_id, lower(name));

create table if not exists public.contacts (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  company_id text references public.companies(id) on delete set null,
  first_name text,
  last_name text,
  email text,
  phone text,
  job_title text,
  tags text[] not null default '{}',
  notes text,
  owner_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists contacts_tenant_email on public.contacts (tenant_id, lower(email)) where email is not null;
create index if not exists contacts_company on public.contacts (company_id);

-- ───────────────────────── Links = inquiries with link settings ─────────────────────────
-- Every client link is an inquiry row (its token is the link). Several links for one contact
-- are several inquiries (option A / option B). Link options are applied when the client opens it.

alter table public.inquiries
  add column if not exists contact_id text references public.contacts(id) on delete set null,
  add column if not exists company_id text references public.companies(id) on delete set null,
  add column if not exists label text,                       -- staff's name for the link, e.g. "Option B: rooftop"
  add column if not exists link_options jsonb not null default '{}', -- {note, spaceIds, packageId, eventTypeId, showPrices}
  add column if not exists expires_at timestamptz,
  add column if not exists revoked_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists opened_at timestamptz,
  add column if not exists last_opened_at timestamptz,
  add column if not exists open_count int not null default 0,
  add column if not exists accepted_at timestamptz,
  add column if not exists lost_reason text,
  add column if not exists value_gross bigint,               -- latest offer gross in cents (pipeline value)
  add column if not exists client_invoicing jsonb;           -- invoicing details the client entered at review
create index if not exists inquiries_contact on public.inquiries (contact_id);
create index if not exists inquiries_company on public.inquiries (company_id);

-- ───────────────────────── Offer responses ─────────────────────────

alter table public.offers
  add column if not exists status text not null default 'sent',
  add column if not exists expires_at timestamptz,
  add column if not exists viewed_at timestamptz,
  add column if not exists responded_at timestamptz,
  add column if not exists client_response jsonb;            -- {name, note}
do $$ begin
  alter table public.offers add constraint offers_status_check check (status in ('sent','viewed','accepted','changes_requested','superseded','expired'));
exception when duplicate_object then null; end $$;

-- ───────────────────────── Activities: the timeline and tasks ─────────────────────────

create table if not exists public.activities (
  id bigint generated always as identity primary key,
  tenant_id text not null references public.tenants(id) on delete cascade,
  inquiry_id text references public.inquiries(id) on delete cascade,
  contact_id text references public.contacts(id) on delete cascade,
  kind text not null check (kind in (
    'note','call','email','task','status','link_created','link_sent','link_opened','link_revoked',
    'offer_sent','offer_viewed','offer_accepted','changes_requested','submitted','system')),
  body text not null default '',
  due_at timestamptz,             -- tasks
  done_at timestamptz,            -- tasks
  assigned_to uuid references auth.users(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists activities_inquiry on public.activities (inquiry_id, created_at desc);
create index if not exists activities_contact on public.activities (contact_id, created_at desc);
create index if not exists activities_tasks on public.activities (tenant_id, assigned_to, done_at) where kind = 'task';

-- ───────────────────────── Tenant settings, plan and trial ─────────────────────────

alter table public.tenants
  add column if not exists offer_validity_days int not null default 14 check (offer_validity_days between 1 and 365),
  add column if not exists link_validity_days int not null default 30 check (link_validity_days between 1 and 365),
  add column if not exists plan text not null default 'trial' check (plan in ('trial','starter','pro','enterprise','paused')),
  add column if not exists trial_ends_at timestamptz default (now() + interval '30 days');

-- ───────────────────────── RLS ─────────────────────────

alter table public.companies enable row level security;
alter table public.contacts enable row level security;
alter table public.activities enable row level security;

do $$
declare t text;
begin
  foreach t in array array['companies','contacts']
  loop
    execute format('drop policy if exists %1$s_rw on public.%1$s', t);
    -- Every team member works the client book; sales see all contacts (inquiries stay scoped).
    execute format('create policy %1$s_rw on public.%1$s for all using (public.is_member(tenant_id)) with check (public.is_member(tenant_id))', t);
  end loop;
end $$;

drop policy if exists activities_read on public.activities;
drop policy if exists activities_insert on public.activities;
drop policy if exists activities_update on public.activities;
drop policy if exists activities_delete on public.activities;
create policy activities_read on public.activities for select using (public.is_member(tenant_id));
create policy activities_insert on public.activities for insert with check (public.is_member(tenant_id) and kind in ('note','call','email','task'));
-- Notes and tasks can be edited (e.g. ticked off) by the team; system events are immutable.
create policy activities_update on public.activities for update using (public.is_member(tenant_id) and kind in ('note','call','email','task'));
create policy activities_delete on public.activities for delete using (public.is_member(tenant_id) and kind in ('note','call','email','task') and created_by = auth.uid());

drop trigger if exists companies_updated on public.companies;
drop trigger if exists contacts_updated on public.contacts;
create trigger companies_updated before update on public.companies for each row execute function public.set_updated_at();
create trigger contacts_updated before update on public.contacts for each row execute function public.set_updated_at();
