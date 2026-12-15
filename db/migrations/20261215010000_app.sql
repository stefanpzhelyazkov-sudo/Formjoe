-- FormJoe v2 — application layer: conversation state, onboarding RPCs,
-- API keys, invites, media storage.
set search_path = public, extensions;

alter table public.inquiries
  add column if not exists flow jsonb not null default '{}',      -- FlowState (domain/flow.ts)
  add column if not exists is_preview boolean not null default false, -- staff "test as a client"
  add column if not exists staff_notes text,
  add column if not exists current_offer_version int;

-- Setup assistant conversations (one running thread per tenant member).
create table if not exists public.setup_messages (
  id bigint generated always as identity primary key,
  tenant_id text not null references public.tenants(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  role text not null check (role in ('user','assistant')),
  content text not null default '',
  patch jsonb,               -- proposed CatalogPatch (assistant turns)
  patch_status text check (patch_status in ('proposed','applied','dismissed')),
  attachments jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists setup_messages_tenant on public.setup_messages (tenant_id, id);
alter table public.setup_messages enable row level security;
create policy setup_messages_rw on public.setup_messages for all
  using (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))
  with check (public.has_role(tenant_id, array['owner','manager']::public.member_role[]));

-- ───────────────────────── RPCs ─────────────────────────

-- Create a venue (tenant) and make the caller its owner. Seeds default setup styles.
create or replace function public.create_tenant(p_slug text, p_name text, p_locale text default 'en')
returns text language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into tenants (slug, name, default_locale) values (lower(p_slug), p_name, coalesce(p_locale, 'en')) returning id into t;
  insert into tenant_members (tenant_id, user_id, role) values (t, auth.uid(), 'owner');
  insert into setup_styles (id, tenant_id, key, name) values
    (t || '_theater',   t, 'theater',   '{"en":"Theatre","bg":"Театрална"}'),
    (t || '_classroom', t, 'classroom', '{"en":"Classroom","bg":"Класна стая"}'),
    (t || '_boardroom', t, 'boardroom', '{"en":"Boardroom","bg":"Борд"}'),
    (t || '_u_shape',   t, 'u_shape',   '{"en":"U-shape","bg":"П-образна"}'),
    (t || '_banquet',   t, 'banquet',   '{"en":"Banquet","bg":"Банкет"}'),
    (t || '_cocktail',  t, 'cocktail',  '{"en":"Cocktail","bg":"Коктейл"}');
  return t;
end $$;

create or replace function public.accept_invite(p_token text)
returns text language plpgsql security definer set search_path = public as $$
declare inv tenant_invites;
begin
  select * into inv from tenant_invites where token = p_token and accepted_at is null and expires_at > now();
  if not found then raise exception 'invite not found or expired'; end if;
  insert into tenant_members (tenant_id, user_id, role) values (inv.tenant_id, auth.uid(), inv.role)
    on conflict (tenant_id, user_id) do update set role = excluded.role;
  update tenant_invites set accepted_at = now() where id = inv.id;
  return inv.tenant_id;
end $$;

-- Create an API key; the plain key is returned exactly once, only its hash is stored.
create or replace function public.create_api_key(p_tenant text, p_name text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare k text;
begin
  if not has_role(p_tenant, array['owner']::member_role[]) then raise exception 'only owners can create API keys'; end if;
  k := 'fj_live_' || encode(gen_random_bytes(24), 'hex');
  insert into api_keys (tenant_id, name, prefix, key_hash, created_by)
    values (p_tenant, p_name, left(k, 14), encode(digest(k, 'sha256'), 'hex'), auth.uid());
  return k;
end $$;

-- The current user's venues, for the staff app switcher.
create or replace function public.my_tenants()
returns table (id text, slug text, name text, role public.member_role)
language sql stable security definer set search_path = public as $$
  select t.id, t.slug, t.name, m.role from tenants t join tenant_members m on m.tenant_id = t.id
  where m.user_id = auth.uid() order by t.name
$$;

grant execute on function public.create_tenant(text, text, text) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.create_api_key(text, text) to authenticated;
grant execute on function public.my_tenants() to authenticated;

-- ───────────────────────── Media storage ─────────────────────────
-- Public-read bucket; writes only into the caller's tenant folder: {tenant_id}/...
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('catalog-media', 'catalog-media', true) on conflict (id) do nothing;
    execute $p$create policy catalog_media_read on storage.objects for select using (bucket_id = 'catalog-media')$p$;
    execute $p$create policy catalog_media_write on storage.objects for insert to authenticated
      with check (bucket_id = 'catalog-media' and public.has_role((storage.foldername(name))[1], array['owner','manager']::public.member_role[]))$p$;
    execute $p$create policy catalog_media_delete on storage.objects for delete to authenticated
      using (bucket_id = 'catalog-media' and public.has_role((storage.foldername(name))[1], array['owner','manager']::public.member_role[]))$p$;
  end if;
end $$;
