-- Per-venue notification centre: who gets which team email (Settings → Notifications).
-- Shape: { kind: { on, handler, everyone, members[], emails[] } }, kinds in backend/_shared/domain/notices.ts.
-- Additive. Empty means "defaults", which start from the venue's existing notify/kitchen/ops lists.
alter table public.tenants add column if not exists notifications jsonb not null default '{}'::jsonb;
