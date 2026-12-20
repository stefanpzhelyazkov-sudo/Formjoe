-- Setups: descriptions, per-hall minimum guests and notes; no setups pre-made for new venues.
-- Additive only (no drops). Existing venues keep the setups they have.

alter table public.setup_styles add column if not exists description jsonb not null default '{}';

alter table public.space_setups add column if not exists min_guests int check (min_guests is null or min_guests >= 0);
alter table public.space_setups add column if not exists note jsonb not null default '{}';

-- Create a venue (tenant) and make the caller its owner. Setups are not pre-made:
-- staff add them from one-tap suggestions or create their own.
create or replace function public.create_tenant(p_slug text, p_name text, p_locale text default 'en')
returns text language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into tenants (slug, name, default_locale) values (lower(p_slug), p_name, coalesce(p_locale, 'en')) returning id into t;
  insert into tenant_members (tenant_id, user_id, role) values (t, auth.uid(), 'owner');
  return t;
end $$;
