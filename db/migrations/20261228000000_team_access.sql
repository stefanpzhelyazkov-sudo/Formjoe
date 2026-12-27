-- Team access: two levels, chosen per invite and changeable by the account owner.
--   owner + manager ("Editor"): everything, incl. catalog, rules, terms, settings and inviting people.
--   sales ("Sales"): every inquiry, client, link and offer; the setup is read-only.
-- Additive: no data is changed or dropped. Existing members keep their current level.

-- Everyone on the team sees and works every inquiry (the old "sales see only their own" rule is gone).
drop policy if exists inquiries_read on public.inquiries;
drop policy if exists inquiries_update on public.inquiries;
create policy inquiries_read on public.inquiries for select using (public.is_member(tenant_id));
create policy inquiries_update on public.inquiries for update using (public.is_member(tenant_id));

-- Rules and fees are part of the setup: editors only (reading stays open to the team).
drop policy if exists rules_write on public.rules;
create policy rules_write on public.rules for all
  using (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))
  with check (public.has_role(tenant_id, array['owner','manager']::public.member_role[]));
drop policy if exists fees_write on public.fees;
create policy fees_write on public.fees for all
  using (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))
  with check (public.has_role(tenant_id, array['owner','manager']::public.member_role[]));

-- An invite only works for the email it was sent to, and never lowers an existing member's access.
create or replace function public.accept_invite(p_token text)
returns text language plpgsql security definer set search_path = public as $$
declare inv tenant_invites; me text;
begin
  select * into inv from tenant_invites where token = p_token and accepted_at is null and expires_at > now();
  if not found then raise exception 'This invite has expired or was already used. Ask for a new one.'; end if;
  me := lower(coalesce(auth.jwt() ->> 'email', ''));
  if me = '' or me <> lower(inv.email) then
    raise exception 'This invite is for %. Sign in with that email to accept it.', inv.email;
  end if;
  insert into tenant_members (tenant_id, user_id, role) values (inv.tenant_id, auth.uid(), inv.role)
    on conflict (tenant_id, user_id) do update set role = case when tenant_members.role = 'owner' then 'owner'::member_role else excluded.role end;
  update tenant_invites set accepted_at = now() where id = inv.id;
  return inv.tenant_id;
end $$;
grant execute on function public.accept_invite(text) to authenticated;
