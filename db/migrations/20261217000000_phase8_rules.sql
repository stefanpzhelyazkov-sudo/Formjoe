-- FormJoe v2 — Phase 8: Rules & memory.
-- A rule = the venue's words (statement, source) + when it applies (scope) + what it does (effect).
-- Shapes mirror backend/_shared/domain/types.ts (Rule, RuleScope, RuleEffect). Idempotent.

set search_path = public, extensions;

create table if not exists public.rules (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  title jsonb not null default '{}',
  statement jsonb not null default '{}',
  scope jsonb not null default '{"locationIds":[],"spaceIds":[],"eventTypeIds":[],"weekdays":[]}',
  effect jsonb not null check (effect ? 'type' and effect->>'type' in (
    'surcharge','percent','min_spend','block','lead_time','latest_end','require_extra','require_fnb','suggest','terms','guidance')),
  status text not null default 'draft' check (status in ('draft','active','paused')),
  source jsonb,                         -- {kind: typed|document|guided, text?, name?}
  sort int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create index if not exists rules_tenant on public.rules (tenant_id, status);

-- Every change is kept: who, when, what it looked like (the rule's memory of itself).
create table if not exists public.rule_events (
  id bigint generated always as identity primary key,
  tenant_id text not null references public.tenants(id) on delete cascade,
  rule_id text not null,
  action text not null check (action in ('created','updated','deleted')),
  actor uuid,
  at timestamptz not null default now(),
  snapshot jsonb not null
);
create index if not exists rule_events_rule on public.rule_events (rule_id, at desc);

create or replace function public.rules_track() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into rule_events (tenant_id, rule_id, action, actor, snapshot) values (old.tenant_id, old.id, 'deleted', auth.uid(), to_jsonb(old));
    return old;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  -- Server-side writes (service role) pass the acting user in created_by / updated_by.
  insert into rule_events (tenant_id, rule_id, action, actor, snapshot)
    values (new.tenant_id, new.id, case when tg_op = 'INSERT' then 'created' else 'updated' end,
            coalesce(auth.uid(), case when tg_op = 'INSERT' then new.created_by else new.updated_by end), to_jsonb(new));
  return new;
end $$;

drop trigger if exists rules_track_ins on public.rules;
drop trigger if exists rules_track_upd on public.rules;
drop trigger if exists rules_track_del on public.rules;
create trigger rules_track_ins after insert on public.rules for each row execute function public.rules_track();
create trigger rules_track_upd before update on public.rules for each row execute function public.rules_track();
create trigger rules_track_del after delete on public.rules for each row execute function public.rules_track();

alter table public.rules enable row level security;
alter table public.rule_events enable row level security;

drop policy if exists rules_read on public.rules;
drop policy if exists rules_write on public.rules;
create policy rules_read on public.rules for select using (public.is_member(tenant_id));
-- Owners and managers decide what the venue's rules are; sales staff can read them.
create policy rules_write on public.rules for all
  using (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))
  with check (public.has_role(tenant_id, array['owner','manager']::public.member_role[]));

drop policy if exists rule_events_read on public.rule_events;
create policy rule_events_read on public.rule_events for select using (public.is_member(tenant_id));
-- rule_events is written only by the trigger (security definer); no insert/update/delete policies.
