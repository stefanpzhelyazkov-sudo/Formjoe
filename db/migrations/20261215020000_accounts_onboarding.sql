-- FormJoe v2 — accounts and venue onboarding.
set search_path = public, extensions;

-- People who use FormJoe (venue staff). One row per auth user, filled from sign-up metadata.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  company_name text,
  phone text,
  locale text not null default 'en',
  accepted_terms_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy profiles_self on public.profiles for all using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Teammates can see each other's names.
create policy profiles_team on public.profiles for select using (
  exists (select 1 from public.tenant_members a join public.tenant_members b on a.tenant_id = b.tenant_id
          where a.user_id = auth.uid() and b.user_id = profiles.user_id)
);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, full_name, company_name, phone, locale, accepted_terms_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    new.raw_user_meta_data->>'company_name',
    new.raw_user_meta_data->>'phone',
    coalesce(new.raw_user_meta_data->>'locale', 'en'),
    case when (new.raw_user_meta_data->>'accepted_terms') = 'true' then now() end
  )
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Venue profile, business (invoicing) details and onboarding progress.
alter table public.tenants
  add column if not exists venue_type text,
  add column if not exists address text,
  add column if not exists city text,
  add column if not exists country text not null default 'BG',
  add column if not exists website text,
  add column if not exists phone text,
  add column if not exists events_email text,
  -- Legal entity that issues offers/invoices to clients: {legalName, vatNumber, companyId, address, representative}
  add column if not exists legal jsonb not null default '{}',
  -- Separate from `legal`: who FormJoe bills for the subscription (collected at upgrade).
  add column if not exists billing jsonb not null default '{}',
  add column if not exists onboarding jsonb not null default '{"step": "venue"}',
  add column if not exists live boolean not null default false;

create or replace function public.slug_available(p_slug text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'
     and p_slug not in ('app', 'fn', 'api', 'mcp', 'admin', 'login', 'signup', 'embed', 'www', 'help', 'about', 'pricing', 'terms', 'privacy')
     and not exists (select 1 from tenants where slug = lower(p_slug))
$$;
grant execute on function public.slug_available(text) to anon, authenticated;
