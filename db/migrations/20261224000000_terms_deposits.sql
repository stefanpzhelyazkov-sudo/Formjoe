-- Terms & rules: deposits that print on the offer, and where the terms came from.
-- Additive only: new nullable columns, nothing changed or dropped.
alter table public.policies add column if not exists deposit_due_days int;        -- null/0 = due when the offer is accepted
alter table public.policies add column if not exists balance_days_before int;     -- balance due N days before the event (null = not stated)
alter table public.policies add column if not exists source jsonb;                -- {kind: 'starter'|'typed'|'document', name?, at?}
