-- One team, no hierarchy: everyone sees and does everything day to day.
-- The account owner stays (billing, removing people, handing the account over).
-- Updates existing "sales" members and open invites to full access; no structure is dropped.

update public.tenant_members set role = 'manager' where role = 'sales';
update public.tenant_invites set role = 'manager' where role = 'sales' and accepted_at is null;
alter table public.tenant_members alter column role set default 'manager';
alter table public.tenant_invites alter column role set default 'manager';
