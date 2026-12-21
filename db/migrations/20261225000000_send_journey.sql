-- The send journey: what the client is told after sending, and change requests the team answers.
-- Additive only.
alter table public.tenants add column if not exists date_hold_days int not null default 7 check (date_hold_days between 0 and 90);
alter table public.tenants add column if not exists response_hours int not null default 24 check (response_hours between 1 and 336);
